import { inject, Injectable, signal } from '@angular/core';
import { DialogService } from '../ui/dialog.service';
import type { LeaveAnswer, LeaveVoice } from './pending-work.service';

export interface LeaveState { step: 'waiting' | 'failed'; name: string; }

/** Asks what to do with what is not saved. Escape, or anything else that closes the question, means staying. */
export function askToLeave(dialogs: DialogService, name: string, owner: object): Promise<LeaveAnswer> {
  return dialogs.choose<LeaveAnswer>({
    title: 'Cambios sin guardar',
    message: `Tiene cambios sin guardar en ${name}. ¿Qué desea hacer antes de salir?`,
    className: 'hd-leave',
    owner,
    buttons: [
      { label: 'Quedarme', value: 'stay', variant: 'ghost', focus: true },
      { label: 'Seguir sin guardar', value: 'discard', variant: 'secondary' },
      { label: 'Guardar y seguir', value: 'save', variant: 'primary' }
    ]
  }).then(answer => answer ?? 'stay');
}

/** Asks before throwing away what was typed in a small form inside a screen. True only when the person says to go on without saving. */
export function askToDiscard(dialogs: DialogService, what: string, owner: object): Promise<boolean> {
  return dialogs.choose<'stay' | 'discard'>({
    title: 'Cambios sin guardar',
    message: `Tiene cambios sin guardar en ${what}. ¿Qué desea hacer?`,
    className: 'hd-leave',
    owner,
    buttons: [
      { label: 'Quedarme', value: 'stay', variant: 'ghost', focus: true },
      { label: 'Seguir sin guardar', value: 'discard', variant: 'secondary' }
    ]
  }).then(answer => answer === 'discard');
}

// The question "cambios sin guardar", when the person leaves by the menu, a link or the browser. LeaveQuestionComponent shows
// what happens while it is saved.
@Injectable({ providedIn: 'root' })
export class LeaveQuestion implements LeaveVoice {
  readonly state = signal<LeaveState | null>(null);
  private dialogs = inject(DialogService);

  waiting(name: string) { this.state.set({ step: 'waiting', name }); }
  saved() { this.close(); }
  failed(name: string) { this.state.set({ step: 'failed', name }); }

  ask(name: string): Promise<LeaveAnswer> {
    // Another place was asked for while the question was open: the first one is forgotten.
    this.dialogs.withdraw(this);
    this.close();
    return askToLeave(this.dialogs, name, this);
  }

  close() { this.state.set(null); }
}
