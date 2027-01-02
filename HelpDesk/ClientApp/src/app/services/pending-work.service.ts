import { inject, Injectable, OnDestroy } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';
import { LeaveQuestion } from './leave-question.service';
import { Tracker } from './tracker';

// What a screen has open and could be lost: an order in its window, the form of a customer...
export interface OpenWork {
  /** How it is called in a sentence: "la orden No. 5". */
  name(): string;
  /** Whether something the person wrote or chose is not on the server. */
  unsaved(): boolean;
  /** Saves it the way the screen does. False when it was not saved: the screen has already said why. */
  save(): Promise<boolean>;
  /** Forgets what is not saved. */
  drop(): void;
  /** True when following that address leaves the work as it is. */
  keeps(to: string): boolean;
  /** The link that opens the same thing again, if there is one. */
  address?(): string | null;
  /** Takes back what it is asking: the person is going somewhere else without having answered. */
  interrupt?(): void;
}

export type LeaveAnswer = 'save' | 'discard' | 'stay';

// Who talks to the person about it: the window of the screens (LeaveQuestion) or the chat of the assistant.
export interface LeaveVoice {
  waiting(name: string): void;
  saved(name: string): void;
  failed(name: string): void;
  ask(name: string): Promise<LeaveAnswer>;
}

// The work in progress of the screen that is open. Nobody takes the person to another place without asking here first.
@Injectable({ providedIn: 'root' })
export class PendingWork implements OnDestroy {
  private open: OpenWork | null = null;
  private saves = new Tracker();

  constructor() { window.addEventListener('beforeunload', this.beforeUnload); }
  ngOnDestroy() { window.removeEventListener('beforeunload', this.beforeUnload); }

  /** The screen says what it has open; the function it receives takes it back when the screen goes away. */
  register(work: OpenWork): () => void {
    this.open = work;
    return () => { if (this.open === work) { this.open = null; } };
  }

  get work(): OpenWork | null { return this.open; }

  /** A call that saves something of the screen. The server accepts with the code "1". */
  saving<T>(call: Observable<T>): Observable<T> {
    return this.saves.track(call, (answer: any) => answer?.code === undefined || String(answer.code) === '1');
  }

  /** Runs what saves and waits for it. False when nothing was sent (something is missing) or the server refused it. */
  async sent(action: () => unknown): Promise<boolean> {
    const before = this.saves.started;
    action();
    return this.saves.started !== before && this.saves.settled();
  }

  get busy(): boolean { return this.saves.busy; }

  /** When nothing is being saved: at once, or when what is on its way has ended, well or not. */
  settled(): Promise<boolean> { return this.saves.settled(); }

  get atRisk(): boolean { return this.busy || !!this.open?.unsaved(); }

  wouldLose(to: string): boolean { return !!this.open && !this.open.keeps(to) && this.atRisk; }

  /** Waits for what is being saved and asks about what is not. True when the person can go. */
  async leave(voice: LeaveVoice): Promise<boolean> {
    const work = this.open;
    const name = work ? work.name() : 'la pantalla';
    if (this.busy) {
      voice.waiting(name);
      if (!await this.saves.settled()) { voice.failed(name); return false; }
      voice.saved(name);
    }
    if (!work?.unsaved()) { return true; }

    const answer = await voice.ask(name);
    if (answer === 'stay') { return false; }
    if (answer === 'discard') { work.drop(); return true; }
    voice.waiting(name);
    const good = await work.save();
    good ? voice.saved(name) : voice.failed(name);
    return good;
  }

  // Closing the tab or loading another address: the browser only allows its own question.
  private beforeUnload = (event: BeforeUnloadEvent) => {
    if (this.atRisk) { event.preventDefault(); event.returnValue = true; }
  };
}

// For the screens with something to lose: the menu, the links and the back button of the browser pass through here.
export const leaveGuard: CanDeactivateFn<unknown> = (_screen, _route, _state, next) => {
  const pending = inject(PendingWork);
  // Without a session there is nothing to save any more.
  if (!inject(ApiService).getUser()) { return true; }
  if (pending.work && !pending.work.keeps(next.url)) { pending.work.interrupt?.(); }
  if (!pending.wouldLose(next.url)) { return true; }
  return pending.leave(inject(LeaveQuestion));
};
