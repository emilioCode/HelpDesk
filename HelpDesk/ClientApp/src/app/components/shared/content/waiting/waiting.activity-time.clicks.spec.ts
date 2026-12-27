import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inWindow, opened } from '../../../../testing/orders-testing';

// The server says the instant of an activity; the hour and the day shown are the ones of the person who reads it.
describe.each([
  ['America/Santo_Domingo', '10:43 PM 05/10/26'],
  ['UTC', '2:43 AM 06/10/26'],
  ['Europe/Madrid', '4:43 AM 06/10/26']
])('The time of an activity in %s', (zone, shown) => {
  const before = process.env['TZ'];
  beforeEach(() => { process.env['TZ'] = zone; vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => {
    if (before === undefined) { delete process.env['TZ']; } else { process.env['TZ'] = before; }
    vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  it('is the local one', () => {
    const activity = { id: 11, texto: 'Pantalla pedida', userName: 'Carlos', fecha: '2026-10-06T00:00:00', hora: '02:43:00', instantUtc: '2026-10-06T02:43:00Z' };
    const s = opened({}, undefined, 'all', { 'Trace/1/1': { data: [activity] } });
    expect(s.element.querySelector(inWindow + ' #timeline .username .pull-right')!.textContent!.trim()).toBe(shown);
  });
});
