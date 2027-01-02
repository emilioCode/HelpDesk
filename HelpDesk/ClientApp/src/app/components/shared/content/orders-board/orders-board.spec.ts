import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { openOrders, order, inWindow, Orders, posted } from '../../../../testing/orders-testing';
import { escape, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { PendingWork } from '../../../../services/pending-work.service';
import { installPageBehaviors } from '../../../../ui/page-behaviors';
import { openDialogs } from '../../../../ui/native-dialog';
import { readOrdersView, saveOrdersView } from './board-view';

const people = [
  { id: 2, nombre: 'Ana Pérez', cuentaUsuario: 'admin', idEmpresa: 1 },
  { id: 4, nombre: 'Carlos Ramírez', cuentaUsuario: 'tecnico1', idEmpresa: 1 },
  { id: 8, nombre: 'De otra empresa', cuentaUsuario: 'ajeno', idEmpresa: 2 }
];

const list = [
  order({ id: 1, noSecuencia: 17, idUsuario: 0, estado: 'Abierto', cliente: 'Ferretería Gómez' }),
  order({ id: 2, noSecuencia: 8, idUsuario: 0, estado: 'Completado', tipoSolicitud: 'Servicio a Domicilio', cliente: 'Clínica Norte', descripcion: null, fechaCreacion: null }),
  order({ id: 3, noSecuencia: 11, estado: 'Abierto', cliente: 'Juan Rosario' }),
  order({ id: 4, noSecuencia: 14, estado: 'en Proceso', idUsuario: 99, tipoSolicitud: 'Servicio a Domicilio', cliente: 'María Peña' }),
  order({ id: 5, noSecuencia: 12, estado: 'Completado', cliente: 'Colegio San Luis', fechaTermino: '2026-10-06T00:00:00', horaTermino: '17:00:00' }),
  order({ id: 6, noSecuencia: 13, estado: 'Completado', cliente: 'Otro Colegio' }),
  order({ id: 7, noSecuencia: 3, estado: 'Completado', aprobadoPor: 9, cliente: 'Aprobada' })
];

/** The orders screen of all the orders with the board chosen, as a person finds it who left it like that. */
function openBoard(over: { user?: any, tickets?: any[], users?: any } = {}): Orders {
  const user = over.user ?? USERS.admin;
  localStorage.setItem('hd-orders-view:' + user.id, 'board');
  const s = openOrders({ mode: 'all', title: 'Órdenes de servicio' }, user, { tickets: over.tickets ?? list });
  s.settle({ ['User/' + user.id + '/*']: over.users ?? people });
  s.detect();
  return s;
}

const column = (s: Orders, key: string) => s.element.querySelector<HTMLElement>(`[data-column="${key}"]`)!;
const numbers = (s: Orders, key: string) => Array.from(column(s, key).querySelectorAll('article strong')).map(e => e.textContent!.replace('Orden No.', ''));
const card = (s: Orders, id: number) => s.element.querySelector<HTMLElement>(`[data-order="${id}"]`)!;
const control = (s: Orders, id: number, name: 'open' | 'action') => card(s, id).querySelector<HTMLButtonElement>(`[data-control="${name}"]`)!;
const click = (s: Orders, element: HTMLElement) => { element.focus(); element.click(); s.detect(); };
const answered = async (s: Orders, button: string) => { await reply(button); s.detect(); };
const chooser = (s: Orders) => s.element.querySelector<HTMLDialogElement>('app-orders-board dialog')!;
const chooserButton = (s: Orders, text: string) => Array.from(chooser(s).querySelectorAll('button')).find(b => b.textContent!.trim() === text)!;
const choose = (s: Orders, technician: string) => {
  typeIn(s, '#hd-board-technician', technician);
  chooserButton(s, 'Continuar').click();
  s.detect();
};
const nothingSent = (s: Orders) => s.http.expectNone(r => r.method === 'POST');
/** A notice of another screen, and the list the server answers with. */
const refresh = (s: Orders, tickets: any[]) => {
  s.hub.emit('refresh', 'ticket', 1, 4, 999);
  s.answer(/Ticket\/2\/\*$/, tickets);
  s.detect();
};
const answer = (data: any, over: any = {}) => ({ code: '1', title: 'Actualizado', message: 'ok', icon: 'success', data, ...over });

describe('the board of orders', () => {
  // The windows of the screens open and close by the attributes of their buttons, as in the application.
  installPageBehaviors();
  beforeEach(() => { localStorage.clear(); vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.querySelectorAll('.modal-backdrop').forEach(e => e.remove());
    vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear();
  });

  describe('choosing the view', () => {
    it('starts on the list and remembers the board for that person only', () => {
      const s = openOrders({ mode: 'all', title: 'Órdenes de servicio' });
      expect(s.element.querySelector('app-orders-board')).toBeNull();
      expect(s.element.querySelector('table.hd-only-desktop')).not.toBeNull();
      press(s, 'Tablero');
      s.settle({ 'User/2/*': people });
      s.detect();
      expect(s.element.querySelector('app-orders-board')).not.toBeNull();
      expect(s.element.querySelector('table.hd-only-desktop')).toBeNull();
      expect(s.element.querySelector('.hd-order-card')).toBeNull();
      expect(readOrdersView(2)).toBe('board');
      expect(readOrdersView(3)).toBe('list');
      press(s, 'Lista');
      expect(s.element.querySelector('table.hd-only-desktop')).not.toBeNull();
      expect(readOrdersView(2)).toBe('list');
    });

    it('works when the storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => { throw new Error('blocked'); });
      expect(readOrdersView(2)).toBe('list');
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      expect(() => saveOrdersView(2, 'board')).not.toThrow();
    });

    it('is not offered on the other lists', () => {
      localStorage.setItem('hd-orders-view:2', 'board');
      for (const mode of ['inbox', 'finished', 'pending']) {
        const s = openOrders({ mode });
        expect(s.element.querySelector('.hd-view-switch')).toBeNull();
        expect(s.element.querySelector('app-orders-board')).toBeNull();
      }
    });
  });

  describe('the columns', () => {
    it('put each order in one, leave the approved out and count', () => {
      const s = openBoard();
      expect(numbers(s, 'unassigned')).toEqual(['17']);
      expect(numbers(s, 'open')).toEqual(['11']);
      expect(numbers(s, 'inProgress')).toEqual(['14']);
      expect(numbers(s, 'toApprove')).toEqual(['8', '12', '13']);
      expect(column(s, 'unassigned').getAttribute('aria-label')).toBe('Sin asignar: 1 orden');
      expect(column(s, 'open').getAttribute('aria-label')).toBe('Abierto: 1 orden');
      expect(column(s, 'toApprove').querySelector('.hd-board-count')!.textContent).toBe('3');
    });

    it('show who has each order, or since when it waits', () => {
      const s = openBoard();
      expect(card(s, 3).textContent).toContain('tecnico1');
      expect(card(s, 4).textContent).toContain('Técnico asignado');
      expect(card(s, 1).textContent).toContain('Creada el 04/10/2026');
      expect(card(s, 1).querySelector('hd-badge')!.textContent).toBe('Abierto');
      expect(card(s, 2).textContent).toContain('Sin técnico asignado');
      expect(card(s, 2).querySelector('p')).toBeNull();
    });

    it('show nothing about the day when it is not known', () => {
      const s = openBoard({ tickets: [{ ...list[0], fechaCreacion: null }] });
      expect(card(s, 1).textContent).not.toContain('Creada el');
    });

    it('offer the action only where it applies, named with the number', () => {
      const s = openBoard();
      expect(control(s, 1, 'action').getAttribute('aria-label')).toBe('Asignar orden No.17');
      expect(control(s, 5, 'action').getAttribute('aria-label')).toBe('Aprobar orden No.12');
      expect(control(s, 5, 'open').getAttribute('aria-label')).toBe('Abrir orden No.12');
      expect(control(s, 3, 'action')).toBeNull();
      expect(control(s, 4, 'action')).toBeNull();
    });

    it('offer no action below the moderator level', () => {
      const s = openBoard();
      vi.spyOn(s.service, 'getLevel').mockReturnValue(1);
      s.detect();
      expect(s.element.querySelectorAll('[data-control="action"]').length).toBe(0);
      expect(s.element.querySelector('.hd-board-hint')).toBeNull();
      const board = (s.component as any).board;
      board.assign(list[0]);
      board.approve(list[4]);
      expect(openDialogs().length).toBe(0);
    });

    it('filter by type of request', () => {
      const s = openBoard();
      press(s, 'Domicilio', '.hd-board-types');
      expect(numbers(s, 'unassigned')).toEqual([]);
      expect(numbers(s, 'toApprove')).toEqual(['8']);
      expect(numbers(s, 'open')).toEqual([]);
      expect(column(s, 'open').textContent).toContain('Sin órdenes.');
      press(s, 'Taller', '.hd-board-types');
      expect(numbers(s, 'unassigned')).toEqual(['17']);
      expect(press(s, 'Todas', '.hd-board-types').getAttribute('aria-pressed')).toBe('true');
      expect(numbers(s, 'unassigned')).toEqual(['17']);
    });

    it('follow the search of the screen', () => {
      const s = openBoard();
      typeIn(s, 'input[name=table_search]', 'clinica');
      expect(numbers(s, 'toApprove')).toEqual(['8']);
      expect(column(s, 'unassigned').querySelector('.hd-board-count')!.textContent).toBe('0');
      typeIn(s, 'input[name=table_search]', '');
      expect(numbers(s, 'unassigned')).toEqual(['17']);
    });

    it('draw a part of a long column and offer the rest', () => {
      const many = Array.from({ length: 120 }, (_, i) => order({ id: i + 1, noSecuencia: i + 1, estado: 'Abierto' }));
      const s = openBoard({ tickets: many });
      const cards = () => column(s, 'open').querySelectorAll('article').length;
      expect(cards()).toBe(50);
      expect(column(s, 'open').querySelector('.hd-board-count')!.textContent).toBe('120');
      expect(column(s, 'open').textContent).toContain('Se muestran 50 de 120.');
      press(s, 'Mostrar 50 más');
      expect(cards()).toBe(100);
      const last = press(s, 'Mostrar 20 más');
      expect(last).toBeTruthy();
      expect(cards()).toBe(120);
      expect(column(s, 'open').querySelector('[data-control="more"]')).toBeNull();
    });

    it('move the focus to the first new card when the button for more goes away', () => {
      const many = Array.from({ length: 60 }, (_, i) => order({ id: i + 1, noSecuencia: i + 1, estado: 'Abierto' }));
      const s = openBoard({ tickets: many });
      const more = column(s, 'open').querySelector<HTMLElement>('[data-control="more"]')!;
      click(s, more);
      expect(document.activeElement).toBe(control(s, 51, 'open'));
    });
  });

  describe('loading', () => {
    it('says it is loading and shows no zeros', () => {
      localStorage.setItem('hd-orders-view:2', 'board');
      const s = openOrders({ mode: 'all' }, USERS.admin, { tickets: [] });
      s.component.tickets = undefined;
      s.detect();
      expect(s.element.querySelector('app-orders-board')!.textContent).toContain('Cargando órdenes…');
      expect(s.element.querySelector('.hd-board-count')).toBeNull();
    });

    it('says it failed and tries again', () => {
      localStorage.setItem('hd-orders-view:2', 'board');
      const s = openOrders({ mode: 'all' }, USERS.admin, { tickets: [] });
      s.component.tickets = undefined;
      s.component.getTickets(2, '*');
      s.answer(/Ticket\/2\/\*$/, {}, { status: 500 });
      s.detect();
      expect(s.element.querySelector('app-orders-board [role=alert]')!.textContent).toContain('No se pudieron cargar las órdenes.');
      expect(s.element.querySelector('.hd-board-count')).toBeNull();
      press(s, 'Reintentar', 'app-orders-board');
      s.answer(/Ticket\/2\/\*$/, list);
      s.detect();
      expect(numbers(s, 'open')).toEqual(['11']);
    });

    it('says when the names of the technicians could not be read', () => {
      localStorage.setItem('hd-orders-view:2', 'board');
      const s = openOrders({ mode: 'all' }, USERS.admin, { tickets: list });
      s.answer('User/2/*', {}, { status: 500 });
      s.detect();
      expect(s.element.querySelector('app-orders-board')!.textContent).toContain('No se pudieron cargar los nombres de los técnicos.');
      press(s, 'Reintentar', 'app-orders-board');
      s.answer('User/2/*', null);
      s.detect();
      expect(s.element.querySelector('app-orders-board [role=alert]')).toBeNull();
    });
  });

  describe('opening', () => {
    it('takes the focus into the window, so that keys do not reach the board behind', () => {
      const s = openBoard();
      click(s, control(s, 3, 'open'));
      expect(document.activeElement).toBe(s.element.querySelector(inWindow));
      s.settle();
    });

    it('"Abrir" opens the window of the order', () => {
      const s = openBoard();
      click(s, control(s, 3, 'open'));
      expect(s.component.ticket.id).toBe(3);
      expect(s.component.option).toBe('edit');
      expect(s.element.querySelector(inWindow)!.classList.contains('in')).toBe(true);
      s.settle();
    });

    it('gives the focus to the card in its new column when the order moved while its window was open', () => {
      vi.useFakeTimers();
      const s = openBoard();
      click(s, control(s, 3, 'open'));
      s.settle();
      s.component.tickets = s.component.tickets.map((t: any) => t.id === 3 ? { ...t, estado: 'en Proceso' } : t);
      s.detect();
      press(s, 'Cerrar', inWindow + ' .hd-dialog-foot');
      vi.advanceTimersByTime(400);
      expect(document.activeElement).toBe(control(s, 3, 'open'));
      expect(column(s, 'inProgress').contains(document.activeElement)).toBe(true);
    });
  });

  describe('assigning', () => {
    it('asks for the technician, confirms, sends the listed order and moves the card', async () => {
      const s = openBoard();
      click(s, control(s, 1, 'action'));
      s.answer('User/2/*', people);
      s.detect();
      expect(chooser(s).open).toBe(true);
      expect(chooser(s).textContent).toContain('Asignar la orden No. 17');
      expect(Array.from(chooser(s).querySelectorAll('option')).map(o => o.value)).toEqual(['', '2', '4']);
      expect(chooserButton(s, 'Continuar').disabled).toBe(true);
      choose(s, '4');
      expect(shownDialog()).toEqual({ title: 'Asignar la orden No. 17', text: s.service.messages.confirmAssignTicket, buttons: ['Cancelar', 'Asignar orden'] });
      await answered(s, 'Asignar orden');
      const request = posted(s, 'Ticket/EDIT/USUARIO');
      expect(request.request.body).toEqual({ ...list[0], idUsuario: '4', fechaInicio: '2026-10-05', fechaTermino: null });
      expect(control(s, 1, 'action').textContent!.trim()).toBe('Guardando…');
      expect(control(s, 1, 'action').getAttribute('aria-disabled')).toBe('true');
      expect(TestBed.inject(PendingWork).work!.name()).toBe('la orden No. 17');
      // Pressed again while it is on its way: nothing.
      control(s, 1, 'action').click();
      expect(openDialogs().length).toBe(0);
      request.flush(answer({ idUsuario: 4 }));
      s.detect();
      expect(numbers(s, 'open')).toEqual(['17', '11']);
      expect(numbers(s, 'unassigned')).toEqual([]);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
      expect(document.activeElement).toBe(control(s, 1, 'open'));
      expect(TestBed.inject(PendingWork).busy).toBe(false);
      expect(TestBed.inject(PendingWork).atRisk).toBe(false);
    });

    it('acts once on a double press', () => {
      const s = openBoard();
      control(s, 1, 'action').click();
      control(s, 1, 'action').click();
      s.detect();
      expect(s.http.match(r => r.url.endsWith('User/2/*')).length).toBe(1);
      expect(openDialogs().length).toBe(1);
    });

    it('does nothing when the choice is cancelled or left with Escape', async () => {
      const s = openBoard();
      click(s, control(s, 1, 'action'));
      s.settle({ 'User/2/*': people });
      s.detect();
      chooserButton(s, 'Cancelar').click();
      s.detect();
      expect(chooser(s).open).toBe(false);
      click(s, control(s, 1, 'action'));
      s.settle({ 'User/2/*': people });
      s.detect();
      expect(chooser(s).open).toBe(true);
      await escape();
      s.detect();
      expect(chooser(s).open).toBe(false);
      nothingSent(s);
      expect(numbers(s, 'unassigned')).toEqual(['17']);
    });

    it('does nothing when the question is answered "Cancelar", and can be asked again', async () => {
      const s = openBoard();
      for (let i = 0; i < 2; i++) {
        click(s, control(s, 1, 'action'));
        s.settle({ 'User/2/*': people });
        s.detect();
        choose(s, '4');
        await answered(s, 'Cancelar');
        nothingSent(s);
      }
      expect(numbers(s, 'unassigned')).toEqual(['17']);
    });

    it('does not send when the order changed while it was asking', async () => {
      const s = openBoard();
      click(s, control(s, 1, 'action'));
      s.settle({ 'User/2/*': people });
      s.detect();
      choose(s, '4');
      refresh(s, list.map(t => t.id === 1 ? { ...t, idUsuario: 2 } : t));
      await answered(s, 'Asignar orden');
      nothingSent(s);
      expect(s.toasts().join()).toContain('La orden No. 17 cambió mientras respondía.');
    });

    it('says why it was refused and leaves the card where it was', async () => {
      const s = openBoard();
      click(s, control(s, 1, 'action'));
      s.settle({ 'User/2/*': people });
      s.detect();
      choose(s, '4');
      await answered(s, 'Asignar orden');
      posted(s, 'Ticket/EDIT/USUARIO').flush({ errors: [{ detail: 'El servidor dijo que no' }] }, { status: 403, statusText: 'error' });
      s.detect();
      expect(s.toasts().join()).toContain('El servidor dijo que no');
      expect(numbers(s, 'unassigned')).toEqual(['17']);
      expect(control(s, 1, 'action').textContent!.trim()).toBe('Asignar');
      expect(s.hub.invoke).not.toHaveBeenCalled();
    });

    it('says something also for a failure with no message', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      await answered(s, 'Confirmar completado');
      posted(s, 'Ticket/EDIT/APROBAR').flush({}, { status: 404, statusText: 'error' });
      s.detect();
      expect(s.toasts().join()).toContain(s.service.messages.requestNotCompleted);
      expect(numbers(s, 'toApprove')).toEqual(['8', '12', '13']);
    });

    it('tells an answer that did not save', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      await answered(s, 'Confirmar completado');
      posted(s, 'Ticket/EDIT/APROBAR').flush(answer(null, { code: '5', title: 'Datos requeridos', message: 'Faltan', icon: 'warning' }));
      s.detect();
      expect(s.toasts().join()).toContain('Datos requeridos');
      expect(numbers(s, 'toApprove')).toEqual(['8', '12', '13']);
    });

    it('shows while the technicians load, when they fail and when there are none', () => {
      const s = openBoard({ users: [] });
      const board = (s.component as any).board;
      board.users = null;
      click(s, control(s, 1, 'action'));
      expect(chooser(s).textContent).toContain('Cargando técnicos…');
      s.answer('User/2/*', {}, { status: 500 });
      s.detect();
      expect(chooser(s).textContent).toContain('No se pudieron cargar los técnicos.');
      chooserButton(s, 'Reintentar').click();
      s.answer('User/2/*', []);
      s.detect();
      expect(chooser(s).textContent).toContain('No hay técnicos a quienes asignar la orden.');
      board.confirmChoice();
      expect(shownDialog()?.buttons).not.toContain('Asignar orden');
    });

    it('takes the question back when the screen goes away', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      s.fixture.destroy();
      expect(openDialogs().length).toBe(0);
      await Promise.resolve();
      s.http.expectNone(r => r.method === 'POST');
    });
  });

  describe('approving', () => {
    it('confirms, sends the order with who approves and takes the card away', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      expect(shownDialog()).toEqual({ title: 'Completar la orden No. 12', text: s.service.messages.confirmCompleteTicket, buttons: ['Cancelar', 'Confirmar completado'] });
      await answered(s, 'Confirmar completado');
      const request = posted(s, 'Ticket/EDIT/APROBAR');
      expect(request.request.body).toEqual({ ...list[4], aprobadoPor: 2, fechaInicio: '2026-10-05', fechaTermino: '2026-10-06' });
      request.flush(answer({ aprobadoPor: 2 }));
      s.detect();
      expect(numbers(s, 'toApprove')).toEqual(['8', '13']);
      expect(document.activeElement).toBe(control(s, 6, 'open'));
    });

    it('does nothing on "Cancelar" or Escape and gives the focus back', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      await answered(s, 'Cancelar');
      expect(document.activeElement).toBe(control(s, 5, 'action'));
      click(s, control(s, 5, 'action'));
      await escape();
      nothingSent(s);
      expect(numbers(s, 'toApprove')).toEqual(['8', '12', '13']);
    });

    it('leaves the order that was open in the window before as it was', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'open'));
      s.settle();
      s.detect();
      press(s, 'Cerrar', inWindow + ' .hd-dialog-foot');
      const held = s.component.ticket;
      const before = { ...held };
      click(s, control(s, 5, 'action'));
      await answered(s, 'Confirmar completado');
      posted(s, 'Ticket/EDIT/APROBAR').flush(answer({}));
      s.detect();
      expect(held).toEqual(before);
      expect(TestBed.inject(PendingWork).atRisk).toBe(false);
    });

    it('reaches the list also when the person went back to it meanwhile', async () => {
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      await answered(s, 'Confirmar completado');
      const request = posted(s, 'Ticket/EDIT/APROBAR');
      press(s, 'Lista');
      request.flush(answer({}));
      s.detect();
      expect(s.component.tickets.find((t: any) => t.id === 5).aprobadoPor).toBe(2);
    });
  });

  describe('arriving with a window to open', () => {
    it('opens the order of the address with the board chosen', () => {
      localStorage.setItem('hd-orders-view:2', 'board');
      const s = openOrders({ mode: 'all' }, USERS.admin, { tickets: [] });
      (s.component as any).pendingOrder = '11';
      s.component.getTickets(2, '*');
      s.answer(/Ticket\/2\/\*$/, list);
      s.detect();
      expect(s.component.ticket.id).toBe(3);
      expect(s.element.querySelector(inWindow)!.classList.contains('in')).toBe(true);
      s.settle();
    });

    it('approves an order nobody was assigned to', async () => {
      const s = openBoard();
      click(s, control(s, 2, 'action'));
      await answered(s, 'Confirmar completado');
      const request = posted(s, 'Ticket/EDIT/APROBAR');
      expect(request.request.body).toMatchObject({ id: 2, idUsuario: 0, aprobadoPor: 2 });
      request.flush(answer({}));
      s.detect();
      expect(numbers(s, 'toApprove')).toEqual(['12', '13']);
    });
  });

  describe('live changes', () => {
    it('keeps the focus on a card that stays', () => {
      const s = openBoard();
      control(s, 6, 'action').focus();
      refresh(s, [order({ id: 20, noSecuencia: 20, estado: 'Completado' }), ...list]);
      expect(document.activeElement).toBe(control(s, 6, 'action'));
    });

    it('follows a card that moves to another column', () => {
      const s = openBoard();
      control(s, 3, 'open').focus();
      refresh(s, list.map(t => t.id === 3 ? { ...t, estado: 'en Proceso' } : t));
      expect(column(s, 'inProgress').contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(control(s, 3, 'open'));
    });

    it('goes to the neighbour, or to the column, when the card goes', () => {
      const s = openBoard();
      control(s, 6, 'open').focus();
      refresh(s, list.filter(t => t.id !== 6));
      expect(document.activeElement).toBe(control(s, 5, 'open'));
      refresh(s, list.filter(t => t.id !== 6 && t.id !== 5 && t.id !== 2));
      expect(document.activeElement).toBe(column(s, 'toApprove'));
    });

    it('lets the focus go from one card to another while the screen is drawn again', () => {
      const s = openBoard();
      const from = control(s, 3, 'open');
      from.focus();
      // The browser draws again as the card is left, with the focus still on nothing.
      from.addEventListener('focusout', () => s.detect());
      control(s, 4, 'open').focus();
      s.detect();
      expect(document.activeElement).toBe(control(s, 4, 'open'));
    });

    it('returns to the card after the question, when the card moved meanwhile', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const s = openBoard();
      click(s, control(s, 5, 'action'));
      refresh(s, list.map(t => t.id === 5 ? { ...t, estado: 'en Proceso' } : t));
      press({ element: document.body, detect: () => s.detect() }, 'Cancelar', 'dialog[open]');
      await vi.advanceTimersByTimeAsync(400);
      expect(document.activeElement).toBe(control(s, 5, 'open'));
    });

    it('takes no focus from a person who is somewhere else', () => {
      const s = openBoard();
      control(s, 3, 'open').focus();
      const search = s.element.querySelector<HTMLInputElement>('input[name=table_search]')!;
      search.focus();
      search.blur();
      refresh(s, list.filter(t => t.id !== 3));
      expect(document.activeElement).toBe(document.body);
      control(s, 4, 'open').focus();
      control(s, 4, 'open').blur();
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      refresh(s, list.filter(t => t.id !== 4));
      expect(document.activeElement).toBe(document.body);
    });
  });
});
