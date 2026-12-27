import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOrders, order } from '../../../../testing/orders-testing';
import { press, typeIn } from '../../../../testing/screen-testing';

const inWindow = '#modal-default';
const day = (s: ReturnType<typeof openOrders>) => s.element.querySelector(inWindow + ' .hd-schedule .input-group span')!.textContent!.trim();
const field = (s: ReturnType<typeof openOrders>, name: string) => s.element.querySelector<HTMLInputElement>(`${inWindow} [formcontrolname=${name}]`)!;

// The dates of an order are days: they are the same for a person behind UTC, in UTC and ahead of it.
describe.each(['America/Santo_Domingo', 'UTC', 'Europe/Madrid'])('The dates of an order in %s', (zone) => {
  const before = process.env['TZ'];
  beforeEach(() => { process.env['TZ'] = zone; vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => {
    if (before === undefined) { delete process.env['TZ']; } else { process.env['TZ'] = before; }
    vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  it('the test runs in that time zone', () => {
    const winterOffset = { 'America/Santo_Domingo': 240, 'UTC': 0, 'Europe/Madrid': -60 }[zone];
    expect(new Date(2026, 11, 26).getTimezoneOffset()).toBe(winterOffset);
  });

  it.each(['2026-12-26T00:00:00', '2026-12-26T00:00:00+00:00'])('an order just created shows the day the server gave (%s)', (created) => {
    const s = openOrders({ mode: 'all' });
    press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': [{ id: 2, nombre: 'Bufete', rnc: '1' }] }); s.detect();
    typeIn(s, inWindow + ' [formcontrolname=idCliente]', '2');
    typeIn(s, inWindow + ' [formcontrolname=tipoSolicitud]', 'Servicio a Domicilio');
    typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
    typeIn(s, inWindow + ' input[placeholder="Falla Reportada"]', 'No enciende');
    press(s, 'Crear', inWindow + ' .modal-footer');
    s.http.expectOne(r => r.method === 'POST' && r.url.endsWith('api/Ticket')).flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success', data: { id: 50, noSecuencia: 13, fechaCreacion: created } });
    s.detect();
    expect(day(s)).toBe('26/12/2026');
    expect(s.element.querySelector(inWindow + ' .hd-order-head')!.textContent).toContain('26/12/2026');
    expect(field(s, 'fechaInicio').min).toBe('2026-12-26');
  });

  it('opening an order leaves its start and end days as they are', () => {
    const s = openOrders({ mode: 'all' }, undefined, { tickets: [order({ fechaCreacion: '2026-12-26T00:00:00', fechaInicio: '2026-12-27T00:00:00', fechaTermino: '2026-12-28T00:00:00', horaTermino: '17:00:00' })] });
    press(s, '#example2 tbody tr a.btn-link'); s.settle({ 'Trace/1/1': { data: [] } }); s.detect();
    expect(day(s)).toBe('26/12/2026');
    expect(field(s, 'fechaInicio').value).toBe('2026-12-27');
    expect(field(s, 'fechaTermino').value).toBe('2026-12-28');
  });
});
