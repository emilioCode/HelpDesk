import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, done, inWindow, openOrders, opened, order, Orders, part, posted, shown, traces } from '../../../../testing/orders-testing';
import { press, typeIn, USERS, reply, shownDialog } from '../../../../testing/screen-testing';

const rows = (s: Orders) => Array.from(s.element.querySelectorAll('#example2 tbody tr')).map(r => r.querySelector('td')!.textContent!.trim());
const completed = { estado: 'Completado', fechaTermino: '2026-10-06T00:00:00', horaTermino: '17:00:00' };
const deviceFields = { descripcion: 'Impresora', fallaReportada: 'Atasca el papel', marca: 'HP', modelo: 'M404', noSerial: 'SN2' };
const fillDevice = (s: Orders) => Object.entries(deviceFields).forEach(([name, value]) => typeIn(s, inWindow + ' .hd-devices tbody [formcontrolname=' + name + ']', value));
// The inbox draws two plus buttons (one for orders at home, one for the other types); a person only sees one of them.
const plus = (s: Orders) => Array.from(s.element.querySelectorAll<HTMLElement>(inWindow + ' .hd-devices th button.ord-add')).filter(shown);
const inbox = (over: any = {}, user: any = USERS.technician, answers: Record<string, unknown> = {}) => opened({ idUsuario: user.id, ...over }, user, 'inbox', answers);

