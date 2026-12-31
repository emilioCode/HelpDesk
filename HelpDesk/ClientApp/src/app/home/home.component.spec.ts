import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { HomeComponent } from './home.component';
import { openScreen, press, USERS } from '../testing/screen-testing';
import { order } from '../testing/orders-testing';

// Wednesday 30 December 2026, a little before midnight where the person is: in UTC it may already be the 31st.
const NOW = new Date(2026, 11, 30, 23, 30);
const TODAY = '2026-12-30T00:00:00';

const orders = [
  order({ id: 1, noSecuencia: 17, idUsuario: 0, estado: 'Abierto', cliente: 'Ferretería', descripcion: 'Impresora' }),
  order({ id: 2, noSecuencia: 14, idUsuario: 4, estado: 'en Proceso', tipoSolicitud: 'Servicio a Domicilio', cliente: 'María', descripcion: null }),
  order({ id: 3, noSecuencia: 12, idUsuario: 4, estado: 'Completado', cliente: 'Colegio' }),
  order({ id: 4, noSecuencia: 11, idUsuario: 2, estado: 'Abierto', cliente: 'Juan' }),
  order({ id: 5, noSecuencia: 8, idUsuario: 0, estado: 'Abierto', tipoSolicitud: 'Servicio a Domicilio', cliente: 'Clínica' }),
  order({ id: 6, noSecuencia: 7, idUsuario: 4, estado: 'Completado', aprobadoPor: 2, cliente: 'Aprobada' }),
  order({ id: 7, noSecuencia: 6, idUsuario: 4, estado: 'Abierto', cliente: 'Pedro' }),
  order({ id: 8, noSecuencia: 5, idUsuario: 2, estado: 'en Proceso', cliente: 'Lucía' })
];

const event = (id: number, over: any = {}) => ({ ticket: { id, noSecuencia: id + 100, fechaInicio: TODAY, horaInicio: '09:00:00', fechaTermino: null, ...over } });
const events = [
  event(2, { horaInicio: '15:00:00' }),
  event(1),
  event(3, { fechaInicio: '2026-12-28T00:00:00', fechaTermino: '2026-12-31T00:00:00' }),
  event(99, { horaInicio: null }),
  event(10, { fechaInicio: '2026-12-31T00:00:00' }),
  event(11, { fechaInicio: '2026-12-29T00:00:00' }),
  event(12, { fechaInicio: null }),
  event(13, { fechaInicio: '2026-12-27T00:00:00', fechaTermino: '2026-12-29T00:00:00' })
];

const listUrl = (user: any) => 'Ticket/' + user.id + '/' + (user.acceso === 'TECNICO' ? 'unique' : '*');
const own = (user: any) => user.acceso === 'TECNICO' ? orders.filter(o => o.idUsuario === user.id) : orders;

function answerAll(s: ReturnType<typeof open>, user: any, list: any[] = own(user), agenda: any[] = events, costumers = 7) {
  s.answer(listUrl(user), list);
  s.answer('Ticket/numbersOfTickets/' + user.id, { data: { costumers } });
  s.answer('Event', { data: agenda });
  s.detect();
}

function open(user: any = USERS.admin) {
  const s = openScreen(HomeComponent, user);
  s.detect();
  return s;
}

function loaded(user: any = USERS.admin, list?: any[], agenda?: any[]) {
  const s = open(user);
  answerAll(s, user, list, agenda);
  return s;
}

const all = (s: { element: HTMLElement }, selector: string) => Array.from(s.element.querySelectorAll(selector));
const text = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
const figures = (s: any) => all(s, '.home-figure').map(a => [...Array.from(a.children).map(text), a.getAttribute('href')]);
const names = (s: any) => all(s, '.home-figure').map(a => a.getAttribute('aria-label'));
const numbers = (s: any) => all(s, '.home-number').map(text);

