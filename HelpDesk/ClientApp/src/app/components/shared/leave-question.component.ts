import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, viewChild } from '@angular/core';
import { HdButtonDirective } from '../../ui/hd-button.directive';
import { HdSpinnerComponent } from '../../ui/hd-spinner.component';
import { LeaveQuestion } from '../../services/leave-question.service';

// The question before leaving something half done. SweetAlert (service.swal) only has two buttons and this needs three.
@Component({
  selector: 'app-leave-question',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HdButtonDirective, HdSpinnerComponent],
  template: `
    @if (question.state(); as state) {
      <div class="hd-leave-scrim">
        <div class="hd-leave" #box role="alertdialog" aria-modal="true" aria-labelledby="hd-leave-title" aria-describedby="hd-leave-text" tabindex="-1" (keydown)="onKey($event)">
          @switch (state.step) {
            @case ('waiting') {
              <h4 id="hd-leave-title"><hd-spinner label="Guardando"></hd-spinner> Guardando…</h4>
              <p id="hd-leave-text">Espere a que se termine de guardar {{ state.name }}.</p>
            }
            @case ('failed') {
              <h4 id="hd-leave-title">No se pudo guardar</h4>
              <p id="hd-leave-text">Sigue en {{ state.name }}. Revise los datos e inténtelo de nuevo.</p>
              <div class="hd-leave-actions"><button hdButton variant="primary" type="button" (click)="question.close()">Entendido</button></div>
            }
            @default {
              <h4 id="hd-leave-title">Cambios sin guardar</h4>
              <p id="hd-leave-text">Tiene cambios sin guardar en {{ state.name }}. ¿Qué desea hacer antes de salir?</p>
              <div class="hd-leave-actions">
                <button hdButton variant="primary" type="button" (click)="question.answer('save')">Guardar y seguir</button>
                <button hdButton type="button" (click)="question.answer('discard')">Seguir sin guardar</button>
                <button hdButton type="button" (click)="question.answer('stay')">Quedarme</button>
              </div>
            }
          }
        </div>
      </div>
    }`,
  styles: [`
    .hd-leave-scrim { position: fixed; inset: 0; z-index: 1058; display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--scrim); }
    .hd-leave { width: min(460px, 100%); padding: 22px 24px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: var(--radius-lg); box-shadow: 0 24px 64px #0A101C40; outline: none; }
    h4 { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; font-size: 18px; font-weight: 600; }
    p { margin: 0; line-height: 1.5; }
    .hd-leave-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
    @media (max-width: 480px) { .hd-leave-actions .hd-btn { flex: 1 1 100%; min-height: 44px; } }
  `]
})
export class LeaveQuestionComponent {
  question = inject(LeaveQuestion);
  private box = viewChild<ElementRef<HTMLElement>>('box');
  private before: HTMLElement | null = null;

  constructor() {
    // The keyboard goes to the question while it is open, and back to where it was.
    effect(() => {
      const box = this.box()?.nativeElement;
      if (this.question.state() && box) {
        if (!box.contains(document.activeElement)) { this.before = document.activeElement as HTMLElement; }
        setTimeout(() => (box.querySelector<HTMLElement>('button') ?? box).focus());
      } else if (!this.question.state() && this.before) {
        if (document.contains(this.before)) { this.before.focus(); }
        this.before = null;
      }
    });
  }

  onKey(event: KeyboardEvent) {
    const step = this.question.state()?.step;
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (step === 'ask') { this.question.answer('stay'); }
      if (step === 'failed') { this.question.close(); }
    }
    if (event.key === 'Tab') {
      // The rest of the page is behind the question.
      const buttons = Array.from(this.box()!.nativeElement.querySelectorAll('button'));
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      event.preventDefault();
      buttons[(at + (event.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus();
    }
  }
}
