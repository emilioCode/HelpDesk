import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { press, reply, shownDialog } from '../testing/screen-testing';
import { DialogService } from './dialog.service';
import { HdDialogComponent } from './hd-dialog.component';
import { hideModal, installPageBehaviors, isModalOpen, showModal } from './page-behaviors';
import { openDialogs } from './native-dialog';

const dialogs = () => TestBed.inject(DialogService);
const top = () => openDialogs().at(-1)!;
const focused = () => document.activeElement!.textContent!.trim();
const key = (name: string, over: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...over });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};
const remove = () => dialogs().confirm({ title: 'Eliminar', message: '<b>x</b>', action: 'Eliminar equipo', destructive: true });

describe('dialogs', () => {
  beforeAll(() => installPageBehaviors());
  afterEach(() => { TestBed.resetTestingModule(); document.querySelectorAll('.spec-button').forEach(e => e.remove()); });

  const button = () => {
    const b = document.body.appendChild(document.createElement('button'));
    b.className = 'spec-button'; b.textContent = 'Abrir'; b.focus();
    return b;
  };

  it('a destructive question is an alert, starts on "Cancelar", shows text as text and gives the focus back', async () => {
    const opener = button();
    const answer = remove();
    expect(top().getAttribute('role')).toBe('alertdialog');
    expect(document.getElementById(top().getAttribute('aria-labelledby')!)!.textContent).toBe('Eliminar');
    expect(top().querySelector('b')).toBeNull();
    expect(shownDialog()!.text).toBe('<b>x</b>');
    expect(focused()).toBe('Cancelar');
    expect(top().querySelector('.hd-btn-danger')!.textContent!.trim()).toBe('Eliminar equipo');
    await reply('Eliminar equipo');
    expect(await answer).toBe(true);
    expect(shownDialog()).toBeNull();
    expect(document.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('an ordinary question starts on the button of the action', async () => {
    const answer = dialogs().confirm({ title: 't', action: 'Reabrir orden' });
    expect(top().getAttribute('role')).toBe('dialog');
    expect(focused()).toBe('Reabrir orden');
    await reply('Cancelar');
    expect(await answer).toBe(false);
  });

  it('Escape chooses nothing and does not reach the window underneath', async () => {
    const window_ = document.body.appendChild(document.createElement('div'));
    window_.className = 'modal spec-button';
    showModal(window_);
    const answer = remove();
    const event = key('Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(await answer).toBeNull();
    expect(isModalOpen(window_)).toBe(true);
    hideModal(window_);
  });

  it('keeps Tab inside, and ignores Enter held down', () => {
    remove();
    key('Tab'); expect(focused()).toBe('Eliminar equipo');
    key('Tab'); expect(focused()).toBe('Cancelar');
    key('Tab', { shiftKey: true }); expect(focused()).toBe('Eliminar equipo');
    expect(key('Enter', { repeat: true }).defaultPrevented).toBe(true);
  });

  it('asked twice, opens one dialog and only one answer can act', async () => {
    const first = remove(), second = remove();
    expect(openDialogs().length).toBe(1);
    expect(await second).toBeUndefined();
    await reply('Eliminar equipo');
    expect(await first).toBe(true);
  });

  it('takes back the questions of a screen, and not the notices', async () => {
    const screen = {};
    const notice = dialogs().alert({ title: 'Sesión expirada', button: 'Iniciar sesión' });
    const mine = dialogs().confirm({ title: 'a', action: 'A', owner: screen });
    const other = dialogs().choose({ title: 'b', buttons: [{ label: 'B', value: 'b', variant: 'primary' }] });
    dialogs().withdraw(screen);
    expect(await mine).toBeUndefined();
    expect(openDialogs().length).toBe(2);
    dialogs().withdraw();
    expect(await other).toBeUndefined();
    expect(dialogs().isOpen).toBe(true);
    await reply('Iniciar sesión');
    expect(await notice).toBe(true);
    expect(dialogs().isOpen).toBe(false);
  });

  it('the cross, a press outside and the browser close a window of a template', () => {
    const fixture = TestBed.createComponent(HdDialogComponent);
    fixture.componentRef.setInput('dialogId', 'spec-window');
    fixture.componentRef.setInput('closeLabel', 'Cerrar');
    fixture.componentRef.setInput('dismissOnBackdrop', true);
    fixture.detectChanges();
    const element = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
    const link = button();
    link.setAttribute('data-toggle', 'modal'); link.setAttribute('data-target', '#spec-window');
    const s = { element: fixture.nativeElement as HTMLElement, detect: () => fixture.detectChanges() };
    const open = () => { link.click(); expect(isModalOpen(element)).toBe(true); };

    open(); press(s, '.hd-dialog-cross'); expect(isModalOpen(element)).toBe(false);
    open(); press(s, '[data-dismiss="modal"]'); expect(isModalOpen(element)).toBe(false);
    open(); element.querySelector<HTMLElement>('.hd-dialog-box')!.click(); expect(isModalOpen(element)).toBe(true);
    element.click(); expect(isModalOpen(element)).toBe(false);
    open(); element.dispatchEvent(new Event('cancel', { cancelable: true })); expect(isModalOpen(element)).toBe(false);
    open(); element.removeAttribute('open'); element.dispatchEvent(new Event('close')); expect(isModalOpen(element)).toBe(false);
    open(); hideModal(element); expect(element.hasAttribute('open')).toBe(false);
  });

  it('a window that cannot be dismissed stays open', () => {
    const fixture = TestBed.createComponent(HdDialogComponent);
    fixture.componentRef.setInput('dismissable', false);
    fixture.detectChanges();
    fixture.componentInstance.open();
    const element = fixture.componentInstance.dialog;
    key('Escape');
    element.removeAttribute('open'); element.dispatchEvent(new Event('close'));
    expect(element.hasAttribute('open')).toBe(true);
    fixture.destroy();
    expect(openDialogs().length).toBe(0);
  });
});
