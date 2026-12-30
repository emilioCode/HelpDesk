// The <dialog> elements that are open, the one on top last. The browser draws them above everything else and makes the rest of the page
// inert; this adds what is wanted on top of that: where the focus starts, giving it back when the dialog closes, and keeping Tab inside.

const open: HTMLDialogElement[] = [];
const openers = new Map<HTMLDialogElement, HTMLElement | null>();

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function focusable(dialog: HTMLElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(e => !e.hasAttribute('disabled') && !e.closest('[hidden]'));
}

export function openDialog(dialog: HTMLDialogElement): void {
  if (open.includes(dialog)) return;
  openers.set(dialog, document.activeElement as HTMLElement | null);
  open.push(dialog);
  // Without showModal (jsdom, the tests) the dialog is only shown.
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? focusable(dialog)[0] ?? dialog).focus({ preventScroll: true });
}

export function closeDialog(dialog: HTMLDialogElement): void {
  const at = open.indexOf(dialog);
  if (at < 0) return;
  open.splice(at, 1);
  // Lets the screen that owns the window know it was closed, whatever closed it (the same event as the windows of page-behaviors).
  dialog.dispatchEvent(new CustomEvent('hdhidden'));
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
  const opener = openers.get(dialog);
  openers.delete(dialog);
  if (opener && opener !== document.body && document.contains(opener)) opener.focus({ preventScroll: true });
}

export const isDialogOpen = (dialog: Element | null): boolean => open.includes(dialog as HTMLDialogElement);
export const anyDialogOpen = (): boolean => open.length > 0;
export const openDialogs = (): HTMLDialogElement[] => [...open];

// Tab goes around inside the dialog, never to the address bar.
export function keepTabInside(dialog: HTMLElement, event: KeyboardEvent): void {
  const all = focusable(dialog);
  event.preventDefault();
  if (!all.length) return;
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = at < 0 ? (event.shiftKey ? all.length - 1 : 0) : (at + (event.shiftKey ? all.length - 1 : 1)) % all.length;
  all[next].focus();
}
