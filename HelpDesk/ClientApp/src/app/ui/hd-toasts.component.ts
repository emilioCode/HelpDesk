import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HdIconComponent } from './hd-icon.component';
import { ToastService } from './toast.service';

// Where the toasts appear. One per page, in the root of the app.
@Component({
  selector: 'hd-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HdIconComponent],
  template: `
    <div class="hd-toasts" role="status" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="hd-toast" [class.hd-toast-error]="t.tone === 'error'" [class.hd-toast-info]="t.tone === 'info'" [attr.role]="t.tone === 'error' ? 'alert' : null">
          <hd-icon [name]="t.tone === 'success' ? 'check' : t.tone === 'error' ? 'circle-alert' : 'info'" [size]="18"></hd-icon>
          <div class="hd-toast-text"><strong>{{ t.title }}</strong>@if (t.message) {<span>{{ t.message }}</span>}</div>
          <button type="button" class="hd-toast-close" aria-label="Cerrar aviso" (click)="close(t.id, $event)">&times;</button>
        </div>
      }
    </div>`
})
export class HdToastsComponent {
  toasts = inject(ToastService);

  close(id: number, event: Event): void {
    const dialog = (event.target as HTMLElement).closest('dialog');
    this.toasts.dismiss(id);
    // The button goes with the toast: inside a dialog the focus stays in it.
    dialog?.focus();
  }
}
