import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseType, openOrders, order, customers, done, inWindow, opened, Orders, posted, traces, part, device } from '../../../../testing/orders-testing';
import { press, typeIn, USERS, reply } from '../../../../testing/screen-testing';

// The buttons of the screen pressed one by one, as a person would, instead of calling the methods.
describe('WaitingComponent, pressing the buttons', () => {
  const alertSpy = vi.fn();
  beforeEach(() => { alertSpy.mockClear(); vi.stubGlobal('alert', alertSpy); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe('the list', () => {
    it('the pencil of a row opens that order in the window', () => {
      const s = opened();
      expect(s.component.option).toBe('edit');
      expect(s.component.ticket.id).toBe(1);
      expect(s.element.querySelector(inWindow + ' .hd-dialog-title')!.textContent).toContain('5');
    });

    it('the card of the phone opens the order too', () => {
      const s = openOrders({ mode: 'all' });
      s.element.querySelector<HTMLElement>('.hd-order-card')!.click(); s.detect();
      expect(s.component.option).toBe('edit');
      s.settle();
    });

    it('"Crear orden" opens an empty window, and "Crear orden" sends what was chosen and typed', () => {
      const s = openOrders({ mode: 'all' });
      press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': customers }); s.detect();
      expect(s.component.option).toBe('add');
      typeIn(s, inWindow + ' [formcontrolname=idCliente]', '2');
      chooseType(s, 'Servicio a Domicilio');
      typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
      typeIn(s, inWindow + ' [placeholder="Falla Reportada"]', 'No enciende');
      press(s, 'Crear orden', inWindow + ' .hd-dialog-foot');
      const req = posted(s, 'api/Ticket');
      expect(req.request.body).toMatchObject({ idCliente: '2', tipoSolicitud: 'Servicio a Domicilio', tipoServicio: 'Renta', descripcion: 'No enciende' });
      req.flush({ ...done, data: { id: 50, noSecuencia: 13 } });
      expect(s.toasts()).toContain('No:13');
    });

    it('"Cerrar" of the window loads the list again', () => {
      const s = opened();
      press(s, 'Cerrar', inWindow + ' .hd-dialog-foot');
      s.http.match(r => r.url.includes('api/Ticket/')).forEach(r => r.flush([]));
    });
  });

  describe('the order in the window', () => {
    it('"Enviar al cliente" asks the server to send the link', () => {
      const s = opened();
      press(s, /Enviar al cliente/);
      posted(s, 'Tracking/Email/1').flush({ ...done, title: 'Enviado' });
      expect(s.toasts().join()).toContain('Enviado');
    });

    it('"Copiar enlace" asks for the link and copies it', async () => {
      const s = opened();
      const write = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
      press(s, /Copiar enlace/);
      const req = s.http.expectOne(r => r.url.endsWith('Tracking/Link/1'));
      req.flush({ data: { url: 'https://x/t/abc' } });
      await vi.waitFor(() => expect(write).toHaveBeenCalledWith('https://x/t/abc'));
    });

    it('changing the dates sends the order', () => {
      const s = opened({ estado: 'en Proceso' });
      typeIn(s, inWindow + ' [formcontrolname=fechaTermino]', '2026-10-09');
      const req = posted(s, 'Ticket/EDIT/EDITAR');
      expect(req.request.body).toMatchObject({ id: 1, fechaTermino: '2026-10-09' });
      req.flush({ code: '1', data: order({ fechaTermino: '2026-10-09T00:00:00' }) });
    });

    it('choosing a state asks and sends it', () => {
      const s = opened({ estado: 'Abierto', idUsuario: 4 });
      typeIn(s, inWindow + ' [formcontrolname=estado]', 'en Proceso');
      const req = posted(s, 'Ticket/EDIT/ESTADO');
      expect(req.request.body).toMatchObject({ id: 1, estado: 'en Proceso' });
      req.flush({ code: '1', data: order({ estado: 'en Proceso' }) });
    });

    it('choosing a technician sends the assignment', async () => {
      const s = opened({ idUsuario: 0, estado: 'Abierto' }, USERS.admin, 'all', { 'User/2/*': [{ id: 4, nombre: 'Carlos', cuentaUsuario: 'tecnico1' }] });
      s.component.users = [{ id: 4, nombre: 'Carlos', cuentaUsuario: 'tecnico1' }]; s.detect();
      typeIn(s, inWindow + ' [formcontrolname=idUsuario]', '4');
      await reply('Asignar orden');
      const req = posted(s, 'Ticket/EDIT/USUARIO');
      expect(req.request.body).toMatchObject({ id: 1 });
      req.flush({ code: '1', data: order({ idUsuario: 4 }) });
    });

    it('"Aprobar" approves a completed order', async () => {
      const s = opened({ estado: 'Completado', aprobadoPor: null, fechaTermino: '2026-10-06T00:00:00', horaTermino: '17:00:00' });
      press(s, 'Aprobar');
      await reply('Confirmar completado');
      posted(s, 'Ticket/EDIT/APROBAR').flush({ code: '1', data: order({ estado: 'Completado', aprobadoPor: 2 }) });
    });
  });

  describe('the devices of the order', () => {
    const fill = (s: Orders) => ['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial'].forEach((n, i) => typeIn(s, '#modalclient5 [formcontrolname=' + n + ']', ['Laptop', 'No enciende', 'Lenovo', 'E14', 'SN1'][i]));

    it('the plus opens the window, "Agregar equipo" sends the device and "Cancelar" leaves without sending', () => {
      const s = opened({ tipoSolicitud: 'Servicio a Domicilio' });
      s.element.querySelector<HTMLElement>(inWindow + ' .hd-devices th button.ord-add')!.click(); s.detect();
      expect(s.component.deviceAdding).toBe(true);
      fill(s);
      press(s, 'Agregar equipo', '#modalclient5');
      const req = posted(s, 'Device/PostOne');
      expect(req.request.body).toMatchObject({ marca: 'Lenovo', idSolicitud: 1 });
      req.flush(done);
      s.settle({ 'Trace/1/1': { data: traces } });
      s.element.querySelector<HTMLElement>(inWindow + ' .hd-devices th button.ord-add')!.click(); s.detect();
      press(s, 'Cancelar', '#modalclient5');
      s.http.expectNone(r => r.url.endsWith('Device/PostOne'));
    });
  });


  describe('the activities', () => {
    it('typing an activity and pressing the button sends it', () => {
      const s = opened();
      typeIn(s, inWindow + ' input[placeholder^="Escribe una actividad"]', 'Se pidió la pieza');
      press(s, /Colocar actividad/);
      const req = posted(s, 'api/Trace');
      expect(req.request.body).toMatchObject({ texto: 'Se pidió la pieza', idSolicitud: 1, idUsuario: 2 });
      req.flush(done);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
    });

    it('pressing Enter in the field sends it too', () => {
      const s = opened();
      const field = typeIn(s, inWindow + ' input[placeholder^="Escribe una actividad"]', 'Otra nota');
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })); s.detect();
      posted(s, 'api/Trace').flush(done);
    });

    it('the stars and tags of an activity change it, and the eye shows it to the customer', () => {
      const s = opened();
      const toggles = Array.from(s.element.querySelectorAll<HTMLElement>(inWindow + ' .hd-toggle'));
      expect(toggles.length).toBeGreaterThanOrEqual(3);
      toggles[0].click(); s.detect();
      expect(posted(s, 'Trace/Put').request.body).toMatchObject({ id: 11, favorito: true });
      s.http.match(r => r.url.endsWith('Trace/Put')).forEach(r => r.flush(done));
      toggles[toggles.length - 1].click(); s.detect();
      s.http.match(r => r.url.includes('Trace/Visible') || r.url.endsWith('Trace/Put')).forEach(r => r.flush(done));
      toggles[0].dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true })); s.detect();
      s.http.match(r => r.url.endsWith('Trace/Put')).forEach(r => r.flush(done));
    });
  });

  describe('the parts', () => {
    const withParts = () => opened({}, USERS.admin, 'all', { 'Part/1/1': [part] });
    const tab = (s: Orders) => s.element.querySelector<HTMLElement>(inWindow + ' .hd-parts')!;

    it('the plus opens the row, the check sends the part and the cross closes the row', () => {
      const s = withParts();
      tab(s).querySelector<HTMLElement>('th button.parts-add')!.click(); s.detect();
      expect(s.component.addPart).toBe(true);
      typeIn(s, inWindow + ' .hd-parts [formcontrolname=cantidad]', '3');
      typeIn(s, inWindow + ' .hd-parts [formcontrolname=noSerial]', 'RAM-1');
      typeIn(s, inWindow + ' .hd-parts [formcontrolname=descripcion]', 'Memoria');
      tab(s).querySelector<HTMLElement>('.fa-check')!.parentElement!.click(); s.detect();
      const req = posted(s, 'api/Part');
      expect(req.request.body).toMatchObject({ noSerial: 'RAM-1', idSolicitud: 1 });
      req.flush(done);
      tab(s).querySelector<HTMLElement>('.fa-remove')!.parentElement!.click(); s.detect();
      expect(s.component.addPart).toBe(false);
    });

    it('the pencil of a part turns its card into a form and "Guardar parte" sends the change', () => {
      const s = withParts();
      tab(s).querySelector<HTMLElement>('button[title="editar"]')!.click(); s.detect();
      press(s, 'Guardar parte', inWindow + ' .parts-editing');
      posted(s, 'Part/Put').flush(done);
    });

    it('the trash of a part opens its window and "Eliminar" removes it', () => {
      const s = withParts();
      tab(s).querySelector<HTMLElement>('.btn-link[data-target="#modalclient4"]')!.click(); s.detect();
      press(s, /Eliminar/, '#modalclient4');
      posted(s, 'Part/Delete/7').flush(done);
    });

    it('"Cancelar" of the form brings the card back and sends nothing', () => {
      const s = withParts();
      tab(s).querySelector<HTMLElement>('button[title="editar"]')!.click(); s.detect();
      typeIn(s, inWindow + ' .parts-editing [formcontrolname=descripcion]', 'Otra');
      press(s, 'Cancelar', inWindow + ' .parts-editing');
      expect(tab(s).querySelector('.parts-editing')).toBeNull();
      expect(tab(s).querySelector('.parts-name')!.textContent).toBe('Pantalla');
      s.http.expectNone(r => r.url.includes('Part/'));
    });
  });

  describe('the devices already saved', () => {
    const withDevice = () => opened({ tipoSolicitud: 'Servicio Taller' }, USERS.admin, 'pending', { 'Device/1': [device] });

    it('the pencil opens the window of the device and "Guardar equipo" sends the change', () => {
      const s = withDevice();
      s.element.querySelector<HTMLElement>(inWindow + ' button[title="editar"][data-target="#modalclient5"]')!.click(); s.detect();
      press(s, 'Guardar equipo', '#modalclient5');
      posted(s, 'Device/Put').flush(done);
    });

    it('the trash opens the window of the device and "Eliminar" removes it', () => {
      const s = withDevice();
      s.element.querySelector<HTMLElement>(inWindow + ' button[data-target="#modalclient6"]')!.click(); s.detect();
      press(s, /Eliminar/, '#modalclient6');
      posted(s, 'Device/Delete/5').flush(done);
    });

    // What each field of a window shows, by its label.
    const fields = (s: Orders, window: string) => Object.fromEntries(Array.from(s.element.querySelectorAll(window + ' .form-group'))
      .map(g => [g.querySelector('label')!.textContent!.replace(/\s*\*\s*obligatorio$/, '').trim(), g.querySelector<HTMLInputElement>('input, textarea')!.value]));

    it('the window to edit a device shows each value next to its name, and the one to remove it says which one it is', () => {
      const s = withDevice();
      s.element.querySelector<HTMLElement>(inWindow + ' button[data-target="#modalclient6"]')!.click(); s.detect();
      const shownValues = { 'Descripción': 'Laptop', 'Falla reportada': 'No enciende', 'Marca': 'Lenovo', 'Modelo': 'E14', 'Serial No.': 'SN1' };
      expect(fields(s, '#modalclient5')).toEqual(shownValues);
      const remove = s.element.querySelector('#modalclient6')!;
      expect(remove.querySelector('.hd-dialog-title')!.textContent).toBe('¿Eliminar el equipo Laptop?');
      expect(remove.querySelector('.hd-dialog-text')!.textContent).toBe('Lenovo · E14 · SN1. Esta acción no se puede deshacer.');
      expect(remove.querySelector('[data-autofocus]')!.textContent).toBe('Cancelar');
      expect(remove.querySelector('.hd-btn-danger')!.textContent).toBe('Eliminar equipo');
    });

    it('"Cancelar" of the window reloads the devices', () => {
      const s = withDevice();
      s.element.querySelector<HTMLElement>(inWindow + ' button[title="editar"][data-target="#modalclient5"]')!.click(); s.detect();
      press(s, 'Cancelar', '#modalclient5');
      s.http.match(r => r.url.includes('Device/')).forEach(r => r.flush([device]));
    });
  });
  describe('the customers', () => {
    it('"Desea validar/crear cliente" lists them, and the circle chooses one', () => {
      const s = openOrders({ mode: 'all' });
      press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': customers }); s.detect();
      press(s, /Desea validar/);
      s.settle({ 'Costumer/2/*': customers }); s.detect();
      const choose = s.element.querySelector<HTMLElement>('#modalclient tbody tr a.btn-link')!;
      choose.click(); s.detect();
      expect(s.component.ticket.idCliente).toBe('2');
    });

    it('"agregar cliente" opens the new customer form and "Crear" sends it', () => {
      const s = openOrders({ mode: 'all' });
      press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': customers }); s.detect();
      press(s, /Desea validar/); s.settle({ 'Costumer/2/*': customers }); s.detect();
      press(s, /agregar cliente/, '#modalclient');
      typeIn(s, '#modalclient2 [formcontrolname=nombre]', 'Cliente nuevo');
      typeIn(s, '#modalclient2 [formcontrolname=rnc]', '999');
      press(s, 'Crear', '#modalclient2 .modal-footer');
      const req = posted(s, 'api/Costumer');
      expect(req.request.body).toMatchObject({ nombre: 'Cliente nuevo' });
      req.flush({ ...done, data: { id: 9 } });
      s.settle();
    });
  });
});
