// The <dialog> elements that are open, the one on top last. The browser draws them above everything else and makes the rest of the page
// inert; this adds what is wanted on top of that: where the focus starts, giving it back when the dialog closes, and keeping Tab inside.

const open: HTMLDialogElement[] = [];
const openers = new Map<HTMLDialogElement, HTMLElement | null>();

const DATE_PARTS = /^(date|time|datetime-local|month)$/;
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function focusable(dialog: HTMLElement): HTMLElement[] {
  const all = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(e => !e.matches(':disabled') && !e.closest('[hidden]') && shows(e));
  // As the browser does: a group of radios is one stop, the chosen one (or the first).
  return all.filter(e => !isRadio(e) || e === stopOf(e, all));
}

// Hidden by the styles (the "Volver" of a wide screen): focus() would do nothing and Tab would stick there. jsdom has no layout.
const shows = (e: HTMLElement) => e.checkVisibility?.({ visibilityProperty: true }) ?? true;
const isRadio = (e: Element): e is HTMLInputElement => e instanceof HTMLInputElement && e.type === 'radio' && !!e.name;

function stopOf(radio: HTMLInputElement, all: HTMLElement[]): HTMLElement {
  const group = all.filter((e): e is HTMLInputElement => isRadio(e) && e.name === radio.name && e.form === radio.form);
  return group.find(e => e.checked) ?? group[0];
}

// A modal <dialog> makes the rest of the page inert, so a toast left outside would lie dimmed behind it, out of reach. While one is
// open, the toasts live inside the one on top; a comment keeps their place.
let place: Comment | null = null;

function placeToasts(): void {
  if (place && !place.isConnected) place = null;
  const toasts = document.querySelector<HTMLElement>('hd-toasts');
  if (!toasts) return;
  const top = open[open.length - 1];
  if (top) {
    if (!place) { place = document.createComment('hd-toasts'); toasts.before(place); }
    top.appendChild(toasts);
  } else if (place) {
    place.replaceWith(toasts);
    place = null;
  }
}

export function openDialog(dialog: HTMLDialogElement): void {
  if (open.includes(dialog)) return;
  openers.set(dialog, document.activeElement as HTMLElement | null);
  open.push(dialog);
  // Without showModal (jsdom, the tests) the dialog is only shown.
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? focusable(dialog)[0] ?? dialog).focus({ preventScroll: true });
  // After choosing where to start: the × of a toast is not it.
  placeToasts();
}

// The browser closed a dialog that has to ask first: it is shown again, without starting over.
export function showAgain(dialog: HTMLDialogElement): void {
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

export function closeDialog(dialog: HTMLDialogElement): void {
  const at = open.indexOf(dialog);
  if (at < 0) return;
  open.splice(at, 1);
  placeToasts();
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
export function keepTabInside(dialog: HTMLElement, event: KeyboardEvent, beside: HTMLElement[] = []): void {
  // In the order of the page, so Tab also reaches what stays in use beside a window (the menu, the assistant, the toasts).
  const roots = [dialog, ...beside].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  const all = roots.flatMap(focusable);
  const at = all.indexOf(document.activeElement as HTMLElement);
  // A date or time field has parts of its own that the browser walks with Tab: the step is only taken here at an edge.
  const to = all[at + (event.shiftKey ? -1 : 1)];
  if (at >= 0 && DATE_PARTS.test((all[at] as HTMLInputElement).type) && to && dialog.contains(all[at]) && dialog.contains(to)) return;
  event.preventDefault();
  if (!all.length) return;
  const next = at < 0 ? (event.shiftKey ? all.length - 1 : 0) : (at + (event.shiftKey ? all.length - 1 : 1)) % all.length;
  all[next].focus();
}