describe('The inbox (Buzón), pressing the buttons', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe('the list', () => {
    it('the search box leaves only the orders that match', () => {
      const s = openOrders({ mode: 'inbox', title: 'Buzón' }, USERS.technician);
      expect(rows(s)).toEqual(['5', '9', '4']);
      typeIn(s, 'input[name=table_search]', 'ferreter');
      expect(rows(s)).toEqual(['9']);
      typeIn(s, 'input[name=table_search]', '');
      expect(rows(s).length).toBe(3);
    });

    it('the card of the phone opens the order, and there is no button to create one', () => {
      const s = openOrders({ mode: 'inbox' }, USERS.technician);
      expect(s.element.querySelector('.hd-create')).toBeNull();
      press(s, '.hd-order-card');
      expect(s.component.option).toBe('edit');
      expect(s.component.ticket.id).toBe(1);
      s.settle({ 'Trace/1/1': { data: traces } });
    });
  });

  describe('the technician', () => {
    it('sees their own name and cannot hand the order to someone else', () => {
      const s = inbox();
      expect(s.element.querySelector(inWindow + ' [formcontrolname=idUsuario]')).toBeNull();
      expect(s.element.querySelector(inWindow + ' .hd-dialog-body')!.textContent).toContain(USERS.technician.nombre);
    });

    it('changing each date and time sends the order', () => {
      const s = inbox();
      const changes = { fechaInicio: '2026-10-07', horaInicio: '10:15', fechaTermino: '2026-10-08', horaTermino: '16:45' };
      const saved: Record<string, string> = {};
      Object.entries(changes).forEach(([name, value]) => {
        typeIn(s, inWindow + ' [formcontrolname=' + name + ']', value);
        const req = posted(s, 'Ticket/EDIT/EDITAR');
        expect(req.request.body).toMatchObject({ id: 1, [name]: value });
        // The server only knows what was sent so far: answering with the later changes would hide a field that sends nothing.
        saved[name] = value;
        req.flush({ code: '1', data: order(saved) });
        s.settle({ 'Trace/1/1': { data: traces } });
        s.detect();
      });
    });

    it('starts an open order by choosing its state', () => {
      const s = inbox({ estado: 'Abierto' });
      typeIn(s, inWindow + ' [formcontrolname=estado]', 'en Proceso');
      const req = posted(s, 'Ticket/EDIT/ESTADO');
      expect(req.request.body).toMatchObject({ id: 1, estado: 'en Proceso' });
      req.flush({ code: '1', data: order() });
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
    });

    it('adds a device to an order at home with the plus and the check', () => {
      const s = inbox({ tipoSolicitud: 'Servicio a Domicilio' });
      expect(plus(s).length).toBe(1);
      plus(s)[0].click(); s.detect();
      expect(s.component.addDevice).toBe(true);
      fillDevice(s);
      press(s, inWindow + ' .hd-devices .fa-check');
      const req = posted(s, 'Device/PostOne');
      expect(req.request.body).toMatchObject({ ...deviceFields, idSolicitud: 1 });
      req.flush(done);
      expect(s.component.addDevice).toBe(false);
    });

    it('has no plus for a device of the workshop, nor buttons to change the saved ones or the parts', () => {
      const s = inbox({}, USERS.technician, { 'api/Device/1': [device], 'Part/1/1': [part] });
      expect(plus(s).length).toBe(0);
      expect(s.element.querySelector(inWindow + ' .hd-devices')!.textContent).toContain('SN1');
      expect(s.element.querySelector(inWindow + ' .hd-devices button[title]')).toBeNull();
      expect(s.element.querySelector(inWindow + ' .hd-parts')!.textContent).toContain('LCD-1');
      expect(s.element.querySelector(inWindow + ' .hd-parts button[title]')).toBeNull();
    });

    it('sees the devices of the order, asked with the same address as in the other lists', () => {
      const s = openOrders({ mode: 'inbox' }, USERS.technician);
      press(s, '.hd-order-card');
      const calls = s.http.match(r => r.url.includes('api/Device/'));
      expect(calls.map(c => c.request.url)).toEqual(['http://app/api/Device/1']);
      calls[0].flush([device]);
      s.detect();
      expect(s.element.querySelector(inWindow + ' .hd-devices')!.textContent).toContain('Lenovo');
      s.settle({ 'Trace/1/1': { data: traces } });
    });

    it('has no button to approve a completed order', () => {
      const s = inbox(completed);
      const body = s.element.querySelector(inWindow + ' .hd-dialog-body')!;
      expect(Array.from(body.querySelectorAll('a')).some(a => a.textContent!.trim() === 'Aprobar')).toBe(false);
    });
  });

  describe('a person who manages orders', () => {
    const managed = (over: any = {}, answers: Record<string, unknown> = {}) => inbox(over, USERS.admin, answers);

    it('choosing a technician asks and sends the assignment', async () => {
      const s = managed({ estado: 'Abierto', idUsuario: 0 }, { 'User/2/*': [{ id: 4, nombre: 'Carlos', cuentaUsuario: 'tecnico1' }] });
      typeIn(s, inWindow + ' [formcontrolname=idUsuario]', '4');
      expect(shownDialog()).toMatchObject({ text: s.service.messages.confirmAssignTicket, buttons: ['Cancelar', 'Asignar orden'] });
      await reply('Asignar orden');
      const req = posted(s, 'Ticket/EDIT/USUARIO');
      expect(String(req.request.body.idUsuario)).toBe('4');
      req.flush({ code: '1', data: order({ idUsuario: 4 }) });
    });

    it('adds a device to an order of the workshop with the second plus, and the cross closes the row', () => {
      const s = managed();
      expect(plus(s).length).toBe(1);
      plus(s)[0].click(); s.detect();
      expect(s.component.addDevice).toBe(true);
      press(s, inWindow + ' .hd-devices .fa-remove');
      expect(s.component.addDevice).toBe(false);
      plus(s)[0].click(); s.detect();
      fillDevice(s);
      press(s, inWindow + ' .hd-devices .fa-check');
      posted(s, 'Device/PostOne').flush(done);
    });

    it('the pencil of a saved device opens its window and "Guardar equipo" sends what was typed', () => {
      const s = managed({}, { 'api/Device/1': [device] });
      press(s, inWindow + ' .hd-devices button[title="editar"]');
      typeIn(s, '#modalclient5 [formcontrolname=marca]', 'Dell');
      press(s, 'Guardar equipo', '#modalclient5');
      const req = posted(s, 'Device/Put/');
      expect(req.request.body).toMatchObject({ id: 5, marca: 'Dell' });
      req.flush(done);
    });

    it('the trash of a saved device opens its window and "Eliminar" removes it', () => {
      const s = managed({}, { 'api/Device/1': [device] });
      press(s, inWindow + ' .hd-devices button[title="eliminar"]');
      press(s, /Eliminar/, '#modalclient6');
      posted(s, 'Device/Delete/5').flush(done);
    });

    it('the pencil of a part opens its window and "Guardar parte" sends what was typed', () => {
      const s = managed({}, { 'Part/1/1': [part] });
      press(s, inWindow + ' .hd-parts button[title="editar"]');
      typeIn(s, '#modalclient3 [formcontrolname=cantidad]', '4');
      press(s, 'Guardar parte', '#modalclient3');
      const req = posted(s, 'Part/Put');
      expect(String(req.request.body.cantidad)).toBe('4');
      req.flush(done);
    });

    it('the trash of a part opens its window and "Eliminar" removes it', () => {
      const s = managed({}, { 'Part/1/1': [part] });
      press(s, inWindow + ' .hd-parts button[title="eliminar"]');
      press(s, /Eliminar/, '#modalclient4');
      posted(s, 'Part/Delete/7').flush(done);
    });
  });
});
