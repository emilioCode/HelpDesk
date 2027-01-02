import { TestBed } from '@angular/core/testing';
import { Calendar } from '@fullcalendar/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { order } from '../../../../testing/orders-testing';
import { openScreen, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { PendingWork } from '../../../../services/pending-work.service';
import { hideOpenModals } from '../../../../ui/page-behaviors';
import { CalendarComponent } from './calendar.component';

// The order opened from the calendar, and the calendar after something is saved. Today is Tuesday 12 January 2027.
const ticket = (over: any = {}) => order({ fechaCreacion: '2027-01-04T00:00:00', fechaInicio: '2027-01-11T00:00:00', ...over });
const event = (ticketOver: any = {}, over: any = {}) => {
  const t = ticket(ticketOver);
  return { title: 'Orden', start: t.fechaInicio, end: t.fechaTermino, customer: { id: 2, nombre: t.cliente }, devices: [], ticket: t,
    user: t.idUsuario ? { id: t.idUsuario, nombre: t.idUsuario === 4 ? 'Carlos Ramírez' : 'María Santos', acceso: 'TECNICO' } : null, ...over };
};
const width = window.innerWidth;
const resize = (value: number) => { Object.defineProperty(window, 'innerWidth', { configurable: true, value }); };
const tick = () => new Promise(resolve => setTimeout(resolve));

function open(events: any[] = [event()], user: any = USERS.admin) {
  vi.spyOn(Calendar.prototype, 'render').mockImplementation(() => { });
  const s = openScreen(CalendarComponent, user);
  document.body.appendChild(s.element);
  s.detect();
  s.answer('api/Event', { data: events });
  s.detect();
  return s;
}
type Screen = ReturnType<typeof open>;
const window_ = (s: Screen) => s.element.querySelector<HTMLElement>('app-waiting #modal-default');
const isOpen = (s: Screen) => !!window_(s)?.classList.contains('in');
const field = (name: string) => `#modal-default [formcontrolname=${name}]`;

/** Presses "Abrir orden" in the detail of the event, and answers what its window asks for. */
async function openOrder(s: Screen, list: any[] = [ticket()], index = 0) {
  s.component.openDetail(s.component.allEvents[index]);
  press(s, 'Abrir orden');
  await tick();
  s.detect();
  const asked = s.answer(/api\/Ticket\/\d+\/(\*|unique)$/, list);
  s.detect();
  s.settle({ 'Trace/1/1': { data: [] } });
  s.detect();
  return asked.request.url.replace('http://app/api/', '');
}
const notice = (s: Screen, ...args: any[]) => s.hub.emit('refresh', ...(args.length ? args : ['ticket', 1, 4, 99]));
const numbers = (s: Screen) => s.component.events.map(e => (e.ticket as any).noSecuencia);

describe('An order opened from the calendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 12, 15, 0));
    localStorage.clear();
  });
  afterEach(async () => {
    hideOpenModals();
    document.querySelectorAll('[id^=root]').forEach(e => e.remove());
    vi.useRealTimers();
    vi.restoreAllMocks();
    resize(width);
    localStorage.clear();
    await vi.waitFor(() => { if (document.querySelector('.modal-backdrop')) { throw new Error('a window is still closing'); } }, { timeout: 5000, interval: 20 });
  });

  describe('its window', () => {
    it.each(['moderator', 'admin', 'root'] as const)('is the one of "Órdenes de servicio" for %s', async role => {
      const s = open([event()], USERS[role]);
      expect(await openOrder(s)).toBe('Ticket/' + USERS[role].id + '/*');
      expect(isOpen(s)).toBe(true);
      expect(window_(s)!.querySelector('.hd-dialog-title')!.textContent).toBe('Orden No.5');
      // The technician can be changed.
      expect(s.element.querySelector<HTMLSelectElement>(field('idUsuario'))!.disabled).toBe(false);
    });

    it('is the one of the inbox for a technician, who neither assigns nor approves', async () => {
      const done = { estado: 'Completado' };
      const s = open([event(done)], USERS.technician);
      expect(await openOrder(s, [ticket(done)])).toBe('Ticket/4/unique');
      expect(isOpen(s)).toBe(true);
      expect(s.element.querySelector(field('idUsuario'))).toBeNull();
      expect(() => press(s, 'Aprobar', '#modal-default')).toThrow();
    });

    it('lets a moderator approve a completed order', async () => {
      const done = { estado: 'Completado', fechaTermino: '2027-01-12T00:00:00', horaTermino: '10:00:00' };
      const s = open([event(done)], USERS.moderator);
      await openOrder(s, [ticket(done)]);
      press(s, 'Aprobar', '#modal-default');
      await reply('Confirmar completado');
      const sent = s.http.expectOne(r => r.url.endsWith('Ticket/EDIT/APROBAR'));
      expect(sent.request.body.aprobadoPor).toBe(USERS.moderator.id);
    });

    it('comes without the list of its screen, and the calendar stays behind', async () => {
      const s = open();
      await openOrder(s);
      expect(s.element.querySelector('app-waiting :is(.hd-view-switch, .hd-cards)')).toBeNull();
      expect(s.element.querySelector('#calendar')).not.toBeNull();
    });

    it('does not open for a technician when the order is approved', async () => {
      const s = open([event({ estado: 'Completado', aprobadoPor: 9 })], USERS.technician);
      await s.component.openOrder(s.component.events[0]);
      expect(s.component.orderWindow).toBeNull();
      expect(s.element.querySelector('app-waiting')).toBeNull();
    });

    it('opens on the phone too', async () => {
      resize(400);
      const s = open();
      await openOrder(s);
      expect(isOpen(s)).toBe(true);
      expect(s.component.view).toBe('phone');
    });

    it('goes away when it is closed, in the same view and week, and another one can be opened', async () => {
      const s = open([event(), event({ id: 2, noSecuencia: 9 })]);
      press(s, 'Semana');
      press(s, '›');
      await openOrder(s);
      press(s, '#btnClose');
      await tick();
      expect(s.element.querySelector('app-waiting')).toBeNull();
      expect(s.component.view).toBe('week');
      expect(s.component.weekStart).toEqual(new Date(2027, 0, 18));
      await openOrder(s, [ticket(), ticket({ id: 2, noSecuencia: 9 })], 1);
      expect(window_(s)!.querySelector('.hd-dialog-title')!.textContent).toBe('Orden No.9');
    });

    it('gives the focus back to where it was opened from', async () => {
      const s = open([event({ fechaInicio: null })]);
      const card = s.element.querySelector<HTMLElement>('.hd-cal-undated button')!;
      card.focus();
      await openOrder(s, [ticket({ fechaInicio: null })]);
      press(s, '#btnClose');
      await tick();
      expect(document.activeElement).toBe(card);
    });

    it('says so when the order is no longer for this person, and nothing is left behind', async () => {
      const s = open([event()], USERS.technician);
      await openOrder(s, []);
      await tick();
      expect(s.notify).toHaveBeenCalledWith(s.service.messages.titleOrderNotFound, s.service.messages.orderNotFound, 'warning');
      expect(s.component.orderWindow).toBeNull();
    });

    it('can be tried again when the orders could not be loaded', async () => {
      const s = open();
      s.component.openDetail(s.component.events[0]);
      press(s, 'Abrir orden');
      await tick();
      s.answer('Ticket/2/*', {}, { status: 500 });
      await tick();
      expect(s.component.orderWindow).toBeNull();
      await openOrder(s);
      expect(isOpen(s)).toBe(true);
    });

    it('asks before leaving something unsaved', async () => {
      const s = open();
      await openOrder(s);
      typeIn(s, '#modal-default input[placeholder^="Escribe una actividad"]', 'A medias');
      expect(TestBed.inject(PendingWork).wouldLose('/costumer')).toBe(true);
      press(s, '#modal-default .hd-dialog-cross');
      await tick();
      expect(isOpen(s)).toBe(true);
      expect(shownDialog()).not.toBeNull();
    });
  });

  describe('after saving', () => {
    it('the change is told with the notice of always, also when the window closes before the answer', async () => {
      const s = open();
      await openOrder(s);
      const time = s.element.querySelector<HTMLInputElement>(field('horaInicio'))!;
      time.value = '11:00';
      time.dispatchEvent(new Event('input', { bubbles: true }));
      time.dispatchEvent(new Event('change', { bubbles: true }));
      press(s, '#btnClose');
      await tick();
      // Still there: it has to tell the others.
      expect(s.element.querySelector('app-waiting')).not.toBeNull();
      expect(s.hub.invoke).not.toHaveBeenCalled();
      s.answer('Ticket/EDIT/EDITAR', { code: '1', data: ticket({ horaInicio: '11:00:00' }) });
      await tick();
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
      expect(s.element.querySelector('app-waiting')).toBeNull();
    });
  });

  describe('the notice of a change', () => {
    it('brings the events again, in the same view, week and filters', () => {
      const s = open([event(), event({ id: 2, noSecuencia: 9, estado: 'Abierto' })]);
      press(s, 'Semana');
      press(s, '›');
      typeIn(s, 'select[name=status]', 'progress');
      const drawn = s.component.calendar;
      notice(s);
      expect(s.service.isLoading).toBe(false);
      s.answer('api/Event', { data: [event(), event({ id: 2, noSecuencia: 9 }), event({ id: 3, noSecuencia: 3, estado: 'Abierto' })] });
      expect(numbers(s)).toEqual([5, 9]);
      expect(s.component.view).toBe('week');
      expect(s.component.weekStart).toEqual(new Date(2027, 0, 18));
      expect(s.component.filters.status).toBe('progress');
      // The same calendar with other events: the page does not jump.
      expect(s.component.calendar).toBe(drawn);
    });

    it('moves the order in the calendar that is drawn', () => {
      const s = open();
      const titles = () => s.component.calendar!.getEvents().map(e => e.startStr.slice(0, 10) + ' ' + e.title);
      expect(titles()).toEqual(['2027-01-11 No.5 Bufete Almonte']);
      notice(s);
      s.answer('api/Event', { data: [event({ fechaInicio: '2027-01-14T00:00:00' })] });
      expect(titles()).toEqual(['2027-01-14 No.5 Bufete Almonte']);
    });

    it('keeps the day of the phone', () => {
      resize(400);
      const s = open([event({ fechaTermino: '2027-01-11T00:00:00' })]);
      press(s, '[aria-label^="Lunes 11"]');
      notice(s);
      s.answer('api/Event', { data: [event({ fechaTermino: '2027-01-11T00:00:00', cliente: 'Otro' })] });
      s.detect();
      expect(s.element.querySelector('.hd-cp-agenda .hd-cp-heading')!.textContent).toContain('Lunes 11');
      expect(s.element.querySelector('.hd-cp-agenda .hd-cp-name')!.textContent).toContain('Otro');
    });

    it('keeps the technician of the filter when they are left without orders', () => {
      const s = open([event({ idUsuario: 7 }), event({ id: 2, noSecuencia: 9 })]);
      typeIn(s, 'select[name=technician]', '7');
      notice(s);
      s.answer('api/Event', { data: [event(), event({ id: 2, noSecuencia: 9 })] });
      expect(s.component.technicianFilter).toBe('7');
      expect(numbers(s)).toEqual([]);
    });

    it('is only of the orders of the company', () => {
      const s = open();
      notice(s, 'costumer', 1, 0, 0);
      notice(s, 'ticket', 2, 4, 1);
      s.http.expectNone(r => r.url.endsWith('api/Event'));
    });

    it('counts the last answer when several arrive', () => {
      const s = open();
      notice(s);
      notice(s);
      const [first, second] = s.http.match(r => r.url.endsWith('api/Event'));
      second.flush({ data: [event({ noSecuencia: 8 })] });
      first.flush({ data: [] });
      expect(numbers(s)).toEqual([8]);
    });

    it('draws the calendar again when the day has changed', () => {
      const s = open();
      const drawn = s.component.calendar;
      vi.setSystemTime(new Date(2027, 0, 13, 0, 5));
      notice(s);
      s.answer('api/Event', { data: [event()] });
      expect(s.component.calendar).not.toBe(drawn);
    });

    it('leaves what was there, and says so, when it cannot be read', () => {
      const s = open();
      notice(s);
      s.answer('api/Event', { errors: [{ detail: 'Caído' }] }, { status: 400 });
      expect(s.notify).toHaveBeenCalledWith('Aviso', 'Caído', 'warning');
      expect(numbers(s)).toEqual([5]);
    });

    it('puts the detail up to date, or closes it when the order is gone', () => {
      const s = open([event()], USERS.technician);
      s.component.openDetail(s.component.events[0]);
      notice(s);
      s.answer('api/Event', { data: [event({ estado: 'Completado', aprobadoPor: 9 })] });
      expect(shownDialog()!.buttons).toEqual(['Imprimir']);
      notice(s);
      s.answer('api/Event', { data: [] });
      expect(shownDialog()).toBeNull();
    });

    it('is not heard any more when the screen goes away', () => {
      const s = open();
      notice(s);
      const [late] = s.http.match(r => r.url.endsWith('api/Event'));
      s.fixture.destroy();
      expect(s.hub.stop).toHaveBeenCalled();
      expect(() => late.flush({ data: [] })).not.toThrow();
    });
  });
});
