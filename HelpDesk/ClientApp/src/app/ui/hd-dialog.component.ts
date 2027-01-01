import { NgTemplateOutlet } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, Component, computed, ElementRef, input, OnDestroy, output, viewChild } from '@angular/core';
import { CanClose, requestClose, setCloseGuard } from './close-guard';
import { HdIconComponent } from './hd-icon.component';
import { closeDialog, isDialogOpen, keepTabInside, openDialog, showAgain } from './native-dialog';
import { hideModal, isModalOpen, showModal } from './page-behaviors';

let ids = 0;

// A window over the page, on the native <dialog>. Any element with data-toggle="modal" data-target="#<dialogId>" opens it (see
// page-behaviors.ts), an element inside with data-dismiss="modal" closes it, and so does Escape.
//   <hd-dialog dialogId="terms" title="Términos y condiciones" size="lg"> ...body... </hd-dialog>
// The buttons of its foot are the elements marked hdDialogActions; closeLabel adds one that only closes.
// format picks how it looks at each width (ui/README.md):
//   panel  the whole screen on the phone, a panel at the side on the desktop (size="lg" is wider)
//   wide   the whole screen on the phone, a large window on the desktop
//   sheet  a sheet at the bottom on the phone, a small dialog on the desktop
// overPage draws it as a window of the page (.modal, page-behaviors.ts) instead of a modal <dialog>: the side menu and the assistant
// stay in use. canClose is asked before the person closes it.
@Component({
  selector: 'hd-dialog',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgTemplateOutlet, HdIconComponent],
  host: { style: 'display: contents' },
  template: `
    <ng-template #box>
      <div class="hd-dialog-box">
        <div class="hd-dialog-head">
          @if (fullOnPhone()) {<button type="button" class="hd-win-back" aria-label="Volver" (click)="dismiss()"><hd-icon name="chevron-left" [size]="22"></hd-icon></button>}
          @if (tone(); as tone) {<span class="hd-dialog-icon" [class]="'hd-dialog-icon hd-dialog-' + tone" aria-hidden="true">{{ icons[tone] }}</span>}
          <div class="hd-dialog-heading">
            <h2 class="hd-dialog-title" [id]="titleId">{{ title() }}</h2>
            @if (text()) {<p class="hd-dialog-text" [id]="textId">{{ text() }}</p>}
            <ng-content select="[hdWindowSubtitle]"></ng-content>
          </div>
          <ng-content select="[hdWindowActions]"></ng-content>
          @if (cross()) {<button type="button" class="hd-dialog-cross" aria-label="Cerrar" (click)="dismiss()"><span aria-hidden="true">&times;</span></button>}
        </div>
        <div class="hd-dialog-body"><ng-content></ng-content></div>
        <div class="hd-dialog-foot">
          <ng-content select="[hdDialogActions]"></ng-content>
          @if (closeLabel()) {<button type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal">{{ closeLabel() }}</button>}
        </div>
      </div>
    </ng-template>
    @if (overPage()) {
      <div #dialog class="modal fade" [class]="'modal fade ' + classes()" [id]="dialogId()" tabindex="-1" data-backdrop="static" data-keyboard="false"
        [attr.role]="role()" [attr.aria-labelledby]="titleId" [attr.aria-describedby]="text() ? textId : null"
        (keydown)="onKey($event)" (click)="onClick($event)" (hdhidden)="hdhidden.emit()">
        <ng-container *ngTemplateOutlet="box"></ng-container>
      </div>
    } @else {
      <dialog #dialog class="hd-dialog" [class]="'hd-dialog ' + classes()" [class.hd-dialog-lg]="size() === 'lg'" [id]="dialogId()" tabindex="-1"
        [attr.role]="role()" aria-modal="true" [attr.aria-labelledby]="titleId" [attr.aria-describedby]="text() ? textId : null"
        (keydown)="onKey($event)" (cancel)="onCancel($event)" (close)="onNativeClose()" (click)="onClick($event)" (hdhidden)="hdhidden.emit()">
        <ng-container *ngTemplateOutlet="box"></ng-container>
      </dialog>
    }`
})
export class HdDialogComponent implements AfterViewInit, OnDestroy {
  // "id" would also set it on the host, so the name is dialogId.
  dialogId = input('');
  title = input('');
  text = input('');
  tone = input<'info' | 'question' | 'warn' | 'danger' | null>(null);
  role = input<'dialog' | 'alertdialog'>('dialog');
  size = input<'md' | 'lg'>('md');
  format = input<'dialog' | 'panel' | 'wide' | 'sheet'>('dialog');
  overPage = input(false);
  canClose = input<CanClose | null>(null);
  className = input('');
  closeLabel = input('');
  cross = input(true);
  dismissable = input(true);
  dismissOnBackdrop = input(false);
  /** Closed by Escape, by the cross, by "Volver" or by a press outside: without choosing any button. */
  dismissed = output<void>();
  /** Closed, whatever closed it (the event of the same name of the windows of page-behaviors). */
  hdhidden = output<void>();

  fullOnPhone = computed(() => this.format() === 'panel' || this.format() === 'wide');
  classes = computed(() => {
    const format = this.format();
    const own = format === 'dialog' ? '' : 'hd-win hd-win-' + format + (this.size() === 'lg' ? ' hd-win-lg' : '');
    return (this.className() + ' ' + own).trim();
  });

  readonly icons = { info: 'i', question: '?', warn: '!', danger: '!' };
  readonly titleId = 'hd-dialog-title-' + ++ids;
  readonly textId = 'hd-dialog-text-' + ids;

  private element = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  /** The window: a <dialog>, or a div with overPage. */
  get dialog(): HTMLDialogElement { return this.element().nativeElement; }

  ngAfterViewInit(): void { setCloseGuard(this.dialog, () => this.canClose()?.() ?? true); }

  open(): void {
    if (this.overPage()) showModal(this.dialog, document.activeElement as HTMLElement | null);
    else openDialog(this.dialog);
  }

  close(): void {
    if (this.overPage()) hideModal(this.dialog);
    else closeDialog(this.dialog);
  }

  dismiss(): void {
    if (!this.dismissable()) return;
    const window_ = this.dialog;
    requestClose(window_, () => {
      // The answer to canClose can arrive after something else closed it.
      if (this.canClose() && !(this.overPage() ? isModalOpen(window_) : isDialogOpen(window_))) return;
      this.close();
      this.dismissed.emit();
    });
  }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Only this dialog: nothing under it hears the key.
      event.preventDefault();
      event.stopPropagation();
      this.dismiss();
    } else if (event.key === 'Tab' && !this.overPage()) {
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
    if (this.canClose() && isDialogOpen(wanted)) {
      showAgain(wanted);
      this.dismiss();
      return;
    }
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
