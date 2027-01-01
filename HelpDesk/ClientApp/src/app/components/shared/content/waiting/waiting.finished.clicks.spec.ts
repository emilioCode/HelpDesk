import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, done, inWindow, openOrders, opened, order, orders, Orders, part, posted, shown, traces } from '../../../../testing/orders-testing';
import { press, typeIn, reply, shownDialog } from '../../../../testing/screen-testing';

const completed = { estado: 'Completado', fechaTermino: '2026-10-06T00:00:00', horaTermino: '17:00:00' };
const waiting = [order({ ...completed, id: 4, noSecuencia: 4, cliente: 'Colegio' }), order({ ...completed, id: 6, noSecuencia: 8, cliente: 'Farmacia' })];
const rows = (s: Orders) => Array.from(s.element.querySelectorAll('#example2 tbody tr')).map(r => r.querySelector('td')!.textContent!.trim());
const finished = (over: any = {}, answers: Record<string, unknown> = {}) => opened({ ...completed, ...over }, undefined, 'finished', answers);

describe('The completed orders (Completadas), pressing the buttons', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe('the list', () => {
    const list = () => openOrders({ mode: 'finished', title: 'Órdenes Completadas' }, undefined, { tickets: [...orders.slice(0, 3), ...waiting] });

    it('the search box leaves only the orders that match', () => {
      const s = list();
      expect(rows(s)).toEqual(['4', '8']);
      typeIn(s, 'input[name=table_search]', 'farmacia');
      expect(rows(s)).toEqual(['8']);
      expect(s.element.querySelectorAll('.hd-order-card').length).toBe(1);
      typeIn(s, 'input[name=table_search]', 'nadie');
      expect(s.element.textContent).toContain('No hay órdenes que mostrar');
    });

    it('the pencil of a row and the card of the phone open the order, and there is no button to create one', () => {
      const s = list();
      expect(s.element.querySelector('.hd-create')).toBeNull();
      press(s, '#example2 tbody tr a.btn-link');
      expect(s.component.ticket.id).toBe(4);
      s.settle({ 'Trace/4/1': { data: traces } });
      press(s, /Farmacia/);
      expect(s.component.ticket.id).toBe(6);
      s.settle({ 'Trace/6/1': { data: traces } });
    });
  });

  describe('the order in the window', () => {
    it('"Aprobar" asks and approves it', async () => {
      const s = finished();
      press(s, 'Aprobar');
      expect(shownDialog()).toMatchObject({ text: s.service.messages.confirmCompleteTicket, buttons: ['Cancelar', 'Confirmar completado'] });
      await reply('Confirmar completado');
      const req = posted(s, 'Ticket/EDIT/APROBAR');
      expect(req.request.body).toMatchObject({ id: 1, aprobadoPor: 2 });
      req.flush({ code: '1', data: order({ ...completed, aprobadoPor: 2 }) });
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
    });

    it('saying no to "Aprobar" approves nothing', async () => {
            const s = finished();
      press(s, 'Aprobar');
      await reply('Cancelar');
      const req = posted(s, 'Ticket/EDIT/NOCHANGEPLEASE');
      expect(req.request.body.aprobadoPor).toBeNull();
      req.flush({ code: '1', data: order(completed) });
    });

    it('choosing another state asks and reopens it', async () => {
      const s = finished();
      typeIn(s, inWindow + ' [formcontrolname=estado]', 'Abierto');
      expect(shownDialog()).toMatchObject({ text: s.service.messages.confirmReopenTicket, buttons: ['Cancelar', 'Reabrir orden'] });
      await reply('Reabrir orden');
      const req = posted(s, 'Ticket/EDIT/ESTADO');
      expect(req.request.body).toMatchObject({ id: 1, estado: 'Abierto' });
      req.flush({ code: '1', data: order({ estado: 'Abierto' }) });
    });

    it('choosing another technician sends the assignment', async () => {
      const s = finished({}, { 'User/2/*': [{ id: 4, nombre: 'Carlos', cuentaUsuario: 'tecnico1' }, { id: 6, nombre: 'Marta', cuentaUsuario: 'tecnico2' }] });
      typeIn(s, inWindow + ' [formcontrolname=idUsuario]', '6');
      await reply('Asignar orden');
      const req = posted(s, 'Ticket/EDIT/USUARIO');
      expect(String(req.request.body.idUsuario)).toBe('6');
      req.flush({ code: '1', data: order({ ...completed, idUsuario: 6 }) });
    });

    it('correcting an hour sends the order', () => {
      const s = finished();
      typeIn(s, inWindow + ' [formcontrolname=horaTermino]', '18:30');
      const req = posted(s, 'Ticket/EDIT/EDITAR');
      expect(req.request.body).toMatchObject({ id: 1, horaTermino: '18:30' });
      req.flush({ code: '1', data: order({ ...completed, horaTermino: '18:30:00' }) });
    });

    it('the rest can only be read: no plus, no pencil and no trash for devices or parts', () => {
      const s = finished({}, { 'Device/1': [device], 'Part/1/1': [part] });
      expect(s.element.querySelector(inWindow + ' .hd-devices')!.textContent).toContain('SN1');
      expect(s.element.querySelector(inWindow + ' .hd-parts')!.textContent).toContain('LCD-1');
      ['idCliente', 'tipoSolicitud', 'tipoServicio'].forEach(name =>
        expect((s.element.querySelector(inWindow + ' .hd-dialog-body [formcontrolname=' + name + ']') as HTMLInputElement).disabled, name).toBe(true));
      expect(s.element.querySelector<HTMLTextAreaElement>(inWindow + ' textarea[formcontrolname=descripcion]')!.disabled).toBe(true);
      expect(Array.from(s.element.querySelectorAll(inWindow + ' .hd-devices button, ' + inWindow + ' .hd-parts button')).filter(shown).length).toBe(0);
      expect(s.element.querySelector(inWindow + ' .hd-devices button[title]')).toBeNull();
      expect(s.element.querySelector(inWindow + ' .hd-parts button[title]')).toBeNull();
      expect(s.element.querySelector(inWindow + ' .hd-dialog-foot .hd-btn-primary')).toBeNull();
    });

    // A completed order hides these buttons in every mode; only an order in another state shows that this mode never has them.
    it('an order reopened in the window still has no pencil and no trash for its devices and parts', async () => {
      const s = finished({}, { 'Device/1': [device], 'Part/1/1': [part] });
      typeIn(s, inWindow + ' [formcontrolname=estado]', 'Abierto');
      await reply('Reabrir orden');
      posted(s, 'Ticket/EDIT/ESTADO').flush({ code: '1', data: order({ estado: 'Abierto' }) });
      s.detect();
      expect(s.component.ticket.estado).toBe('Abierto');
      expect(s.element.querySelector(inWindow + ' .hd-devices')!.textContent).toContain('SN1');
      expect(s.element.querySelector(inWindow + ' .hd-parts')!.textContent).toContain('LCD-1');
      expect(s.element.querySelector(inWindow + ' .hd-devices button[title]')).toBeNull();
      expect(s.element.querySelector(inWindow + ' .hd-parts button[title]')).toBeNull();
    });

    it('an activity marked as the solution is saved', () => {
      const s = finished();
      press(s, /Solución/, inWindow + ' #timeline .hd-toggles');
      const req = posted(s, 'Trace/Put');
      expect(req.request.body).toMatchObject({ id: 11, etiquetado: true });
      req.flush(done);
    });
  });
});
