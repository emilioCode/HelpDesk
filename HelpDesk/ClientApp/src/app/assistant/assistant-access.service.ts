import { inject, Injectable, signal } from '@angular/core';
import { ApiService } from '../services/api.service';
import { ToastService } from '../ui/toast.service';

export const ASSISTANT_OFF = 'El asistente fue desactivado por el administrador';

// Whether the company of the signed-in person has the assistant. It is asked when the application loads and again when the server says it
// changed or the connection that would have said so is back (SessionService). While it is not known there is no chat.
@Injectable({ providedIn: 'root' })
export class AssistantAccess {
  private service = inject(ApiService);
  private toast = inject(ToastService);

  readonly on = signal(false);
  /** The chat is open: the chat says so. */
  readonly chatOpen = signal(false);

  // Answers may arrive in another order than they were asked: one older than what is shown is dropped.
  private asked = 0;
  private applied = 0;

  ask(): void {
    const user = this.service.getUser()?.id;
    if (!user) { return; }
    const question = ++this.asked;
    this.service.get('Business/Assistant').subscribe((answer: any) => {
      // Nothing for somebody who has signed out meanwhile.
      if (question < this.applied || this.service.getUser()?.id !== user) { return; }
      this.applied = question;
      this.set(answer?.asistenteHabilitado === true);
    }, () => { /* what is shown stays: a failure says nothing about the company */ });
  }

  private set(on: boolean): void {
    if (!on && this.on() && this.chatOpen()) { this.toast.stay(ASSISTANT_OFF, '', 'info'); }
    this.on.set(on);
  }
}
