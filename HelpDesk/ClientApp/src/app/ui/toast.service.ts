import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info';
export interface Toast { id: number; tone: ToastTone; title: string; message: string; }

// Notices that do not stop the work. A success ("saved", "link copied") fades by itself; an error or a piece of information stays until
// the person closes it. What the person must decide on is a dialog (DialogService).
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private next = 1;

  show(title: string, message = '', milliseconds = 4500): void {
    const id = this.add('success', title, message);
    if (milliseconds > 0) { setTimeout(() => this.dismiss(id), milliseconds); }
  }

  stay(title: string, message = '', tone: ToastTone = 'error'): void { this.add(tone, title, message); }

  dismiss(id: number): void {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }

  /** Forgets what stays: it belongs to the person whose session has ended. */
  clearStaying(): void {
    this.toasts.update(list => list.filter(t => t.tone === 'success'));
  }

  private add(tone: ToastTone, title: string, message: string): number {
    const id = this.next++;
    this.toasts.update(list => {
      // The same notice again (several calls failing alike) takes the place of the one on show. Three of each kind at most.
      const others = list.filter(t => tone === 'success' || t.tone !== tone || t.title !== title || t.message !== message);
      const kind = (t: Toast) => t.tone === 'success';
      const same = others.filter(t => kind(t) === (tone === 'success')).slice(-2);
      return [...others.filter(t => kind(t) !== (tone === 'success') || same.includes(t)), { id, tone, title, message }];
    });
    return id;
  }
}
