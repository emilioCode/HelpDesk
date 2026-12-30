import { ApplicationRef, ChangeDetectionStrategy, Component, ComponentRef, createComponent, EnvironmentInjector, inject, Injectable, input, OnDestroy, output, viewChild } from '@angular/core';
import { HdDialogComponent } from './hd-dialog.component';

export interface DialogButton<T = unknown> { label: string; value: T; variant: 'primary' | 'secondary' | 'ghost' | 'danger'; focus?: boolean; }

interface Common {
  title: string;
  message?: string;
  tone?: 'info' | 'question' | 'warn' | 'danger';
  /** The screen that asks; withdraw(owner) takes its questions back. */
  owner?: object;
  className?: string;
}

// The window the service opens: a title, a text (always shown as text, never as HTML) and the buttons.
@Component({
  selector: 'hd-question',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [HdDialogComponent],
  template: `
    <hd-dialog [title]="title()" [text]="message()" [tone]="tone()" [role]="role()" [className]="className()" [cross]="false" (dismissed)="answer.emit(null)">
      @for (button of buttons(); track button.label) {
        <button hdDialogActions type="button" [class]="'hd-btn hd-btn-' + button.variant" [attr.data-autofocus]="button.focus ? '' : null"
          (click)="answer.emit(button)">{{ button.label }}</button>
      }
    </hd-dialog>`
})
export class HdQuestionComponent {
  title = input('');
  message = input('');
  tone = input<Common['tone'] | null>(null);
  role = input<'dialog' | 'alertdialog'>('dialog');
  className = input('');
  buttons = input<DialogButton[]>([]);
  answer = output<DialogButton | null>();
  dialog = viewChild.required(HdDialogComponent);
}

interface Pending { key: string; question: boolean; owner?: object; end: (value: unknown) => void; }

// The questions and notices that stop the work until the person answers.
// Every promise resolves once: with what was chosen; null when the person closed the dialog without choosing (Escape); and undefined
// when the application took it back (the screen is gone) or the same dialog was already open. Only a chosen value may perform anything.
@Injectable({ providedIn: 'root' })
export class DialogService implements OnDestroy {
  private app = inject(ApplicationRef);
  private injector = inject(EnvironmentInjector);
  private pending: Pending[] = [];

  get isOpen(): boolean { return this.pending.length > 0; }

  /** Something the person must read before going on. True when the button was pressed. */
  alert(options: Common & { button?: string, passing?: boolean }): Promise<boolean | null | undefined> {
    return this.show(options, [{ label: options.button ?? 'Aceptar', value: true, variant: 'primary', focus: true }], 'alertdialog', !!options.passing);
  }

  /** Yes or no. The button names the action; a destructive one is red and the focus starts on "Cancelar". */
  confirm(options: Common & { action: string; cancel?: string; destructive?: boolean }): Promise<boolean | null | undefined> {
    const destructive = !!options.destructive;
    return this.show({ tone: destructive ? 'danger' : 'question', ...options }, [
      { label: options.cancel ?? 'Cancelar', value: false, variant: 'secondary', focus: destructive },
      { label: options.action, value: true, variant: destructive ? 'danger' : 'primary', focus: !destructive }
    ], destructive ? 'alertdialog' : 'dialog', true);
  }

  /** One of several ways. The buttons are shown in the order given. */
  choose<T>(options: Common & { buttons: DialogButton<T>[] }): Promise<T | null | undefined> {
    return this.show({ tone: 'warn', ...options }, options.buttons, 'alertdialog', true);
  }

  /** Takes back the questions (and the passing notices): all of them, or those of one screen. Nothing they asked about is done. */
  withdraw(owner?: object): void {
    this.pending.filter(p => p.question && (!owner || p.owner === owner)).forEach(p => p.end(undefined));
  }

  ngOnDestroy(): void { [...this.pending].forEach(p => p.end(undefined)); }

  private show<T>(options: Common, buttons: DialogButton<T>[], role: 'dialog' | 'alertdialog', question: boolean): Promise<T | null | undefined> {
    const key = JSON.stringify([options.title, options.message, buttons.map(b => b.label)]);
    // Asked twice (a double click, several calls failing alike): one window, and one answer that acts.
    if (this.pending.some(p => p.key === key)) return Promise.resolve(undefined);

    const window: ComponentRef<HdQuestionComponent> = createComponent(HdQuestionComponent, { environmentInjector: this.injector });
    const inputs = { title: options.title, message: options.message ?? '', tone: options.tone ?? 'info', role, className: options.className ?? '', buttons };
    Object.entries(inputs).forEach(([name, value]) => window.setInput(name, value));
    document.body.appendChild(window.location.nativeElement);
    this.app.attachView(window.hostView);
    window.changeDetectorRef.detectChanges();

    return new Promise(resolve => {
      const entry: Pending = {
        key, question, owner: options.owner,
        end: value => {
          if (!this.pending.includes(entry)) return;
          this.pending.splice(this.pending.indexOf(entry), 1);
          window.instance.dialog().close();
          this.app.detachView(window.hostView);
          window.destroy();
          window.location.nativeElement.remove();
          resolve(value as T | null | undefined);
        }
      };
      this.pending.push(entry);
      window.instance.answer.subscribe(button => entry.end(button ? button.value : null));
      window.instance.dialog().open();
    });
  }
}
