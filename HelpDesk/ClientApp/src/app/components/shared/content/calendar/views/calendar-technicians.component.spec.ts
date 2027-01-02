import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openScreen, press } from '../../../../../testing/screen-testing';
import { CalendarEvent } from '../calendar-view.model';
import { CalendarTechniciansComponent } from './calendar-technicians.component';

// Monday 11 to Sunday 17 of January 2027.
const MONDAY = new Date(2027, 0, 11);
const CARLOS = { id: 4, nombre: 'Carlos Ramírez', acceso: 'TECNICO' };
const MARIA = { id: 5, nombre: 'María Santos', acceso: 'TECNICO' };

let sequence = 0;
const order = (start: any, end: any, user: any = CARLOS, ticket: any = {}): CalendarEvent => {
  sequence++;
  return { title: 'Orden', start, end, user, ticket: { noSecuencia: sequence, estado: 'Abierto', aprobadoPor: null, ...ticket } } as any;
};

function open(events: CalendarEvent[], weekStart = MONDAY) {
  const s = openScreen(CalendarTechniciansComponent);
  s.fixture.componentRef.setInput('events', events);
  s.fixture.componentRef.setInput('weekStart', weekStart);
  s.detect();
  return s;
}

const text = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
const rows = (s: any) => Array.from<HTMLElement>(s.element.querySelectorAll('tbody tr'));
const names = (s: any) => rows(s).map(r => text(r.querySelector('.hd-tech-who')!));
const rowOf = (s: any, name: string) => rows(s)[names(s).indexOf(name)];
const count = (s: any, name: string) => text(rowOf(s, name).querySelector('.hd-tech-count')!);
// The number of cards from Monday to Friday.
const week = (s: any, name: string) => Array.from(rowOf(s, name).querySelectorAll('td'), td => td.querySelectorAll('button').length);
const outside = (s: any) => Array.from(s.element.querySelectorAll('.hd-tech-outside button') as NodeListOf<Element>, text);
const highlighted = (s: any) => rowOf(s, 'Sin asignar').classList.contains('hd-tech-pending');

