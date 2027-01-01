// Modals, tabs and collapsible panels driven by the data-* attributes the templates already carry
// (data-toggle, data-target, data-dismiss, data-backdrop). One click listener on the document, no jQuery.
// The class names (modal, fade, in, modal-backdrop, modal-open, active, collapse) are the ones the styles and the tests use.

import { requestClose } from './close-guard';
import { closeDialog, isDialogOpen, anyDialogOpen, keepTabInside, openDialog, openDialogs } from './native-dialog';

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
  // A window of a format opened over another goes above it and dims it, wherever each one is written. Below the assistant (1055).
  if (modal.classList.contains('hd-win')) {
    // Nothing when it is alone: what it had from last time is taken off.
    const lift = 2 * Math.min(openModals.length - 1, 2);
    modal.style.zIndex = lift ? String(1050 + lift) : '';
    backdrop.style.zIndex = lift ? String(1049 + lift) : '';
  }
  void modal.offsetWidth; // let the browser see display:block before the fade starts
  modal.classList.add('in');
  backdrop.classList.add('in');
  // A window of a format can say where to start; what a dialog written inside it marks is for that dialog.
  const first = modal.classList.contains('hd-win') ? modal.querySelector<HTMLElement>('[data-autofocus]:not(dialog *)') : null;
  (first ?? modal).focus({ preventScroll: true });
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
  if (dismiss) {
    const target = dismiss.closest('.modal, dialog') as HTMLElement | null;
    if (target) requestClose(target, () => hideModal(target));
    return;
  }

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
    requestClose(start, () => hideModal(start));
  }
}

// What stays in use beside a window of a format: the toasts and the assistant, which are above it, and the side menu where the window
// starts to its right.
function besideOf(window_: HTMLElement): HTMLElement[] {
  const selector = window_.getBoundingClientRect().left > 0 ? 'hd-toasts, app-assistant, app-menu' : 'hd-toasts, app-assistant';
  return Array.from(document.querySelectorAll<HTMLElement>(selector));
}

function onKeydown(event: KeyboardEvent): void {
  // A <dialog> is above every window and takes care of its own Escape and Tab.
  if (!openModals.length || anyDialogOpen()) return;
  const top = openModals[openModals.length - 1];
  // Tab stays in a window of a format and what is beside it. The older windows are left as they were.
  if (event.key === 'Tab' && top.classList.contains('hd-win')) keepTabInside(top, event, besideOf(top));
  else if (event.key === 'Escape' && top.getAttribute('data-keyboard') !== 'false') requestClose(top, () => hideModal(top));
}

// The keyboard of a phone covers the page without making it shorter: the windows of a format end above it (--hd-keyboard).
function followKeyboard(): void {
  const view = window.visualViewport;
  // Zoomed in with two fingers the view is also smaller, and there is no keyboard to avoid.
  const covered = view && view.scale === 1 ? Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)) : 0;
  document.documentElement.style.setProperty('--hd-keyboard', covered + 'px');
}

// Calling it twice installs it once: the document keeps a listener only once.
export function installPageBehaviors(): void {
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeydown);
  window.visualViewport?.addEventListener('resize', followKeyboard);
  window.visualViewport?.addEventListener('scroll', followKeyboard);
}
