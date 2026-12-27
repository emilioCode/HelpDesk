import { Injectable, signal } from '@angular/core';
import type { LeaveAnswer, LeaveVoice } from './pending-work.service';

export interface LeaveState { step: 'waiting' | 'ask' | 'failed'; name: string; }

// What the window "cambios sin guardar" shows (LeaveQuestionComponent), when the person leaves by the menu, a link or the browser.
@Injectable({ providedIn: 'root' })
export class LeaveQuestion implements LeaveVoice {
  readonly state = signal<LeaveState | null>(null);
  private resolve: ((answer: LeaveAnswer) => void) | null = null;

  waiting(name: string) { this.state.set({ step: 'waiting', name }); }
  saved() { this.close(); }
  failed(name: string) { this.state.set({ step: 'failed', name }); }

  ask(name: string): Promise<LeaveAnswer> {
    // Another place was asked for while the question was open: the first one is forgotten.
    this.resolve?.('stay');
    this.state.set({ step: 'ask', name });
    return new Promise(resolve => this.resolve = resolve);
  }

  answer(answer: LeaveAnswer) {
    const resolve = this.resolve;
    this.resolve = null;
    this.close();
    resolve?.(answer);
  }

  close() { this.state.set(null); }
}
