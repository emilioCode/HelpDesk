import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Calendar } from '@fullcalendar/core';
import { CalendarComponent } from './calendar.component';
import { openScreen, press, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { openDialogs } from '../../../../ui/native-dialog';

// Today is Tuesday 12 January 2027.
const ticket = (over: any = {}) => ({ estado: 'en Proceso', tipoSolicitud: 'Servicio Taller', aprobadoPor: null, noSecuencia: 5, idEmpresa: 1, idUsuario: 4, descripcion: 'Laptop dañada', ...over });
const event = (over: any = {}, ticketOver: any = {}) => ({
  title: 'Servicio Taller No.5 | Estado: en Proceso', start: '2027-01-11T09:30:00', end: '2027-01-12T10:00:00',
  user: { nombre: 'Carlos Ramírez', acceso: 'TECNICO' }, ticket: ticket(ticketOver), ...over
});
const unassigned = (over: any = {}, ticketOver: any = {}) => event({ user: null, ...over }, { idUsuario: null, ...ticketOver });
const other = (over: any = {}, ticketOver: any = {}) => event({ user: { nombre: 'María Santos', acceso: 'TECNICO' }, ...over }, { idUsuario: 7, ...ticketOver });

const width = window.innerWidth;
const resize = (value: number) => { Object.defineProperty(window, 'innerWidth', { configurable: true, value }); };

// The calendar of the library needs a real layout, which the test environment has not; what is checked is what the screen gives it.
function open(events: any[] = [event()], user: any = USERS.admin, draw = false) {
  const render = draw ? null : vi.spyOn(Calendar.prototype, 'render').mockImplementation(() => { });
  const s = openScreen(CalendarComponent, user);
  document.body.appendChild(s.element);
  s.detect();
  s.answer('Event', { data: events });
  s.detect();
  return { s, render: render!, c: s.component };
}
const inputs = (c: CalendarComponent) => c.calendarEvents() as any[];
const text = (e: Element | null) => e!.textContent!.replace(/\s+/g, ' ').trim();
const choose = (s: any, name: string, value: string) => typeIn(s, `select[name=${name}]`, value);
const option = (c: CalendarComponent, name: any) => (c.calendar as any).getOption(name);
const click = (c: CalendarComponent, source: any) => option(c, 'eventClick')({ jsEvent: { preventDefault() { } }, event: { extendedProps: { source } } });
const detail = () => text(openDialogs().at(-1)!.querySelector('.hd-dialog-body'));

describe('CalendarComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 12, 15, 0));
    localStorage.clear();
  });
  afterEach(() => {
    document.querySelectorAll('[id^=root]').forEach(e => e.remove());
    vi.useRealTimers();
    vi.restoreAllMocks();
    resize(width);
    localStorage.clear();
  });

  it('asks for the events of the person and draws the month', () => {
    const { s, c, render } = open();
    expect(c.events.length).toBe(1);
    expect(render).toHaveBeenCalled();
    expect(option(c, 'initialView')).toBe('dayGridMonth');
    expect(text(s.element.querySelector('.hd-cal-title'))).toBe('Enero 2027');
    expect(s.service.isLoading).toBe(false);
  });

  it('does not change what it received', () => {
    const { c } = open([event({ start: null, end: null }), event({ end: null })]);
    c.setView('week');
    expect(c.allEvents).toEqual([event({ start: null, end: null }), event({ end: null })]);
  });

  describe('the views', () => {
    it('switch between month, week and agenda', () => {
      const { s, c } = open();
      press(s, 'Semana');
      expect(option(c, 'initialView')).toBe('dayGridWeek');
      expect(text(s.element.querySelector('.hd-cal-title'))).toBe('11 – 17 de enero 2027');
      press(s, 'Agenda');
      expect(option(c, 'initialView')).toBe('listMonth');
      press(s, 'Mes');
      expect(option(c, 'initialView')).toBe('dayGridMonth');
    });

    it('move by month and come back with "Hoy"', () => {
      const { s, c } = open();
      press(s, '›');
      expect(c.title).toBe('Febrero 2027');
      expect(c.weekStart).toEqual(new Date(2027, 1, 1));
      press(s, '‹');
      press(s, '‹');
      expect(c.title).toBe('Diciembre 2026');
      press(s, 'Hoy');
      expect(c.title).toBe('Enero 2027');
      expect(c.weekStart).toEqual(new Date(2027, 0, 11));
    });

    it('move by week, also across months', () => {
      const { s, c } = open();
      press(s, 'Semana');
      press(s, '‹');
      press(s, '‹');
      expect(c.title).toBe('28 de diciembre – 3 de enero 2027');
      press(s, '›');
      expect(c.weekStart).toEqual(new Date(2027, 0, 4));
    });

    it('show the week of any day asked for', () => {
      const { c } = open();
      c.setWeek(new Date(2027, 1, 7, 18, 0));
      expect(c.weekStart).toEqual(new Date(2027, 1, 1));
      expect(c.title).toBe('Febrero 2027');
    });

    it('go to the week of a day with more orders than fit', async () => {
      const { c } = open();
      option(c, 'moreLinkClick')({ date: new Date(2027, 0, 21) });
      await new Promise(resolve => setTimeout(resolve));
      expect(c.view).toBe('week');
      expect(c.weekStart).toEqual(new Date(2027, 0, 18));
    });

    it('are the week strip on a phone, and return when the window grows', () => {
      resize(400);
      const { s, c } = open();
      expect(c.view).toBe('phone');
      expect(s.element.querySelector('app-calendar-phone')).not.toBeNull();
      expect(s.element.querySelector('#calendar')).toBeNull();
      expect(s.element.querySelector('.hd-cal-bar')).toBeNull();
      expect(s.element.querySelector('.hd-cal-undated')).toBeNull();
      resize(1200);
      window.dispatchEvent(new globalThis.Event('resize'));
      expect(option(c, 'initialView')).toBe('dayGridMonth');
      expect(s.element.querySelector('app-calendar-phone')).toBeNull();
      c.setView('week');
      resize(400);
      window.dispatchEvent(new globalThis.Event('resize'));
      expect(c.view).toBe('phone');
      expect(s.element.querySelector('app-calendar-phone')).not.toBeNull();
      resize(1200);
      window.dispatchEvent(new globalThis.Event('resize'));
      expect(c.view).toBe('week');
    });
  });

  describe('the view by technician', () => {
    const offered = (s: any) => Array.from(s.element.querySelectorAll('.hd-cal-views button') as NodeListOf<Element>, text);
    const rows = (s: any) => Array.from(s.element.querySelectorAll('.hd-tech-who') as NodeListOf<Element>, text);
    const LIST = [{ id: 4, nombre: 'Carlos Ramírez' }, { id: 7, nombre: 'María Santos' }];

    it.each([['a moderator', USERS.moderator], ['an admin', USERS.admin], ['root', USERS.root]])('is offered to %s', (_, user) => {
      const { s } = open([event()], user);
      expect(offered(s)).toEqual(['Mes', 'Semana', 'Agenda', 'Por técnico']);
    });

    it.each([['a technician', USERS.technician], ['an unknown role', { ...USERS.admin, acceso: 'OTRO' }]])('is not for %s, who asks for no technicians', (_, user) => {
      const { s, c } = open([event()], user);
      expect(offered(s)).toEqual(['Mes', 'Semana', 'Agenda']);
      c.setView('technicians');
      s.detect();
      expect(c.view).toBe('month');
      expect(s.element.querySelector('app-calendar-technicians')).toBeNull();
      s.http.expectNone('http://app/api/Event/Technicians');
    });

    it('asks for the technicians when it is opened, once, and gives each one a row', () => {
      const { s, c } = open();
      s.http.expectNone('http://app/api/Event/Technicians');
      press(s, 'Por técnico');
      s.answer('Event/Technicians', { data: LIST });
      s.detect();
      expect(s.element.querySelector('#calendar')).toBeNull();
      expect(s.element.querySelector('.hd-cal-undated')).toBeNull();
      expect(rows(s)).toEqual(['Carlos Ramírez', 'María Santos', 'Sin asignar']);
      press(s, 'Mes');
      press(s, 'Por técnico');
      s.http.expectNone('http://app/api/Event/Technicians');
      expect(c.activeTechnicians).toEqual(LIST);
    });

    it('moves with the toolbar of the screen and opens the detail', () => {
      const { s, c } = open();
      press(s, 'Por técnico');
      s.answer('Event/Technicians', { data: LIST });
      s.detect();
      expect(text(s.element.querySelector('.hd-cal-title'))).toBe('11 – 17 de enero 2027');
      press(s, '›');
      expect(c.weekStart).toEqual(new Date(2027, 0, 18));
      expect(s.element.querySelector('thead')!.textContent).toContain('Lun 18');
      press(s, 'Hoy');
      press(s, /No\.5/, '.hd-tech-scroll');
      expect(detail()).toContain('Laptop dañada');
    });

    it('follows the filters of the screen', () => {
      const { s } = open([event(), other()]);
      press(s, 'Por técnico');
      s.answer('Event/Technicians', { data: LIST });
      s.detect();
      choose(s, 'technician', '7');
      expect(rows(s)).toEqual(['María Santos']);
      choose(s, 'technician', 'all');
      choose(s, 'status', 'done');
      expect(rows(s).length).toBe(3);
      expect(text(s.element.querySelector('.hd-tech-count'))).toBe('0 órdenes esta semana con estos filtros');
    });

    it('still shows the orders when the technicians cannot be loaded, and asks again the next time', () => {
      const { s } = open();
      press(s, 'Por técnico');
      press(s, 'Por técnico');
      s.answer('Event/Technicians', {}, { status: 500 });
      s.detect();
      expect(s.element.querySelector('[role="alert"]')).not.toBeNull();
      expect(rows(s)).toEqual(['Carlos Ramírez', 'Sin asignar']);
      press(s, 'Semana');
      press(s, 'Por técnico');
      s.answer('Event/Technicians', { data: LIST });
      s.detect();
      expect(s.element.querySelector('[role="alert"]')).toBeNull();
      expect(rows(s).length).toBe(3);
    });

    it('gives way to the phone view on a phone, and returns', () => {
      const { s, c } = open();
      press(s, 'Por técnico');
      s.answer('Event/Technicians', { data: LIST });
      resize(400);
      window.dispatchEvent(new globalThis.Event('resize'));
      expect(c.view).toBe('phone');
      expect(s.element.querySelector('app-calendar-technicians')).toBeNull();
      resize(1200);
      window.dispatchEvent(new globalThis.Event('resize'));
      expect(c.view).toBe('technicians');
    });
  });

  describe('on a phone', () => {
    beforeEach(() => resize(400));
    const names = (s: any, part: string) => Array.from(s.element.querySelectorAll(part + ' .hd-cp-name') as NodeListOf<Element>, text);
    const window_ = () => openDialogs().at(-1)!;

    it('opens the detail of an order full screen, dated or not', () => {
      const { s } = open([event(), event({ start: null, end: null, title: 'Sin día' })]);
      press(s, '.hd-cp-agenda .hd-cp-card');
      expect(shownDialog()!.title).toBe('Servicio Taller No.5 | Estado: en Proceso');
      expect(window_().classList).toContain('hd-win-panel');
      press(s, '.hd-win-back');
      expect(shownDialog()).toBeNull();
      press(s, '.hd-cp-undated .hd-cp-card');
      expect(shownDialog()!.title).toBe('Sin día');
    });

    it('keeps the detail a small window on a wide screen', () => {
      resize(1200);
      const { c } = open();
      click(c, c.events[0]);
      expect(window_().classList).not.toContain('hd-win-panel');
    });

    it('moves between weeks', () => {
      const { s, c } = open([event({ start: '2027-01-19T08:00:00', end: '2027-01-19T09:00:00' })]);
      expect(names(s, '.hd-cp-agenda')).toEqual([]);
      press(s, '[aria-label="Semana siguiente"]');
      expect(c.weekStart).toEqual(new Date(2027, 0, 18));
      press(s, '[aria-label^="Martes 19"]');
      expect(names(s, '.hd-cp-agenda').length).toBe(1);
      press(s, 'Hoy');
      expect(c.weekStart).toEqual(new Date(2027, 0, 11));
      expect(text(s.element.querySelector('.hd-cp-agenda .hd-cp-heading'))).toBe('Martes 12 · hoy');
    });

    it('filters from the sheet, with what is remembered', () => {
      const { s, c } = open([event(), other()]);
      press(s, '.hd-cp-filters');
      choose(s, 'technician', '7');
      expect(c.events.length).toBe(1);
      expect(names(s, '.hd-cp-agenda').length).toBe(1);
      expect(text(s.element.querySelector('.hd-cp-filters'))).toBe('Filtros (1)');
      expect(JSON.parse(localStorage.getItem('hd-calendar-filters:2')!)).toEqual({ technician: '7', status: 'all', type: 'all' });
      press(s, 'Quitar filtros');
      expect(c.events.length).toBe(2);
      expect(text(s.element.querySelector('.hd-cp-filters'))).toBe('Filtros');
    });

    it('does not forget a remembered technician without orders when another filter changes', () => {
      localStorage.setItem('hd-calendar-filters:2', '{"technician":"99"}');
      const { s, c } = open([event()]);
      expect(text(s.element.querySelector('.hd-cp-filters'))).toBe('Filtros');
      press(s, '.hd-cp-filters');
      choose(s, 'status', 'progress');
      expect(c.filters.technician).toBe('99');
      expect(c.events.length).toBe(1);
    });

    it('gives a technician their own orders, without the technician filter', () => {
      const { s } = open([event()], USERS.technician);
      expect(text(s.element.querySelector('.hd-cp-mine'))).toBe('Mis órdenes');
      expect(s.element.querySelector('select[name=technician]')).toBeNull();
    });
  });

  describe('the status of an order', () => {
    const classOf = (over: any) => { const { c } = open([event({}, over)]); return inputs(c)[0].classNames[0]; };
    it('is open', () => expect(classOf({ estado: 'Abierto' })).toBe('hd-ev-open'));
    it('is in progress', () => expect(classOf({ estado: 'en Proceso' })).toBe('hd-ev-progress'));
    it('is approved when completed with someone who approved it', () => expect(classOf({ estado: 'Completado', aprobadoPor: 'Ana' })).toBe('hd-ev-approved'));
    it('is completed while nobody approved it', () => expect(classOf({ estado: 'Completado', aprobadoPor: null })).toBe('hd-ev-done'));

    it('has a legend', () => {
      const { s } = open();
      expect(Array.from(s.element.querySelectorAll('.hd-cal-legend li'), text)).toEqual(['Abierta', 'En proceso', 'Completada', 'Aprobada']);
    });
  });

  describe('the address of the printable order', () => {
    const pathOf = (over: any) => { const { c } = open(); return c.pathOf(event({}, over) as any); };
    it('is the order of service for an order on site', () => expect(pathOf({ tipoSolicitud: 'Servicio a Domicilio' })).toBe('http://app/OrderReport?value=5-1'));
    it('is the workshop order while it is not approved', () => expect(pathOf({ aprobadoPor: null })).toBe('http://app/OrderReport1?value=5-1'));
    it('is the closed workshop order once approved', () => expect(pathOf({ aprobadoPor: 'Ana' })).toBe('http://app/OrderReportF?value=5-1'));
  });

  describe('orders without dates', () => {
    it('are in their own tray, not on today', () => {
      const { s, c } = open([unassigned({ start: null, end: null, title: 'Sin día' }), event()]);
      expect(text(s.element.querySelector('.hd-cal-undated h3'))).toBe('Sin fecha (1)');
      expect(text(s.element.querySelector('.hd-cal-undated button'))).toBe('Sin díaEn proceso · Sin asignar');
      expect(inputs(c).length).toBe(1);
      expect(inputs(c)[0].title).not.toContain('HOLD');
    });

    it('open their detail from the tray', () => {
      const { s } = open([event({ start: null, end: null })]);
      press(s, 'En proceso · Carlos', '.hd-cal-undated');
      expect(shownDialog()!.title).toBe('Servicio Taller No.5 | Estado: en Proceso');
    });

    it('say there are none', () => {
      const { s } = open();
      expect(text(s.element.querySelector('.hd-cal-undated'))).toBe('Sin fecha (0)Ninguna.');
    });
  });

  describe('unfinished orders', () => {
    const unfinished = () => event({ start: '2027-01-06T08:00:00', end: null });

    it('are only on their start day in the month', () => {
      const { c } = open([unfinished()]);
      expect(inputs(c)[0].start).toBe('2027-01-06T08:00:00');
      expect(inputs(c)[0].end).toBeUndefined();
    });

    it('span their days up to today in the week', () => {
      const { c } = open([unfinished()]);
      c.setView('week');
      expect(inputs(c).map(e => [e.start.getDate(), e.extendedProps.sub])).toEqual([
        [11, 'Día 6 de 7 (sin terminar) · Carlos Ramírez'],
        [12, 'Día 7 de 7 (sin terminar) · Carlos Ramírez']
      ]);
    });

    it('stay on their start day when it is still to come', () => {
      const { c } = open([event({ start: '2027-01-14T08:00:00', end: null })]);
      c.setView('week');
      expect(inputs(c).map(e => [e.start.getDate(), e.extendedProps.sub])).toEqual([[14, 'Carlos Ramírez']]);
    });

    it('all count up to the same reading of the clock', () => {
      const { c } = open([unfinished(), unfinished()]);
      vi.setSystemTime(new Date(2027, 0, 13, 0, 1));
      c.setView('week');
      expect(inputs(c).length).toBe(4);
    });

    it('are told apart in the agenda', () => {
      const { c } = open([unfinished()]);
      c.setView('agenda');
      expect(inputs(c)[0].extendedProps.sub).toBe('En proceso · Taller · Carlos Ramírez · sin terminar');
    });
  });

  it('labels each day of a finished order of several days in the week', () => {
    const { c } = open();
    c.setView('week');
    expect(inputs(c).map(e => e.extendedProps.sub)).toEqual(['Día 1 de 2 · Carlos Ramírez', 'Día 2 de 2 · Carlos Ramírez']);
  });

  it('puts an order that only has an end on that day', () => {
    const { c } = open([event({ start: null })]);
    expect(inputs(c)[0].start).toBe('2027-01-12T10:00:00');
  });

  describe('the customer', () => {
    const customer = { id: 3, nombre: 'Clínica Norte' };

    it('names the order and is in its detail', () => {
      const { c } = open([event({ customer })]);
      expect(inputs(c)[0].title).toBe('No.5 Clínica Norte');
      click(c, c.events[0]);
      expect(detail()).toContain('Cliente: Clínica Norte');
    });

    it('is not needed', () => {
      const { c } = open([event({ customer: null })]);
      expect(inputs(c)[0].title).toBe('Servicio Taller No.5 | Estado: en Proceso');
      click(c, c.events[0]);
      expect(detail()).not.toContain('Cliente');
    });
  });

  describe('the detail', () => {
    it('says who has the order and what it is about', () => {
      const { c } = open();
      click(c, c.events[0]);
      expect(detail()).toContain('TECNICO: Carlos Ramírez');
      expect(detail()).toContain('Descripción: Laptop dañada');
      expect(openDialogs().at(-1)!.querySelector('a')!.getAttribute('href')).toBe('http://app/OrderReport1?value=5-1');
    });

    it('opens for an order without a technician', () => {
      const { c } = open([unassigned()]);
      click(c, c.events[0]);
      expect(shownDialog()!.title).toBe('Servicio Taller No.5 | Estado: en Proceso');
      expect(detail()).toContain('Técnico: Sin asignar');
    });
  });

  describe('the filters', () => {
    const all = () => [
      event(),
      other({}, { estado: 'Abierto', tipoSolicitud: 'Servicio a Domicilio' }),
      unassigned({ start: null, end: null }, { estado: 'Completado' })
    ];
    const stored = () => JSON.parse(localStorage.getItem('hd-calendar-filters:2')!);

    it('are by technician, including the orders of nobody', () => {
      const { s, c } = open(all());
      expect(Array.from(s.element.querySelectorAll('select[name=technician] option'), text)).toEqual(['Todos', 'Carlos Ramírez', 'María Santos', 'Sin asignar']);
      choose(s, 'technician', '7');
      expect(c.events.map(e => (e.user as any).nombre)).toEqual(['María Santos']);
      choose(s, 'technician', 'none');
      expect(c.events.length).toBe(1);
      expect(c.undated.length).toBe(1);
    });

    it('are by status and by type, together', () => {
      const { s, c } = open(all());
      choose(s, 'status', 'open');
      expect(c.events.length).toBe(1);
      choose(s, 'type', 'workshop');
      expect(c.events.length).toBe(0);
      expect(text(s.element.querySelector('.hd-cal-undated'))).toContain('Ninguna con estos filtros.');
      expect(c.allEvents.length).toBe(3);
      press(s, 'Quitar filtros');
      expect(c.events.length).toBe(3);
      expect(s.element.querySelector<HTMLSelectElement>('select[name=status]')!.value).toBe('all');
    });

    it('are remembered', () => {
      const first = open(all());
      choose(first.s, 'type', 'onsite');
      choose(first.s, 'technician', '7');
      expect(stored()).toEqual({ technician: '7', status: 'all', type: 'onsite' });
      vi.restoreAllMocks();
      const { s, c } = open(all());
      expect(c.events.length).toBe(1);
      expect(s.element.querySelector<HTMLSelectElement>('select[name=type]')!.value).toBe('onsite');
      expect(s.element.querySelector<HTMLSelectElement>('select[name=technician]')!.value).toBe('7');
    });

    it.each([
      ['broken text', '{oops'],
      ['another shape', '[1]'],
      ['nothing', 'null'],
      ['unknown values', '{"technician":5,"status":"lost","type":"x"}']
    ])('ignore a remembered value that is %s', (_, saved) => {
      localStorage.setItem('hd-calendar-filters:2', saved);
      const { c } = open(all());
      expect(c.events.length).toBe(3);
      expect(c.hasFilters).toBe(false);
    });

    it('work when the browser does not let them be remembered', () => {
      const { getItem, setItem } = Storage.prototype;
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) { if (key.startsWith('hd-calendar')) throw new Error('blocked'); return getItem.call(this, key); });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) { if (key.startsWith('hd-calendar')) throw new Error('blocked'); setItem.call(this, key, value); });
      const { c } = open(all());
      c.setFilter('status', 'open');
      expect(c.events.length).toBe(1);
    });

    it('do not empty the calendar for a remembered technician who has no orders', () => {
      localStorage.setItem('hd-calendar-filters:2', '{"technician":"99"}');
      const { c } = open(all());
      expect(c.events.length).toBe(3);
    });

    it('fix a technician to their own orders', () => {
      localStorage.setItem('hd-calendar-filters:4', '{"technician":"none"}');
      const { s, c } = open([event()], USERS.technician);
      expect(s.element.querySelector('select[name=technician]')).toBeNull();
      expect(text(s.element.querySelector('.hd-cal-mine'))).toBe('Mis órdenes');
      expect(c.events.length).toBe(1);
      expect(c.hasFilters).toBe(false);
    });
  });

  it('draws each order with the dot of its status', async () => {
    const { s, c } = open([event({ customer: { id: 1, nombre: 'Clínica Norte' } })], USERS.admin, true);
    const drawn = () => s.element.querySelector('#calendar .fc-event')!;
    expect(drawn().classList).toContain('hd-ev-progress');
    expect(drawn().querySelector('.hd-dot')).not.toBeNull();
    expect(text(drawn())).toBe('No.5 Clínica Norte');
    c.setView('week');
    expect(text(drawn())).toBe('No.5 Clínica NorteDía 1 de 2 · Carlos Ramírez');
    c.setView('agenda');
    expect(text(s.element.querySelector('#calendar .fc-list-event'))).toContain('En proceso · Taller · Carlos Ramírez');
  });

  it('shows the error when the events cannot be loaded', () => {
    vi.spyOn(Calendar.prototype, 'render').mockImplementation(() => { });
    const s = openScreen(CalendarComponent, USERS.admin);
    s.detect();
    s.answer('Event', { errors: [{ detail: 'Caído' }] }, { status: 400 });
    expect(s.notify).toHaveBeenCalledWith('Aviso', 'Caído', 'warning');
    expect(s.service.isLoading).toBe(false);
  });

  it('keeps the calendar until the screen goes away', () => {
    const destroy = vi.spyOn(Calendar.prototype, 'destroy').mockImplementation(() => { });
    const { s } = open();
    s.fixture.destroy();
    expect(destroy).toHaveBeenCalled();
  });

  it('draws the calendar again, and does not leave the old one, when the events arrive twice', () => {
    const destroy = vi.spyOn(Calendar.prototype, 'destroy').mockImplementation(() => { });
    const { s, c } = open();
    c.getEvents(2);
    s.answer('Event', { data: [event()] });
    expect(destroy).toHaveBeenCalled();
  });
});
