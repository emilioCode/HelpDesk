import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { HdButtonDirective } from '../../ui/hd-button.directive';
import { HdDialogComponent } from '../../ui/hd-dialog.component';
import { HdSpinnerComponent } from '../../ui/hd-spinner.component';
import { LeaveQuestion } from '../../services/leave-question.service';

// What is told while what is left behind is saved. The question itself is a DialogService.choose (see LeaveQuestion).
@Component({
  selector: 'app-leave-question',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [HdButtonDirective, HdDialogComponent, HdSpinnerComponent],
  template: `
    @if (question.state(); as state) {
      <hd-dialog className="hd-leave" role="alertdialog" [cross]="false" [dismissable]="state.step === 'failed'" (dismissed)="question.close()"
        [title]="state.step === 'waiting' ? 'Guardando…' : 'No se pudo guardar'"
        [text]="state.step === 'waiting' ? 'Espere a que se termine de guardar ' + state.name + '.' : 'Sigue en ' + state.name + '. Revise los datos e inténtelo de nuevo.'">
        @if (state.step === 'waiting') {<hd-spinner size="lg" label="Guardando"></hd-spinner>}
        @if (state.step === 'failed') {<button #understood hdDialogActions hdButton variant="primary" type="button" (click)="question.close()">Entendido</button>}
      </hd-dialog>
    }`
})
export class LeaveQuestionComponent {
  question = inject(LeaveQuestion);
  private window = viewChild(HdDialogComponent);
  private understood = viewChild<unknown, ElementRef<HTMLElement>>('understood', { read: ElementRef });

  constructor() {
    afterRenderEffect(() => {
      const window = this.window();
      const button = this.understood()?.nativeElement;
      window?.open();
      button?.focus();
    });
  }
}
