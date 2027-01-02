import { InjectionToken } from '@angular/core';

/** What another screen gives to WaitingComponent to have only the window of one order, over itself and without the list. */
export interface SingleOrder {
  /** The screen whose rules apply: every order, or the inbox. */
  mode: 'all' | 'inbox';
  /** The number people see (noSecuencia). */
  number: string;
  /** The window was closed, or could not be opened, and nothing is being saved any more. */
  closed(): void;
}

export const SINGLE_ORDER = new InjectionToken<SingleOrder>('SINGLE_ORDER');
