import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseType, customers, device, done, inWindow, openOrders, opened, order, Orders, posted, traces } from '../../../../testing/orders-testing';
import { escape, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { hideOpenModals, installPageBehaviors, isModalOpen } from '../../../../ui/page-behaviors';

// Devices are added and edited in the same window, opened over the window of the order.
const dialog = '#modalclient5';
const fields = { descripcion: 'Laptop', fallaReportada: 'No enciende', marca: 'Lenovo', modelo: 'E14', noSerial: 'SN1' };
const q = <T extends HTMLElement = HTMLElement>(s: Orders, selector: string) => s.element.querySelector<T>(selector)!;
const later = () => new Promise(resolve => setTimeout(resolve));
const isOpen = (s: Orders, selector = dialog) => isModalOpen(q(s, selector));
const orderOpen = (s: Orders) => isModalOpen(q(s, inWindow));
const fill = (s: Orders, over: Partial<typeof fields> = {}) =>
  Object.entries({ ...fields, ...over }).forEach(([name, value]) => typeIn(s, dialog + ` [formcontrolname=${name}]`, value));
const note = (s: Orders) => q(s, inWindow + ' .ord-unsaved').textContent!.trim();
const addButtons = (s: Orders) => Array.from(s.element.querySelectorAll<HTMLButtonElement>(inWindow + ' .hd-devices .ord-add'))
  .filter(b => !b.hidden && !b.closest('[hidden]'));
const cards = (s: Orders) => Array.from(s.element.querySelectorAll<HTMLElement>(inWindow + ' .hd-devices .ord-card')).map(c => c.textContent!.replace(/\s+/g, ' '));
const add = (s: Orders) => { addButtons(s)[0].click(); s.detect(); };
const confirm = (s: Orders) => { q<HTMLButtonElement>(s, dialog + ' .hd-btn-primary').click(); s.detect(); };
const cancel = (s: Orders) => press(s, 'Cancelar', dialog);
const edit = (s: Orders) => press(s, inWindow + ' .hd-devices button[title="editar"]');

function existing(over: any = {}, user: any = USERS.admin, mode = 'all') {
  const s = openOrders({ mode }, user);
  s.component.tickets = [order(over)];
  s.detect();
  press(s, '#example2 tbody tr a.btn-link');
  s.settle({ 'Trace/1/1': { data: traces }, 'Device/1': [device] });
  s.detect();
  return s;
}

function creating(type = 'Servicio Taller') {
  const s = openOrders({ mode: 'all' });
  press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': customers }); s.detect();
  if (type) chooseType(s, type);
  return s;
}

describe('WaitingComponent, adding and editing a device', () => {
  beforeAll(() => installPageBehaviors());
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { hideOpenModals(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('has no fields to write a device in the window of the order', () => {
    const s = existing();
    expect(s.element.querySelector(inWindow + ' .hd-devices input, ' + inWindow + ' .hd-devices textarea')).toBeNull();
  });

  describe('in a new order', () => {
    it.each(['Servicio Taller', 'Servicio a Domicilio', ''])('of type "%s" the device is kept with the order, sending nothing', type => {
      const s = creating(type);
      add(s);
      expect(shownDialog()!.title).toBe('Agregar equipo');
      expect(document.activeElement).toBe(q(s, dialog + ' [formcontrolname=descripcion]'));
      fill(s);
      confirm(s);
      expect(isOpen(s)).toBe(false);
      expect(orderOpen(s)).toBe(true);
      expect(s.component.devices).toEqual([expect.objectContaining({ ...fields, idSolicitud: 0, idEmpresa: 1 })]);
      expect(cards(s)[0]).toContain('Lenovo');
      s.http.expectNone(r => r.method === 'POST');
    });

    it('sends the devices once the order is created', () => {
      const s = creating();
      add(s); fill(s); confirm(s);
      typeIn(s, inWindow + ' [formcontrolname=idCliente]', '2');
      typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
      press(s, 'Crear orden', inWindow + ' .hd-dialog-foot');
      posted(s, 'api/Ticket').flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success', data: { id: 7, noSecuencia: 12 } });
      expect(posted(s, 'Device/PostArray').request.body).toEqual([expect.objectContaining({ ...fields, idSolicitud: 7 })]);
    });

    it('a device left half written is not kept, and the window of the order is untouched', async () => {
      const s = creating();
      const before = note(s);
      add(s);
      typeIn(s, dialog + ' [formcontrolname=marca]', 'Dell');
      cancel(s); await later();
      await reply('Seguir sin guardar');
      s.detect();
      expect(isOpen(s)).toBe(false);
      expect(orderOpen(s)).toBe(true);
      expect(s.component.devices).toEqual([]);
      expect(note(s)).toBe(before);
    });

    it('opens empty again after one was added', () => {
      const s = creating();
      add(s); fill(s); confirm(s);
      add(s);
      expect(q<HTMLInputElement>(s, dialog + ' [formcontrolname=descripcion]').value).toBe('');
      expect(q(s, dialog + ' .field-error')).toBeNull();
    });

    it('stops offering to add after four, and the focus goes to the section', async () => {
      const s = creating();
      for (let i = 0; i < 4; i++) { add(s); fill(s); confirm(s); }
      await later();
      expect(s.component.devices.length).toBe(4);
      expect(addButtons(s)).toEqual([]);
      expect(document.activeElement).toBe(q(s, inWindow + ' #li_activity'));
    });
  });

  describe('in an order that exists', () => {
    it.each([
      ['all', {}, USERS.admin], ['pending', {}, USERS.admin], ['inbox', {}, USERS.admin],
      ['inbox', { tipoSolicitud: 'Servicio a Domicilio' }, USERS.technician]
    ])('in %s (%o) the device is sent at once, and the window closes when the server takes it', (mode, over, user) => {
      const s = existing(over, user, mode);
      add(s); fill(s); confirm(s);
      const req = posted(s, 'Device/PostOne');
      expect(req.request.body).toMatchObject({ ...fields, id: 0, idSolicitud: 1, idEmpresa: 1 });
      expect(isOpen(s)).toBe(true);
      confirm(s);
      s.http.expectNone(r => r.url.endsWith('Device/PostOne'));
      req.flush(done);
      s.detect();
      expect(isOpen(s)).toBe(false);
      expect(orderOpen(s)).toBe(true);
    });

    it.each([
      ['a technician of an order of the workshop', 'inbox', {}, USERS.technician],
      ['Completadas', 'finished', { estado: 'Completado' }, USERS.admin],
      ['a completed order', 'all', { estado: 'Completado' }, USERS.admin]
    ])('%s has no button to add', (_, mode, over, user) => {
      const s = existing(over, user, mode);
      expect(addButtons(s)).toEqual([]);
    });

    it.each([
      ['refuses it', (req: any) => req.flush({ code: '0', title: 'No', message: 'Falló', icon: 'warning' })],
      ['fails', (req: any) => req.flush({}, { status: 500, statusText: 'Error' })]
    ])('when the server %s the window stays with what was typed, to try again', (_, answer) => {
      const s = existing();
      add(s); fill(s); confirm(s);
      answer(posted(s, 'Device/PostOne'));
      s.detect();
      expect(isOpen(s)).toBe(true);
      expect(q<HTMLInputElement>(s, dialog + ' [formcontrolname=marca]').value).toBe('Lenovo');
      confirm(s);
      posted(s, 'Device/PostOne').flush(done);
    });

    it.each([
      ['refuses it', (req: any) => req.flush({ code: '0', title: 'No', message: 'Falló', icon: 'warning' })],
      ['fails', (req: any) => req.flush({}, { status: 500, statusText: 'Error' })]
    ])('when the server %s an edit the window stays with what was typed', (_, answer) => {
      const s = existing();
      edit(s);
      typeIn(s, dialog + ' [formcontrolname=marca]', 'Dell');
      confirm(s);
      answer(posted(s, 'Device/Put'));
      s.detect();
      expect(isOpen(s)).toBe(true);
      expect(q<HTMLInputElement>(s, dialog + ' [formcontrolname=marca]').value).toBe('Dell');
    });

    it('a device being edited does not change in the list until the server takes it', () => {
      const s = existing();
      edit(s);
      expect(shownDialog()!.title).toBe('Editar equipo');
      typeIn(s, dialog + ' [formcontrolname=marca]', 'Dell');
      expect(s.component.devices[0].marca).toBe('Lenovo');
      expect(note(s)).toBe('Cambios sin guardar: 1');
      confirm(s);
      const req = posted(s, 'Device/Put');
      expect(s.component.devices[0].marca).toBe('Lenovo');
      req.flush(done);
      s.detect();
      expect(s.component.devices[0].marca).toBe('Dell');
      expect(isOpen(s)).toBe(false);
      expect(note(s)).toBe('');
    });

    it.each(['Cancelar', 'cross', 'Escape'])('%s asks when something changed, and discarding leaves the device as it was', async way => {
      const s = existing();
      edit(s);
      typeIn(s, dialog + ' [formcontrolname=marca]', 'Dell');
      if (way === 'Escape') await escape();
      else if (way === 'cross') press(s, dialog + ' .hd-dialog-cross');
      else cancel(s);
      await later();
      expect(shownDialog()!.title).toBe('Cambios sin guardar');
      await reply('Seguir sin guardar');
      s.detect();
      expect(isOpen(s)).toBe(false);
      expect(orderOpen(s)).toBe(true);
      expect(s.component.devices[0].marca).toBe('Lenovo');
      expect(note(s)).toBe('');
      s.http.expectNone(r => r.url.includes('Device/'));
    });

    it('Escape closes only the window of the device', async () => {
      const s = existing();
      edit(s);
      await escape();
      s.detect();
      expect(isOpen(s)).toBe(false);
      expect(orderOpen(s)).toBe(true);
    });

    it('a live refresh of the order does not wipe what is being typed', () => {
      const s = existing();
      add(s); fill(s);
      s.hub.emit('refresh', 'ticket', 1, 4, 1);
      s.settle({ 'Ticket/2/*': [order()], 'Trace/1/1': { data: traces }, 'Device/1': [device] });
      s.settle({ 'Trace/1/1': { data: traces }, 'Device/1': [device] });
      s.detect();
      expect(isOpen(s)).toBe(true);
      expect(q<HTMLInputElement>(s, dialog + ' [formcontrolname=descripcion]').value).toBe('Laptop');
    });
  });
});
