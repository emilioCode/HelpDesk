import { afterEach, describe, expect, it, vi } from 'vitest';
import { Router } from '@angular/router';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CostumerComponent } from './components/shared/content/costumer/costumer.component';
import { WaitingComponent } from './components/shared/content/waiting/waiting.component';
import { isModalOpen } from './ui/page-behaviors';
import { openScreen, USERS } from './testing/screen-testing';
import { orders, routeWith } from './testing/orders-testing';

// "Crear orden" and "Nuevo cliente" of the start page: the screen they lead to opens its window as it arrives.
const arriving = { provide: Router, useFactory: () => ({
  currentNavigation: () => ({ extras: { info: 'create' } }), events: { pipe: () => ({ subscribe: () => ({ add: () => { }, unsubscribe: () => { } }) }) }
}) };

function arrive<T>(type: Type<T>, user: any, mode: string | null, list: string, info: boolean) {
  const s = openScreen(type, user, [routeWith(mode ? { mode } : {}), ...(info ? [arriving] : [])]);
  s.detect();
  s.answer(new RegExp(list), mode ? orders : []);
  s.detect();
  return s;
}

const shownWindow = (s: { element: HTMLElement }) => isModalOpen(s.element.querySelector<HTMLElement>('#modal-default'));

describe('arriving to create', () => {
  afterEach(() => { TestBed.resetTestingModule(); document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('opens the window of a new order in "Órdenes de servicio", once', () => {
    const s = arrive(WaitingComponent, USERS.moderator, 'all', 'Ticket/3/\\*$', true);
    expect(shownWindow(s)).toBe(true);
    expect((s.component as WaitingComponent).option).toBe('add');
    s.settle();
    const fill = vi.spyOn(s.component as WaitingComponent, 'fillModal');
    (s.component as WaitingComponent).getTickets(3, '*');
    s.answer('Ticket/3/*', orders);
    expect(fill).not.toHaveBeenCalled();
  });

  it('opens it also for who left the screen on the board', () => {
    localStorage.setItem('hd-orders-view:3', 'board');
    const s = arrive(WaitingComponent, USERS.moderator, 'all', 'Ticket/3/\\*$', true);
    expect(s.element.querySelector('app-orders-board')).not.toBeNull();
    expect(shownWindow(s)).toBe(true);
    expect((s.component as WaitingComponent).option).toBe('add');
    s.settle();
    localStorage.clear();
  });

  it('does not open it in another list, or when nobody asked', () => {
    expect(shownWindow(arrive(WaitingComponent, USERS.admin, 'finished', 'Ticket/2/\\*$', true))).toBe(false);
    expect(shownWindow(arrive(WaitingComponent, USERS.admin, 'all', 'Ticket/2/\\*$', false))).toBe(false);
  });

  it('opens the window of a new customer, once', () => {
    const s = arrive(CostumerComponent, USERS.admin, null, 'Costumer/2/\\*$', true);
    expect(shownWindow(s)).toBe(true);
    expect((s.component as CostumerComponent).option).toBe('add');
    s.settle();
    const fill = vi.spyOn(s.component as CostumerComponent, 'fillModal');
    (s.component as CostumerComponent).getCostumers(2, '*');
    s.answer('Costumer/2/*', []);
    expect(fill).not.toHaveBeenCalled();
  });

  it('does not open it for a technician, or when nobody asked', () => {
    expect(shownWindow(arrive(CostumerComponent, USERS.technician, null, 'Costumer/4/\\*$', true))).toBe(false);
    expect(shownWindow(arrive(CostumerComponent, USERS.admin, null, 'Costumer/2/\\*$', false))).toBe(false);
  });
});
