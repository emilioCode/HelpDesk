import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarPhoneComponent } from './calendar-phone.component';
import { openScreen, press, shownDialog, typeIn, USERS } from '../../../../../testing/screen-testing';

const order = (over: any = {}, ticket: any = {}): any => ({
  title: 'Servicio Taller No.5 | Estado: Abierto', start: '2027-01-12T09:30:00', end: '2027-01-12T11:00:00',
  user: { nombre: 'Carlos Ramírez', acceso: 'TECNICO' }, customer: { id: 1, nombre: 'Clínica Norte' },
  ticket: { estado: 'Abierto', tipoSolicitud: 'Servicio Taller', aprobadoPor: null, noSecuencia: 5, idEmpresa: 1, ...ticket }, ...over
});

// Monday 11 to Sunday 17 of January 2027; today is Tuesday 12.
const MONDAY = new Date(2027, 0, 11);

function open(events: any[] = [order()], inputs: Record<string, unknown> = {}) {
  const s = openScreen(CalendarPhoneComponent, USERS.admin);
  const set = (values: Record<string, unknown>) => { Object.entries(values).forEach(([k, v]) => s.fixture.componentRef.setInput(k, v)); s.detect(); };
  set({ events, weekStart: MONDAY, ...inputs });
  const selected = vi.fn(), week = vi.fn(), filters = vi.fn();
  s.component.eventSelected.subscribe(selected);
  s.component.weekChange.subscribe(week);
  s.component.filtersChange.subscribe(filters);
  const all = (selector: string) => Array.from(s.element.querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map(e => e.textContent!.replace(/\s+/g, ' ').trim());
  return { s, set, selected, week, filters, all, texts, days: () => all('.hd-cp-day'), agenda: () => texts('.hd-cp-agenda .hd-cp-name') };
}

describe('CalendarPhoneComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 12, 10));
  });
  afterEach(() => vi.useRealTimers());

  describe('the week strip', () => {
    it('has the seven days of the week and the month of most of them', () => {
      const { days, texts, set } = open();
      expect(days().map(d => d.querySelector('.hd-cp-number')!.textContent)).toEqual(['11', '12', '13', '14', '15', '16', '17']);
      expect(texts('.hd-cp-title')).toEqual(['Enero 2027']);
      set({ weekStart: new Date(2026, 11, 28) });
      expect(texts('.hd-cp-title')).toEqual(['Diciembre 2026']);
    });

    it('marks every day an order covers, and only the end day of one without start', () => {
      const { days } = open([
        order({ start: '2027-01-11T08:00:00', end: '2027-01-11T18:00:00' }),
        order({ start: null, end: '2027-01-14T08:00:00' }),
        order({ start: null, end: null }),
        order({ start: '2027-01-15T17:00:00', end: '2027-01-17T08:00:00' })
      ]);
      expect(days().map(d => !!d.querySelector('.hd-cp-has'))).toEqual([true, false, false, true, true, true, true]);
      expect(days()[0].getAttribute('aria-label')).toBe('Lunes 11 de enero, 1 orden');
      expect(days()[1].getAttribute('aria-label')).toBe('Martes 12 de enero, hoy, sin órdenes');
    });

    it('starts on today and changes the agenda with the chosen day', () => {
      const { s, days, agenda, texts } = open([order(), order({ start: '2027-01-14T08:00:00' }, { noSecuencia: 6 })]);
      expect(days()[1].getAttribute('aria-pressed')).toBe('true');
      expect(days()[1].getAttribute('aria-current')).toBe('date');
      expect(agenda()).toEqual(['No.5 · Clínica Norte']);

      days()[3].click();
      s.detect();
      expect(agenda()).toEqual(['No.6 · Clínica Norte']);
      expect(texts('.hd-cp-agenda .hd-cp-heading')).toEqual(['Jueves 14']);
      expect(days()[3].getAttribute('aria-pressed')).toBe('true');
    });

    it('moves the chosen day with the arrows, without leaving the week', () => {
      const { s, days } = open();
      const key = (at: number, k: string) => { days()[at].dispatchEvent(new KeyboardEvent('keydown', { key: k })); s.detect(); };
      const chosen = () => days().findIndex(d => d.getAttribute('aria-pressed') === 'true');
      key(1, 'ArrowRight');
      expect(chosen()).toBe(2);
      key(2, 'Home');
      expect(chosen()).toBe(0);
      key(0, 'ArrowLeft');
      expect(chosen()).toBe(0);
      key(0, 'End');
      expect(chosen()).toBe(6);
    });

    it('keeps the chosen day when the orders change', () => {
      const { s, set, days, agenda } = open();
      days()[3].click();
      s.detect();
      set({ events: [order({ start: '2027-01-14T08:00:00' })] });
      expect(agenda()).toEqual(['No.5 · Clínica Norte']);
    });
  });

  describe('orders of several days', () => {
    const subOn = (screen: ReturnType<typeof open>, day: number) => {
      screen.days()[day].click();
      screen.s.detect();
      return screen.texts('.hd-cp-agenda .hd-cp-sub');
    };

    it('are on each of their days, saying which one it is', () => {
      const screen = open([order({ start: '2027-01-13T17:00:00', end: '2027-01-15T08:00:00' })]);
      const text = 'Abierta · Taller · Carlos Ramírez · Día ';
      expect(subOn(screen, 1)).toEqual([]);
      expect(subOn(screen, 2)).toEqual([text + '1 de 3']);
      expect(subOn(screen, 4)).toEqual([text + '3 de 3']);
      expect(subOn(screen, 5)).toEqual([]);
    });

    it('count up to today while unfinished', () => {
      const screen = open([order({ start: '2027-01-11T08:00:00', end: null })]);
      expect(screen.days().map(d => !!d.querySelector('.hd-cp-has'))).toEqual([true, true, false, false, false, false, false]);
      expect(subOn(screen, 1)).toEqual(['Abierta · Taller · Carlos Ramírez · Día 2 de 2 (sin terminar)']);
      expect(subOn(screen, 2)).toEqual([]);
    });
  });

  describe('week change', () => {
    it('asks the parent for the week before or after', () => {
      const { s, week } = open();
      press(s, '[aria-label="Semana siguiente"]');
      expect(week).toHaveBeenLastCalledWith(new Date(2027, 0, 18));
      press(s, '[aria-label="Semana anterior"]');
      expect(week).toHaveBeenLastCalledWith(new Date(2027, 0, 4));
    });

    it('starts another week on its Monday, and "Hoy" returns to today', () => {
      const { s, set, week, days, texts } = open();
      set({ weekStart: new Date(2027, 0, 18) });
      expect(texts('.hd-cp-agenda .hd-cp-heading')).toEqual(['Lunes 18']);

      press(s, 'Hoy');
      expect(week).toHaveBeenLastCalledWith(MONDAY);
      set({ weekStart: new Date(MONDAY) });
      expect(days()[1].getAttribute('aria-pressed')).toBe('true');
    });
  });

  describe('the cards', () => {
    it('say status, type and technician, and are ordered by time', () => {
      const { texts, all } = open([
        order({ start: '2027-01-12T15:00:00' }, { noSecuencia: 2, estado: 'Completado', aprobadoPor: 'Ana', tipoSolicitud: 'Servicio a Domicilio' }),
        order({ start: '2027-01-12T08:00:00', end: null }, { noSecuencia: 1, estado: 'en Proceso' }),
        order({ start: '2027-01-12T18:00:00' }, { noSecuencia: 3, estado: 'Completado' })
      ]);
      expect(texts('.hd-cp-agenda .hd-cp-sub')).toEqual([
        'En proceso · Taller · Carlos Ramírez · sin terminar',
        'Aprobada · Domicilio · Carlos Ramírez',
        'Completada · Taller · Carlos Ramírez'
      ]);
      expect(all('.hd-cp-card').map(c => c.dataset['status'])).toEqual(['progress', 'approved', 'done']);
    });

    it('do without the customer and the technician', () => {
      const { texts } = open([order({ customer: null, user: null }), order({ customer: undefined, user: undefined })]);
      expect(texts('.hd-cp-agenda .hd-cp-name')[0]).toBe('Servicio Taller No.5 | Estado: Abierto');
      expect(texts('.hd-cp-agenda .hd-cp-sub')).toEqual(['Abierta · Taller · Sin asignar', 'Abierta · Taller · Sin asignar']);
    });

    it('list apart the orders with neither start nor end', () => {
      const { texts, agenda } = open([order({ start: null, end: null }, { noSecuencia: 9 })]);
      expect(agenda()).toEqual([]);
      expect(texts('.hd-cp-undated .hd-cp-heading')).toEqual(['Sin fecha (1)']);
      expect(texts('.hd-cp-undated .hd-cp-name')).toEqual(['No.9 · Clínica Norte']);
    });

    it('say when there is nothing, and whether filters are the reason', () => {
      const { set, texts } = open([]);
      expect(texts('.hd-cp-none')).toEqual(['No hay órdenes este día.', 'Ninguna.']);
      set({ filters: { technician: 'all', status: 'done', type: 'all' } });
      expect(texts('.hd-cp-none')).toEqual(['No hay órdenes este día con los filtros elegidos.', 'Ninguna con estos filtros.']);
    });

    it('send the order that was pressed to the parent, dated or not', () => {
      const dated = order(), undated = order({ start: null, end: null });
      const { s, selected } = open([dated, undated]);
      press(s, '.hd-cp-agenda .hd-cp-card');
      expect(selected).toHaveBeenLastCalledWith(dated);
      press(s, '.hd-cp-undated .hd-cp-card');
      expect(selected).toHaveBeenLastCalledWith(undated);
    });
  });

  describe('filters', () => {
    const technicians = [{ id: '4', name: 'Carlos Ramírez' }];

    it('counts the active ones on the button', () => {
      const { set, texts } = open();
      expect(texts('.hd-cp-filters')).toEqual(['Filtros']);
      set({ filters: { technician: 'none', status: 'open', type: 'onsite' } });
      expect(texts('.hd-cp-filters')).toEqual(['Filtros (3)']);
    });

    it('open a sheet that sends each change and closes with "Ver resultados"', () => {
      const { s, filters, texts } = open([], { technicians });
      expect(shownDialog()).toBeNull();
      press(s, '.hd-cp-filters');
      expect(shownDialog()!.title).toBe('Filtros');
      expect(texts('select[name="technician"] option')).toEqual(['Todos', 'Carlos Ramírez', 'Sin asignar']);
      expect(texts('select[name="status"] option')).toEqual(['Todos', 'Abierta', 'En proceso', 'Completada', 'Aprobada']);
      expect(texts('select[name="type"] option')).toEqual(['Taller y domicilio', 'Taller', 'Domicilio']);

      typeIn(s, 'select[name="technician"]', 'none');
      expect(filters).toHaveBeenLastCalledWith({ technician: 'none', status: 'all', type: 'all' });
      typeIn(s, 'select[name="status"]', 'approved');
      expect(filters).toHaveBeenLastCalledWith({ technician: 'all', status: 'approved', type: 'all' });
      typeIn(s, 'select[name="type"]', 'workshop');
      expect(filters).toHaveBeenLastCalledWith({ technician: 'all', status: 'all', type: 'workshop' });

      press(s, 'Ver resultados');
      expect(shownDialog()).toBeNull();
    });

    it('show what is chosen and clear it all', () => {
      const { s, filters } = open([], { technicians, filters: { technician: '4', status: 'done', type: 'onsite' } });
      press(s, '.hd-cp-filters');
      const value = (name: string) => s.element.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!.value;
      expect([value('technician'), value('status'), value('type')]).toEqual(['4', 'done', 'onsite']);
      press(s, 'Quitar filtros');
      expect(filters).toHaveBeenLastCalledWith({ technician: 'all', status: 'all', type: 'all' });
    });

    it('give a technician "Mis órdenes" and no technician filter', () => {
      const { s, texts } = open([order()], { showTechnicianFilter: false, filters: { technician: 'none', status: 'open', type: 'all' } });
      expect(texts('.hd-cp-mine')).toEqual(['Mis órdenes']);
      expect(texts('.hd-cp-filters')).toEqual(['Filtros (1)']);
      press(s, '.hd-cp-filters');
      expect(s.element.querySelector('select[name="technician"]')).toBeNull();
      expect(s.element.querySelector('select[name="status"]')).not.toBeNull();
    });
  });
});