describe('CalendarTechniciansComponent', () => {
  beforeEach(() => {
    sequence = 0;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 13, 15));
  });
  afterEach(() => vi.useRealTimers());

  it('shows Monday to Friday of the week and marks today', () => {
    const s = open([]);
    expect(Array.from(s.element.querySelectorAll('thead th'), text)).toEqual(['Técnico', 'Lun 11', 'Mar 12', 'Mié 13', 'Jue 14', 'Vie 15']);
    expect(text(s.element.querySelector('[aria-current="date"]')!)).toBe('Mié 13');
    expect(text(s.element.querySelector('h3')!)).toBe('11 – 15 de enero 2027');
  });

  it('names both months, and both years, when the week crosses them', () => {
    expect(text(open([], new Date(2027, 1, 1)).element.querySelector('h3')!)).toBe('1 – 5 de febrero 2027');
    expect(text(open([], new Date(2027, 2, 29)).element.querySelector('h3')!)).toBe('29 de marzo – 2 de abril 2027');
    expect(text(open([], new Date(2026, 11, 28)).element.querySelector('h3')!)).toBe('28 de diciembre de 2026 – 1 de enero 2027');
  });

  describe('the rows', () => {
    it('are one for each technician, by name, and the unassigned one last, also when empty', () => {
      const s = open([order('2027-01-11T08:00:00', '2027-01-11T09:00:00', MARIA), order('2027-01-12T08:00:00', '2027-01-12T09:00:00')]);
      expect(names(s)).toEqual(['Carlos Ramírez', 'María Santos', 'Sin asignar']);
    });

    it('group by the id of the user, so two people with one name are two rows', () => {
      const s = open([order('2027-01-11', '2027-01-11'), order('2027-01-12', '2027-01-12', { ...CARLOS, id: 9 }), order('2027-01-13', '2027-01-13')]);
      expect(names(s)).toEqual(['Carlos Ramírez', 'Carlos Ramírez', 'Sin asignar']);
      expect(rows(s).map(r => r.querySelectorAll('td button').length)).toEqual([2, 1, 0]);
    });

    it('group by the name when the user has no id', () => {
      const user = { nombre: 'Carlos Ramírez' };
      const s = open([order('2027-01-11', '2027-01-11', user), order('2027-01-12', '2027-01-12', { ...user })]);
      expect(names(s)).toEqual(['Carlos Ramírez', 'Sin asignar']);
      expect(week(s, 'Carlos Ramírez')).toEqual([1, 1, 0, 0, 0]);
    });

    it('keep the technician whose orders are all of another week', () => {
      const s = open([order('2027-01-04', '2027-01-04')]);
      expect(count(s, 'Carlos Ramírez')).toBe('0 órdenes esta semana');
    });
  });

  describe('the week', () => {
    it('counts each order once, also when it lasts several days', () => {
      const s = open([order('2027-01-11T08:00:00', '2027-01-13T00:00:00')]);
      expect(week(s, 'Carlos Ramírez')).toEqual([1, 1, 1, 0, 0]);
      expect(count(s, 'Carlos Ramírez')).toBe('1 orden esta semana');
    });

    it('takes the part of an order that falls inside, and nothing of other weeks', () => {
      const s = open([
        order('2027-01-07', '2027-01-11'),
        order(new Date(2027, 0, 15, 23), new Date(2027, 0, 20)),
        order('2027-01-08', '2027-01-08'),
        order('2027-01-18', '2027-01-18')
      ]);
      expect(week(s, 'Carlos Ramírez')).toEqual([1, 0, 0, 0, 1]);
      expect(count(s, 'Carlos Ramírez')).toBe('2 órdenes esta semana');
      expect(outside(s)).toEqual([]);
    });

    it('leaves an unfinished order on its start day only', () => {
      const s = open([order('2027-01-12T10:00:00', null, CARLOS, { estado: 'en Proceso' }), order('2027-01-08', null)]);
      expect(week(s, 'Carlos Ramírez')).toEqual([0, 1, 0, 0, 0]);
      expect(text(rowOf(s, 'Carlos Ramírez').querySelector('td button')!)).toBe('No.1 Sin terminar, En proceso');
    });

    it('lists under the grid the orders with no date and those of the weekend, so none is lost', () => {
      const s = open([order(null, null), order('2027-01-16T08:00:00', '2027-01-17T08:00:00', MARIA), order(null, '2027-01-12', null)]);
      expect(outside(s)).toEqual([
        'No.1 Sin fecha · Carlos Ramírez · Abierta',
        'No.2 Sáb 16 · María Santos · Abierta',
        'No.3 Sin fecha · Sin asignar · Abierta'
      ]);
      expect(count(s, 'María Santos')).toBe('0 órdenes esta semana');
    });
  });

  describe('the state of an order', () => {
    const cases: [any, string, string][] = [
      [{ estado: 'Abierto' }, 'hd-ev-open', 'Abierta'],
      [{ estado: 'en Proceso' }, 'hd-ev-progress', 'En proceso'],
      [{ estado: 'Completado' }, 'hd-ev-done', 'Completada'],
      [{ estado: 'Completado', aprobadoPor: 'Ana' }, 'hd-ev-approved', 'Aprobada']
    ];
    it.each(cases)('gives %o its color and word', (ticket, css, word) => {
      const s = open([order('2027-01-11', '2027-01-11', CARLOS, ticket)]);
      const card = s.element.querySelector('td button')!;
      expect(card.classList.contains(css)).toBe(true);
      expect(text(card)).toBe('No.1 ' + word);
    });
  });

  describe('the unassigned row', () => {
    it('stands out while it has pending orders this week', () => {
      const s = open([order('2027-01-11', '2027-01-11', null)]);
      expect(highlighted(s)).toBe(true);
      expect(count(s, 'Sin asignar')).toBe('1 orden esta semana');
    });

    it('stands out for a pending order with no date', () => {
      expect(highlighted(open([order(null, null, null)]))).toBe(true);
    });

    it('does not for completed orders, other weeks or nothing', () => {
      const done = { estado: 'Completado' };
      expect(highlighted(open([order('2027-01-11', '2027-01-11', null, done), order(null, null, null, done)]))).toBe(false);
      expect(highlighted(open([order('2027-01-04', '2027-01-04', null)]))).toBe(false);
      expect(highlighted(open([]))).toBe(false);
    });

    it('is the only one that stands out', () => {
      const s = open([order('2027-01-11', '2027-01-11')]);
      expect(rowOf(s, 'Carlos Ramírez').classList.contains('hd-tech-pending')).toBe(false);
    });
  });

  describe('what it tells the screen', () => {
    it('is the order that was pressed, with the name of its customer on the card', () => {
      const inGrid = { ...order('2027-01-11', '2027-01-11'), customer: { id: 1, nombre: 'Clínica Norte' } };
      const undated = order(null, null);
      const s = open([inGrid, undated]);
      const selected = vi.fn();
      s.component.eventSelected.subscribe(selected);
      press(s, /No\.1 Clínica Norte/);
      press(s, /No\.2/);
      expect(selected.mock.calls.map(c => c[0])).toEqual([inGrid, undated]);
    });

    it('is the Monday of the week that was asked for', () => {
      const s = open([]);
      const asked = vi.fn();
      s.component.weekChange.subscribe(asked);
      press(s, '[aria-label="Semana anterior"]');
      press(s, '[aria-label="Semana siguiente"]');
      vi.setSystemTime(new Date(2027, 1, 7, 10));
      press(s, 'Hoy');
      expect(asked.mock.calls.map(c => c[0])).toEqual([new Date(2027, 0, 4), new Date(2027, 0, 18), new Date(2027, 1, 1)]);
    });
  });
});