describe('HomeComponent', () => {
  const alertSpy = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    alertSpy.mockClear();
    vi.stubGlobal('alert', alertSpy);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each([['administrator', USERS.admin, 2], ['moderator', USERS.moderator, 0], ['root', USERS.root, 0]])(
    'gives the %s the figures of the company, each one a link', (_role, user, pending) => {
      const s = loaded(user);
      expect(figures(s)).toEqual([
        ['Órdenes pendientes', String(pending), 'Abiertas y en proceso', '/inbox'],
        ['Sin asignar', '2', 'Taller 1 · Domicilio 1', '/waiting'],
        ['Por aprobar', '1', 'Completadas sin aprobar', '/finished'],
        ['Clientes registrados', '7', 'Ver clientes', '/costumer']
      ]);
    });

  it('names each figure with its value and where it goes', () => {
    expect(names(loaded())).toEqual([
      'Órdenes pendientes: 2. Abrir Buzón',
      'Sin asignar: 2, taller 1, domicilio 1. Abrir Sin asignar',
      'Por aprobar: 1. Abrir Completadas',
      'Clientes registrados: 7. Abrir Clientes'
    ]);
  });

  it('gives the technician their own figures, with the inbox searching the state', () => {
    const s = loaded(USERS.technician);
    expect(figures(s)).toEqual([
      ['Mis pendientes', '2', 'Abiertas y en proceso', '/inbox'],
      ['Abiertas', '1', 'Sin empezar', '/inbox?q=Abierto'],
      ['En proceso', '1', 'Con actividad', '/inbox?q=en%20Proceso'],
      ['Clientes registrados', '7', 'Ver clientes', '/costumer']
    ]);
  });

  it('greets the person on the day of their device', () => {
    const s = loaded();
    expect(text(s.element.querySelector('h1')!)).toBe('Hola, Ana Pérez');
    expect(text(s.element.querySelector('.home-date')!)).toBe('Miércoles, 30 de diciembre');
    expect(all(s, 'h1, h2').map(h => h.tagName)).toEqual(['H1', 'H2', 'H2']);
  });

  describe('"Para atender ahora"', () => {
    it('shows the administrator what is not approved, five at most, and says how many there are', () => {
      const s = loaded();
      expect(numbers(s)).toEqual(['17', '14', '12', '11', '8']);
      expect(text(s.element.querySelector('.home-next p')!)).toBe('Se muestran 5 de 7.');
      expect(all(s, '.home-orders hd-badge').map(text)).toEqual(['Sin asignar', 'En proceso', 'Completado · por aprobar', 'Abierto', 'Sin asignar']);
      expect(all(s, '.home-detail').map(text).slice(0, 2)).toEqual(['Servicio Taller · Impresora', 'Servicio a Domicilio']);
    });

    it('filters the orders without an assignee and the ones to approve', () => {
      const s = loaded();
      press(s, 'Sin asignar', '.home-filters');
      expect(numbers(s)).toEqual(['17', '8']);
      expect(s.element.querySelector('.home-next p')).toBeNull();
      press(s, 'Por aprobar', '.home-filters');
      expect(numbers(s)).toEqual(['12']);
      expect(all(s, '.home-filters button').map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
      press(s, 'Todas', '.home-filters');
      expect(numbers(s).length).toBe(5);
    });

    it('shows the technician what is still to be done, and filters it by state', () => {
      const s = loaded(USERS.technician);
      expect(numbers(s)).toEqual(['14', '6']);
      press(s, 'Abiertas', '.home-filters');
      expect(numbers(s)).toEqual(['6']);
      press(s, 'En proceso', '.home-filters');
      expect(numbers(s)).toEqual(['14']);
    });

    it.each([['administrator', USERS.admin, '/ticket', 'Ver todas en Órdenes de servicio', '17'],
             ['technician', USERS.technician, '/inbox', 'Ver todas en Buzón', '14']])(
      'opens an order of the %s with its link, and the whole list', (_role, user, path, seeAll, first) => {
        const s = loaded(user);
        const link = s.element.querySelector('.home-orders a')!;
        expect(link.getAttribute('href')).toBe(path + '?orden=' + first);
        expect(link.getAttribute('aria-label')).toBe('Abrir orden No.' + first);
        const last = all(s, '.home-next > a.home-link')[0];
        expect([text(last), last.getAttribute('href')]).toEqual([seeAll, path]);
      });

    it('says when there is nothing to attend', () => {
      const s = loaded(USERS.technician, [], []);
      expect(all(s, 'hd-empty').map(text)).toEqual(['No hay órdenes que mostrar.', 'No hay órdenes para hoy.']);
    });
  });

  describe('"Agenda de hoy"', () => {
    it('lists the orders whose dates include today, with the time of those that start today', () => {
      const s = loaded();
      expect(all(s, '.home-event').map(text)).toEqual([
        '09:00 · Orden No.101 · Ferretería',
        '15:00 · Orden No.102 · María',
        'En curso · Orden No.103 · Colegio',
        'Sin hora · Orden No.199'
      ]);
      expect(s.element.querySelector('.home-side a')!.getAttribute('href')).toBe('/calendar');
    });

    it('asks for the events of the person', () => {
      const s = open(USERS.technician);
      const req = s.answer('Event', { data: [] });
      expect([req.request.method, req.request.body]).toEqual(['POST', { id: 4 }]);
      s.settle();
    });
  });

  describe('buttons of creation', () => {
    it.each([['administrator', USERS.admin], ['moderator', USERS.moderator], ['root', USERS.root]])(
      'gives the %s "Crear orden" and "Nuevo cliente", which ask for the window', async (_role, user) => {
        const s = loaded(user);
        expect(all(s, '.home-actions a').map(a => [text(a), a.getAttribute('href')])).toEqual([['Crear orden', '/ticket'], ['Nuevo cliente', '/costumer']]);
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
        press(s, 'Crear orden');
        press(s, 'Nuevo cliente');
        expect(navigate.mock.calls.map(c => c[1]!.info)).toEqual(['create', 'create']);
      });

    it('gives none to a technician', () => {
      expect(loaded(USERS.technician).element.querySelector('.home-actions')).toBeNull();
    });
  });

  describe('loading and failures', () => {
    it('shows that it is loading, with no figure taken for real', () => {
      const s = open();
      expect(all(s, '.home-figure-value hd-spinner').length).toBe(4);
      expect(names(s)[0]).toBe('Órdenes pendientes: cargando. Abrir Buzón');
      expect(all(s, '.home-loading').length).toBe(2);
      s.settle({ '/*': [], 'numbersOfTickets/2': { data: { costumers: 0 } }, Event: { data: [] } });
    });

    it('says what could not be loaded and shows no zeros', () => {
      const s = open();
      for (const url of ['Ticket/2/*', 'Ticket/numbersOfTickets/2', 'Event']) { s.answer(url, {}, { status: 500 }); }
      s.detect();
      expect(all(s, '.home-figure-value').map(text)).toEqual(['—', '—', '—', '—']);
      expect(names(s)[3]).toBe('Clientes registrados: no se pudo cargar. Abrir Clientes');
      expect(all(s, '.home-figure .home-muted').map(text)).toEqual(Array(4).fill('No se pudo cargar'));
      expect(all(s, '[role=alert]').map(text)).toEqual([
        'No se pudieron cargar las órdenes. Recargue la página para intentar de nuevo.',
        'No se pudo cargar la agenda. Recargue la página para intentar de nuevo.'
      ]);
      expect(s.element.querySelector('hd-empty')).toBeNull();
    });
  });

  describe('real-time notices', () => {
    const reloads = (user: any, ...notice: any[]) => {
      const s = loaded(user);
      s.hub.emit('refresh', ...notice);
      answerAll(s, user, [order({ noSecuencia: 44, idUsuario: 4 })], [], 9);
      expect(numbers(s)).toEqual(['44']);
      expect(text(all(s, '.home-figure-value')[3])).toBe('9');
    };

    it('reloads when an order of the person changes', () => reloads(USERS.technician, 'ticket', 1, 4, 0));
    it('reloads for any change of the company when the person is a moderator or more', () => reloads(USERS.admin, 'ticket', 1, 99, 0));
    it('reloads when a customer changes', () => reloads(USERS.technician, 'customer', 1, 0, 0));

    it('does not reload for a technician when the order is of someone else, or for another company', () => {
      const s = loaded(USERS.technician);
      s.hub.emit('refresh', 'ticket', 1, 99, 0);
      s.hub.emit('refresh', 'ticket', 9, 4, 0);
      s.http.expectNone(() => true);
    });

    it('keeps what it had when a reload fails', () => {
      const s = loaded();
      s.hub.emit('refresh', 'ticket', 1, 2, 0);
      for (const url of ['Ticket/2/*', 'Ticket/numbersOfTickets/2', 'Event']) { s.answer(url, {}, { status: 500 }); }
      s.detect();
      expect(all(s, '.home-figure-value').map(text)).toEqual(['2', '2', '1', '7']);
      expect(numbers(s).length).toBe(5);
      expect(s.element.querySelector('[role=alert]')).toBeNull();
    });

    it('ends the session when the person was disabled', () => {
      const s = loaded();
      s.hub.emit('refresh', 'session', 1, 2, 0);
      expect(alertSpy).toHaveBeenCalled();
      s.http.expectOne(r => r.url.endsWith('Login/Logout'));
    });
  });

  it('closes the real-time connection with the screen', () => {
    const s = loaded();
    s.fixture.destroy();
    expect(s.hub.stop).toHaveBeenCalled();
  });
});
