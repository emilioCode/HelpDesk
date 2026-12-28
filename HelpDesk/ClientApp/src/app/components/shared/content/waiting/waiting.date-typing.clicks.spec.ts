import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PendingWork } from '../../../../services/pending-work.service';
import { done, inWindow, opened, Orders, posted } from '../../../../testing/orders-testing';
import { typeIn } from '../../../../testing/screen-testing';
import { TestBed } from '@angular/core/testing';

const open = () => opened({ fechaInicio: '2026-10-05T00:00:00' });
const date = (s: Orders, name = 'fechaInicio') => s.element.querySelector<HTMLInputElement>(`${inWindow} [formcontrolname=${name}]`)!;
const sent = (s: Orders) => s.http.match(r => r.url.includes('Ticket/EDIT/'));
const key = (s: Orders, field: HTMLInputElement, name: string) => { field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })); s.detect(); };
const leave = (s: Orders, field: HTMLInputElement) => { field.focus(); field.blur(); s.detect(); };
// What Chrome does at a key: the value it has after it, told with "input" and "change".
function typed(s: Orders, field: HTMLInputElement, pressed: string, value: string) {
  key(s, field, pressed);
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
  s.detect();
}
// The years Chrome goes through while 2026 is written.
const typeYear = (s: Orders, field: HTMLInputElement) =>
  [['2', '0002-12-27'], ['0', '0020-12-27'], ['2', '0202-12-27'], ['6', '2026-12-27']].forEach(([k, v]) => typed(s, field, k, v));
// jsdom does not know a half written date: the browser says it with validity.badInput and an empty value.
const halfWritten = (field: HTMLInputElement) => Object.defineProperty(field, 'validity', { configurable: true, get: () => ({ badInput: true }) });

describe('A date of an order written with the keyboard', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each(['fechaInicio', 'fechaTermino'])('%s is not sent while it is typed, and once when the field is left', (name) => {
    const s = open();
    typeYear(s, date(s, name));
    expect(sent(s)).toHaveLength(0);
    leave(s, date(s, name));
    const requests = sent(s);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body[name]).toBe('2026-12-27');
  });

  it('is sent with Enter, and not again when the field is left', () => {
    const s = open();
    typeYear(s, date(s));
    key(s, date(s), 'Enter');
    leave(s, date(s));
    const requests = sent(s);
    expect(requests).toHaveLength(1);
    expect(requests[0].request.body.fechaInicio).toBe('2026-12-27');
  });

  it('is not sent when the window of the browser loses the focus', () => {
    const s = open();
    const field = date(s);
    field.focus();
    typed(s, field, '2', '0002-12-27');
    field.dispatchEvent(new FocusEvent('blur'));
    expect(sent(s)).toHaveLength(0);
    expect(field.value).toBe('0002-12-27');
  });

  it('chosen in the calendar is sent at once', () => {
    const s = open();
    typeIn(s, inWindow + ' [formcontrolname=fechaInicio]', '2026-12-27');
    expect(posted(s, 'Ticket/EDIT/EDITAR').request.body.fechaInicio).toBe('2026-12-27');
  });

  it('cleared in the calendar is sent at once', () => {
    const s = open();
    typeIn(s, inWindow + ' [formcontrolname=fechaInicio]', '');
    expect(posted(s, 'Ticket/EDIT/EDITAR').request.body.fechaInicio).toBe('');
  });

  it('emptied with the keyboard is sent when the field is left', () => {
    const s = open();
    typed(s, date(s), 'Backspace', '');
    expect(sent(s)).toHaveLength(0);
    leave(s, date(s));
    expect(posted(s, 'Ticket/EDIT/EDITAR').request.body.fechaInicio).toBe('');
  });

  it.each([
    ['half written', '', 'incompleteDate'],
    ['with a year nobody means', '0202-12-27', 'invalidDateYear']
  ])('%s is not sent: leaving the field says it and shows the saved date', (_name, value, message) => {
    const s = open();
    const field = date(s);
    if (!value) { halfWritten(field); }
    typed(s, field, '2', value);
    expect(sent(s)).toHaveLength(0);
    leave(s, field);
    expect(sent(s)).toHaveLength(0);
    expect(field.value).toBe('2026-10-05');
    expect(s.component.ticket.fechaInicio).toBe('2026-10-05');
    expect(s.notify.mock.calls.some(call => call[1] === (s.service.messages as any)[message])).toBe(true);
  });

  it('refused by the server says why and shows the saved date', () => {
    const s = open();
    typed(s, date(s), '6', '2026-10-01');
    leave(s, date(s));
    posted(s, 'Ticket/EDIT/EDITAR').flush({ errors: [{ detail: 'La fecha de inicio no puede ser anterior.' }] }, { status: 400, statusText: 'Error' });
    s.detect();
    expect(date(s).value).toBe('2026-10-05');
    expect(s.notify.mock.calls.some(call => call[1] === 'La fecha de inicio no puede ser anterior.')).toBe(true);
  });

  it('typed and not sent counts as work that is not saved, and saving it sends it', async () => {
    const s = open();
    typeYear(s, date(s));
    const pending = TestBed.inject(PendingWork);
    expect(pending.atRisk).toBe(true);
    const saving = pending.work!.save();
    posted(s, 'Ticket/EDIT/EDITAR').flush({ ...done, data: { ...s.component.ticket } });
    expect(await saving).toBe(true);
  });

  it('half written is work that is not saved, and saving does not empty the date', async () => {
    const s = open();
    halfWritten(date(s));
    typed(s, date(s), 'Backspace', '');
    const pending = TestBed.inject(PendingWork);
    expect(pending.atRisk).toBe(true);
    expect(await pending.work!.save()).toBe(false);
    expect(sent(s)).toHaveLength(0);
  });

  it('typed stays when somebody else saves the order', () => {
    const s = open();
    typeYear(s, date(s));
    s.hub.emit('refresh', 'ticket', 1, 4, 1);
    s.settle({ 'Ticket/2/*': [{ ...s.component.tickets[0], fechaInicio: '2026-10-05T00:00:00' }], 'Trace/1/1': { data: [] } });
    s.detect();
    expect(date(s).value).toBe('2026-12-27');
  });
});
