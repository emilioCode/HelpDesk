import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOrders, order } from '../../../../testing/orders-testing';
import { press, typeIn, USERS, reply } from '../../../../testing/screen-testing';

const inWindow = '#modal-default';

/** Opens the list of the mode with one order and presses its pencil. */
function open(mode: string, over: any, user: any = USERS.admin) {
  const s = openOrders({ mode }, user, { tickets: [order(over)] });
  press(s, '#example2 tbody tr a.btn-link'); s.settle({ 'Trace/1/1': { data: [] } }); s.detect();
  return s;
}
const plus = (s: ReturnType<typeof open>) => s.element.querySelector<HTMLElement>(inWindow + ' .hd-parts thead th:last-child')!;

describe('The button to add a part', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('stays hidden in Completadas when the order is reopened from its window', async () => {
    const s = open('finished', { estado: 'Completado' });
    expect(plus(s).hidden).toBe(true);
    typeIn(s, inWindow + ' [formcontrolname=estado]', 'Abierto');
    await reply('Reabrir orden');
    s.http.expectOne(r => r.method === 'POST' && r.url.endsWith('Ticket/EDIT/ESTADO')).flush({ code: '1', data: order({ estado: 'Abierto' }) });
    s.detect();
    expect(s.component.ticket.estado).toBe('Abierto');
    expect(plus(s).hidden).toBe(true);
  });

  it.each([
    ['all', 4, USERS.admin], ['pending', 0, USERS.admin], ['inbox', 2, USERS.admin], ['inbox', 4, USERS.technician]
  ])('opens the row to write the part in the mode %s (technician of the order: %s)', (mode, idUsuario, user) => {
    const s = open(mode, { estado: 'en Proceso', idUsuario }, user);
    expect(plus(s).hidden).toBe(false);
    plus(s).querySelector('button')!.click(); s.detect();
    expect(s.element.querySelector<HTMLElement>(inWindow + ' .hd-parts tbody tr')!.hidden).toBe(false);
  });
});
