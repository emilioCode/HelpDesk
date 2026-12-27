// Modals, tabs and collapsible panels driven by the data-* attributes the templates already carry
// (data-toggle, data-target, data-dismiss, data-backdrop). One click listener on the document, no jQuery.
// The class names (modal, fade, in, modal-backdrop, modal-open, active, collapse) are the ones the styles and the tests use.

import { closeDialog, isDialogOpen, anyDialogOpen, openDialog, openDialogs } from './native-dialog';

const FADE_MS = 150;
const openModals: HTMLElement[] = [];
const backdrops = new Map<HTMLElement, HTMLElement>();
const openers = new Map<HTMLElement, HTMLElement | null>();

export function showModal(modal: HTMLElement | null, opener: HTMLElement | null = null): void {
  if (modal instanceof HTMLDialogElement) { openDialog(modal); return; }
  if (!modal || openModals.includes(modal)) return;
  openModals.push(modal);
  openers.set(modal, opener);
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop fade';
  document.body.appendChild(backdrop);
  backdrops.set(modal, backdrop);
  document.body.classList.add('modal-open');
  modal.style.display = 'block';
  modal.removeAttribute('aria-hidden');
  modal.setAttribute('aria-modal', 'true');
  modal.scrollTop = 0;
  void modal.offsetWidth; // let the browser see display:block before the fade starts
  modal.classList.add('in');
  backdrop.classList.add('in');
  modal.focus({ preventScroll: true });
}

export function hideModal(modal: HTMLElement | null): void {
  if (modal instanceof HTMLDialogElement) { closeDialog(modal); return; }
  if (!modal) return;
  const at = openModals.indexOf(modal);
  if (at < 0) return;
  openModals.splice(at, 1);
  // Lets the screen that owns the window know it was closed, whatever closed it.
  modal.dispatchEvent(new CustomEvent('hdhidden'));
  modal.classList.remove('in');
  const backdrop = backdrops.get(modal);
  backdrop?.classList.remove('in');
  const opener = openers.get(modal);
  setTimeout(() => {
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    modal.removeAttribute('aria-modal');
    backdrop?.remove();
    backdrops.delete(modal);
    openers.delete(modal);
    if (!openModals.length) document.body.classList.remove('modal-open');
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
  }, FADE_MS);
}

export function hideOpenModals(): void {
  openDialogs().reverse().forEach(closeDialog);
  [...openModals].reverse().forEach(hideModal);
}

export function isModalOpen(modal: HTMLElement | null): boolean {
  return !!modal && (openModals.includes(modal) || isDialogOpen(modal));
}

function targetOf(el: HTMLElement): HTMLElement | null {
  const sel = el.getAttribute('data-target') || el.getAttribute('href');
  if (!sel || sel === '#' || sel[0] !== '#') return null;
  return document.getElementById(sel.slice(1));
}

function toggleTab(link: HTMLElement): void {
  const item = link.closest('li');
  const pane = targetOf(link);
  if (!item || !pane) return;
  item.parentElement?.querySelectorAll(':scope > li.active').forEach(li => li.classList.remove('active'));
  item.classList.add('active');
  pane.parentElement?.querySelectorAll(':scope > .tab-pane.active').forEach(p => p.classList.remove('active', 'in'));
  pane.classList.add('active', 'in');
}

// Back to the first tab of a window that is about to open, so it never shows the tab the last one was left on.
export function showFirstTab(container: string): void {
  const first = document.querySelector(container + ' .nav-tabs > li:first-child > a[data-toggle="tab"]') as HTMLElement | null;
  if (first) toggleTab(first);
}

function toggleCollapse(button: HTMLElement): void {
  const panel = targetOf(button);
  if (!panel) return;
  const open = !panel.classList.contains('in');
  const parent = panel.getAttribute('data-parent');
  if (open && parent) {
    document.querySelectorAll(parent + ' .collapse.in').forEach(other => {
      if (other !== panel) other.classList.remove('in');
    });
  }
  panel.classList.toggle('in', open);
  button.classList.toggle('collapsed', !open);
  button.setAttribute('aria-expanded', String(open));
}

function onClick(event: Event): void {
  const start = event.target as HTMLElement | null;
  if (!start || !start.closest) return;

  const dismiss = start.closest('[data-dismiss="modal"]') as HTMLElement | null;
  if (dismiss) { hideModal(dismiss.closest('.modal, dialog') as HTMLElement | null); return; }

  const toggle = start.closest('[data-toggle]') as HTMLElement | null;
  if (toggle) {
    const kind = toggle.getAttribute('data-toggle');
    if (kind === 'modal') {
      if (toggle.tagName === 'A') event.preventDefault();
      showModal(targetOf(toggle), toggle);
    } else if (kind === 'tab') {
      event.preventDefault();
      toggleTab(toggle);
    } else if (kind === 'collapse') {
      event.preventDefault();
      toggleCollapse(toggle);
    }
    return;
  }

  // A click on the dimmed area (the modal element itself) closes it unless the modal is static
  if (start.classList.contains('modal') && openModals.includes(start) && start.getAttribute('data-backdrop') !== 'static') {
    hideModal(start);
  }
}

function onKeydown(event: KeyboardEvent): void {
  // A <dialog> is above every window and takes care of its own Escape.
  if (event.key !== 'Escape' || !openModals.length || anyDialogOpen()) return;
  const top = openModals[openModals.length - 1];
  if (top.getAttribute('data-keyboard') !== 'false') hideModal(top);
}

// Calling it twice installs it once: the document keeps a listener only once.
export function installPageBehaviors(): void {
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
}
