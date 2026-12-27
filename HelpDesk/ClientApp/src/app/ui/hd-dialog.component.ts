import { ChangeDetectionStrategy, Component, ElementRef, input, OnDestroy, output, viewChild } from '@angular/core';
import { closeDialog, keepTabInside, openDialog } from './native-dialog';

let ids = 0;

// A window over the page, on the native <dialog>. Any element with data-toggle="modal" data-target="#<dialogId>" opens it (see
// page-behaviors.ts), an element inside with data-dismiss="modal" closes it, and so does Escape.
//   <hd-dialog dialogId="terms" title="Términos y condiciones" size="lg"> ...body... </hd-dialog>
// The buttons of its foot are the elements marked hdDialogActions; closeLabel adds one that only closes.
@Component({
  selector: 'hd-dialog',
  changeDetection: ChangeDetectionStrategy.Eager,
  host: { style: 'display: contents' },
  template: `
    <dialog #dialog class="hd-dialog" [class]="'hd-dialog ' + className()" [class.hd-dialog-lg]="size() === 'lg'" [id]="dialogId()" tabindex="-1"
      [attr.role]="role()" aria-modal="true" [attr.aria-labelledby]="titleId" [attr.aria-describedby]="text() ? textId : null"
      (keydown)="onKey($event)" (cancel)="onCancel($event)" (close)="onNativeClose()" (click)="onClick($event)">
      <div class="hd-dialog-box">
        <div class="hd-dialog-head">
          @if (tone(); as tone) {<span class="hd-dialog-icon" [class]="'hd-dialog-icon hd-dialog-' + tone" aria-hidden="true">{{ icons[tone] }}</span>}
          <div class="hd-dialog-heading">
            <h2 class="hd-dialog-title" [id]="titleId">{{ title() }}</h2>
            @if (text()) {<p class="hd-dialog-text" [id]="textId">{{ text() }}</p>}
          </div>
          @if (cross()) {<button type="button" class="hd-dialog-cross" aria-label="Cerrar" (click)="dismiss()"><span aria-hidden="true">&times;</span></button>}
        </div>
        <div class="hd-dialog-body"><ng-content></ng-content></div>
        <div class="hd-dialog-foot">
          <ng-content select="[hdDialogActions]"></ng-content>
          @if (closeLabel()) {<button type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal">{{ closeLabel() }}</button>}
        </div>
      </div>
    </dialog>`
})
export class HdDialogComponent implements OnDestroy {
  // "id" would also set it on the host, so the name is dialogId.
  dialogId = input('');
  title = input('');
  text = input('');
  tone = input<'info' | 'question' | 'warn' | 'danger' | null>(null);
  role = input<'dialog' | 'alertdialog'>('dialog');
  size = input<'md' | 'lg'>('md');
  className = input('');
  closeLabel = input('');
  cross = input(true);
  dismissable = input(true);
  dismissOnBackdrop = input(false);
  /** Closed by Escape, by the cross or by a press outside: without choosing any button. */
  dismissed = output<void>();

  readonly icons = { info: 'i', question: '?', warn: '!', danger: '!' };
  readonly titleId = 'hd-dialog-title-' + ++ids;
  readonly textId = 'hd-dialog-text-' + ids;

  private element = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  get dialog(): HTMLDialogElement { return this.element().nativeElement; }

  open(): void { openDialog(this.dialog); }
  close(): void { closeDialog(this.dialog); }

  dismiss(): void {
    if (!this.dismissable()) return;
    this.close();
    this.dismissed.emit();
  }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Only this dialog: nothing under it hears the key.
      event.preventDefault();
      event.stopPropagation();
      this.dismiss();
    } else if (event.key === 'Tab') {
      keepTabInside(this.dialog, event);
    } else if (event.key === 'Enter' && event.repeat) {
      // Enter held down on what opened the dialog does not answer it.
      event.preventDefault();
    }
  }

  // The browser asks to close by other means than the key (the back gesture of a phone, for example).
  onCancel(event: Event): void {
    if (event.target !== this.dialog) return;
    event.preventDefault();
    this.dismiss();
  }

  // The browser closed it without asking.
  onNativeClose(): void {
    if (this.dialog.open) return;
    const wanted = this.dialog;
    closeDialog(wanted);
    if (this.dismissable()) this.dismissed.emit();
    else openDialog(wanted);
  }

  // A press on the dimmed area lands on the dialog element itself; the box covers the rest.
  onClick(event: Event): void {
    if (event.target === this.dialog && this.dismissOnBackdrop()) this.dismiss();
  }

  ngOnDestroy(): void { this.close(); }
}
