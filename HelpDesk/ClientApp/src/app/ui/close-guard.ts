// A window with something to lose says so before the person closes it: every way a person has of closing (the × and "Volver",
// data-dismiss="modal", Escape, a press outside, the back gesture) goes through requestClose(). What the code closes (hideModal,
// close(), a navigation) does not ask: PendingWork already covers leaving the screen.

/** True to close. false, null or undefined (a question withdrawn) keep the window. */
export type CanClose = () => boolean | Promise<boolean | null | undefined>;

const guards = new WeakMap<Element, CanClose>();
const asking = new WeakSet<Element>();

export function setCloseGuard(window_: Element, guard: CanClose): void { guards.set(window_, guard); }

export function requestClose(window_: Element, close: () => void): void {
  const guard = guards.get(window_);
  if (!guard) { close(); return; }
  // Asked already: one question, one answer.
  if (asking.has(window_)) return;
  const answer = guard();
  if (typeof answer === 'boolean') {
    if (answer) close();
    return;
  }
  asking.add(window_);
  const done = () => asking.delete(window_);
  answer.then(yes => { done(); if (yes === true) close(); }, done);
}
