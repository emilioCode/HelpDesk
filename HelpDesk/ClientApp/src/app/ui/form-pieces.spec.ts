import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FieldHintsDirective } from '../components/shared/field-hints.directive';
import { press, reply, typeIn } from '../testing/screen-testing';
import { CanClose, requestClose } from './close-guard';
import { DialogService } from './dialog.service';
import { HdDialogComponent } from './hd-dialog.component';
import { HdPhotoFieldComponent } from './hd-photo-field.component';
import { HdToastsComponent } from './hd-toasts.component';
import { focusable, openDialogs } from './native-dialog';
import { hideModal, hideOpenModals, installPageBehaviors, isModalOpen } from './page-behaviors';
import { ToastService } from './toast.service';

@Component({
  imports: [ReactiveFormsModule, FieldHintsDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <form [formGroup]="form">
      <div class="form-group hd-field" id="g-nombre"><label>Nombre</label>
        <input class="form-control" formControlName="nombre">@if (help()) {<small class="hd-help">Como en la cédula.</small>}</div>
      <div class="form-group hd-field" id="g-correo"><label for="correo">Correo</label>
        <input id="correo" type="email" class="form-control" formControlName="correo" aria-describedby="fuera"><small class="hd-help" id="correo-help">Opcional.</small></div>
      <fieldset class="form-group hd-field" id="g-tipo"><legend>Tipo</legend>
        <div class="hd-options-list">
          @for (type of ['Taller', 'Domicilio']; track type) {<label class="hd-option"><input type="radio" name="tipo" formControlName="tipo" [value]="type" [attr.data-value]="type" (change)="changes.push(type)"><span>{{ type }}</span></label>}
        </div></fieldset>
      <div class="form-group hd-field hd-switch-row" id="g-on"><input type="checkbox" role="switch" class="hd-switch" id="on" formControlName="on"><label for="on">Asistente</label></div>
      <div class="form-group" id="g-old"><label>Vieja:</label><input formControlName="vieja"></div>
    </form>`
})
class Fields {
  help = signal(false);
  changes: string[] = [];
  form = new FormGroup({
    nombre: new FormControl('', Validators.required),
    correo: new FormControl('', Validators.maxLength(3)),
    tipo: new FormControl('', Validators.required),
    on: new FormControl(false, Validators.requiredTrue),
    vieja: new FormControl('', [Validators.required, Validators.maxLength(3)])
  });
}

function fields() {
  const fixture = TestBed.createComponent(Fields);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => element.querySelector<T>(selector)!;
  return { fixture, element, get, form: fixture.componentInstance.form, host: fixture.componentInstance, detect: () => fixture.detectChanges() };
}

const described = (e: HTMLElement) => (e.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id)
  .map(id => document.getElementById(id)?.textContent ?? id);

describe('standard fields', () => {
  afterEach(() => { TestBed.resetTestingModule(); document.body.innerHTML = ''; });

  it('ties the label to the control and marks a required one with "*" and the word "obligatorio"', () => {
    const s = fields();
    const input = s.get<HTMLInputElement>('#g-nombre input'), label = s.get<HTMLLabelElement>('#g-nombre label');
    expect(label.control).toBe(input);
    expect(label.textContent).toBe('Nombre * obligatorio');
    expect(label.querySelector('.hd-mark')!.getAttribute('aria-hidden')).toBe('true');
    expect(label.querySelector('.sr-only')!.textContent).toBe(' obligatorio');
    expect(s.get<HTMLLabelElement>('#g-correo label').control!.id).toBe('correo');
    expect(s.get('#g-correo label').textContent).toBe('Correo');
    s.form.controls.nombre.disable(); s.detect();
    expect(label.textContent).toBe('Nombre');
    s.form.controls.nombre.enable(); s.detect(); s.detect();
    expect(label.querySelectorAll('.hd-mark').length).toBe(2);
  });

  it('describes the control with its help and its message, keeping what the template had, and says when it is wrong', () => {
    const s = fields();
    const input = s.get('#g-correo input');
    expect(described(input)).toEqual(['fuera', 'Opcional.']);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    typeIn(s, '#correo', 'demasiado');
    expect(described(input)).toEqual(['fuera', 'Opcional.', 'Máximo 3 caracteres (lleva 9)']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    typeIn(s, '#correo', 'ab');
    expect(described(input)).toEqual(['fuera', 'Opcional.']);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
  });

  it('puts the message under the help, and follows a help that appears and goes', () => {
    const s = fields();
    const input = s.get('#g-nombre input');
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    s.host.help.set(true); s.detect(); s.detect();
    expect(described(input)).toEqual(['Como en la cédula.']);
    s.form.controls.nombre.markAsTouched(); s.detect();
    expect(s.get('#g-nombre').lastElementChild!.textContent).toBe('Este campo es obligatorio');
    s.host.help.set(false); s.form.controls.nombre.setValue('Ana'); s.detect(); s.detect();
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('treats the radios as one field: the legend names the group and carries the mark and the message', () => {
    const s = fields();
    const group = s.get('#g-tipo'), legend = s.get('#g-tipo legend');
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(group.getAttribute('aria-labelledby')).toBe(legend.id);
    expect(legend.textContent).toBe('Tipo * obligatorio');
    s.form.controls.tipo.markAsTouched(); s.detect();
    expect(group.querySelectorAll('.field-error').length).toBe(1);
    expect(group.getAttribute('aria-invalid')).toBe('true');
    expect(described(group)).toEqual(['Este campo es obligatorio']);
    s.get<HTMLInputElement>('input[data-value="Domicilio"]').click(); s.detect();
    expect(s.form.controls.tipo.value).toBe('Domicilio');
    expect(s.host.changes).toEqual(['Domicilio']);
    expect(group.querySelector('.field-error')).toBeNull();
    s.form.controls.tipo.disable(); s.detect();
    expect(Array.from(group.querySelectorAll('input')).every(i => i.disabled)).toBe(true);
    expect(legend.textContent).toBe('Tipo');
  });

  it('works on a switch, and leaves the older fields as they were', () => {
    const s = fields();
    const input = s.get<HTMLInputElement>('#on');
    input.click(); s.detect();
    expect(s.form.controls.on.value).toBe(true);
    input.click(); s.detect();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const old = s.get('#g-old input');
    typeIn(s, '#g-old input', 'largo');
    expect(s.get('#g-old label').textContent).toBe('Vieja:');
    expect(s.get<HTMLLabelElement>('#g-old label').htmlFor).toBe('');
    expect(old.hasAttribute('aria-describedby') || old.hasAttribute('aria-invalid') || old.hasAttribute('id')).toBe(false);
    expect(old.nextElementSibling!.textContent).toBe('Máximo 3 caracteres (lleva 5)');
  });

  it('counts a group of radios as one stop of Tab, and skips what the styles hide', () => {
    const s = fields();
    const radios = () => focusable(s.element).filter(e => (e as HTMLInputElement).type === 'radio').map(e => e.getAttribute('data-value'));
    expect(radios()).toEqual(['Taller']);
    s.form.controls.tipo.setValue('Domicilio'); s.detect();
    expect(radios()).toEqual(['Domicilio']);
    const first = s.get<HTMLInputElement>('#g-nombre input');
    first.checkVisibility = () => false;
    expect(focusable(s.element)).not.toContain(first);
  });
});

@Component({
  imports: [HdDialogComponent, HdToastsComponent],
  template: `
    <hd-toasts></hd-toasts>
    <button type="button" class="opener" data-toggle="modal" data-target="#win">Abrir</button>
    <div data-menu></div>
    <hd-dialog dialogId="win" format="panel" title="Nuevo cliente" [overPage]="overPage()" [canClose]="canClose" [dismissOnBackdrop]="true"
      (dismissed)="log.push('dismissed')" (hdhidden)="log.push('hidden')">
      <span hdWindowSubtitle>Los campos con * son obligatorios</span>
      <button hdWindowActions type="button" class="more">Más</button>
      <input class="first">
      <button hdDialogActions type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal">Cancelar</button>
      <button hdDialogActions type="button" class="hd-btn hd-btn-primary">Crear cliente</button>
    </hd-dialog>
    <hd-dialog dialogId="sheet" format="sheet" size="lg" title="Editar parte"><input></hd-dialog>
    <div data-assistant></div>`
})
class Windows {
  overPage = signal(false);
  log: string[] = [];
  answer: ReturnType<CanClose> = true;
  asked = 0;
  canClose: CanClose = () => { this.asked++; return this.answer; };
}

const wait = () => new Promise(resolve => setTimeout(resolve));
const key = (name: string, over: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...over });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};

function windows(overPage: boolean) {
  const fixture = TestBed.createComponent(Windows);
  fixture.componentInstance.overPage.set(overPage);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => element.querySelector<T>(selector)!;
  const s = { element, detect: () => fixture.detectChanges() };
  // The side menu and the assistant of the application, which page-behaviors knows by their tags.
  for (const [at, tag, html] of [['[data-menu]', 'app-menu', '<a href="#">Menú</a>'], ['[data-assistant]', 'app-assistant', '<button type="button">Asistente</button>']]) {
    const piece = document.createElement(tag);
    piece.innerHTML = html;
    element.querySelector(at)!.replaceWith(piece);
  }
  const win = get<HTMLDialogElement>('#win');
  const opener = get('.opener');
  const open = () => { opener.focus(); opener.click(); fixture.detectChanges(); };
  return { ...s, fixture, get, win, opener, open, host: fixture.componentInstance, isOpen: () => isModalOpen(win) };
}

describe('windows of a format', () => {
  beforeAll(() => installPageBehaviors());
  afterEach(async () => {
    hideOpenModals();
    TestBed.resetTestingModule();
    await new Promise(resolve => setTimeout(resolve, 170));
    document.body.innerHTML = '';
  });

  for (const overPage of [false, true]) {
    describe(overPage ? 'over the page (.modal)' : 'on a <dialog>', () => {
      it('has the classes of its format, a "Volver", a heading and its actions', () => {
        const s = windows(overPage);
        expect(s.win.tagName).toBe(overPage ? 'DIV' : 'DIALOG');
        for (const c of ['hd-win', 'hd-win-panel']) expect(s.win.classList).toContain(c);
        expect(s.win.querySelector('.hd-win-back')!.getAttribute('aria-label')).toBe('Volver');
        expect(s.win.querySelector('.hd-dialog-heading')!.textContent).toContain('Los campos con * son obligatorios');
        expect(s.win.querySelector('.hd-dialog-head .more')).not.toBeNull();
        expect(document.getElementById(s.win.getAttribute('aria-labelledby')!)!.textContent).toBe('Nuevo cliente');
        const sheet = s.get('#sheet');
        for (const c of ['hd-win-sheet', 'hd-win-lg']) expect(sheet.classList).toContain(c);
        expect(sheet.querySelector('.hd-win-back')).toBeNull();
      });

      it('asks canClose on every way a person closes it, and only true closes', async () => {
        const s = windows(overPage);
        s.host.answer = false;
        s.open();
        const ways = [
          () => press(s, '#win .hd-dialog-cross'), () => press(s, '#win .hd-win-back'), () => press(s, '#win [data-dismiss="modal"]'),
          () => { s.win.focus(); key('Escape'); }, () => s.win.click(),
          ...(overPage ? [] : [() => s.win.dispatchEvent(new Event('cancel', { cancelable: true })),
            () => { s.win.removeAttribute('open'); s.win.dispatchEvent(new Event('close')); }])
        ];
        ways.forEach((way, i) => { way(); expect(s.host.asked).toBe(i + 1); expect(s.isOpen()).toBe(true); });
        if (!overPage) expect(s.win.hasAttribute('open')).toBe(true);
        expect(s.host.log).toEqual([]);
        s.host.answer = true;
        press(s, '#win .hd-win-back');
        expect(s.isOpen()).toBe(false);
        expect(s.host.log).toEqual(['hidden', 'dismissed']);
      });

      it('waits for an answer that takes its time, and asks only once', async () => {
        const s = windows(overPage);
        s.open();
        const ask = () => TestBed.inject(DialogService).confirm({ title: 'Cambios sin guardar', action: 'Salir' });
        s.host.answer = ask();
        press(s, '#win .hd-dialog-cross');
        press(s, '#win .hd-dialog-cross');
        expect(s.host.asked).toBe(1);
        await reply('Cancelar'); await wait();
        expect(s.isOpen()).toBe(true);
        s.host.answer = ask();
        press(s, '#win [data-dismiss="modal"]');
        await reply('Salir'); await wait();
        expect(s.isOpen()).toBe(false);
      });

      it('does not act on an answer that arrives after the code closed it', async () => {
        const s = windows(overPage);
        let answer: (yes: boolean) => void = () => { };
        s.host.answer = new Promise<boolean>(resolve => answer = resolve);
        s.open();
        press(s, '#win .hd-dialog-cross');
        hideModal(s.win);
        answer(true); await wait();
        expect(s.host.log).toEqual(['hidden']);
      });

      it('closes with Escape and gives the focus back; the code closes without asking', async () => {
        const s = windows(overPage);
        s.open();
        expect(s.win.contains(document.activeElement)).toBe(true);
        s.get('#win .first').focus();
        expect(key('Escape').defaultPrevented).toBe(true);
        expect(s.isOpen()).toBe(false);
        await new Promise(resolve => setTimeout(resolve, 170));
        expect(document.activeElement).toBe(s.opener);
        const component = s.fixture.debugElement.children.map(c => c.componentInstance).find(c => c instanceof HdDialogComponent) as HdDialogComponent;
        const asked = s.host.asked;
        component.open(); expect(s.isOpen()).toBe(true);
        component.close(); expect(s.isOpen()).toBe(false);
        expect(s.host.asked).toBe(asked);
      });
    });
  }

  it('over the page, keeps Tab in the window and what stays in use beside it', () => {
    const s = windows(true);
    s.open();
    const seen = () => { key('Tab'); return (document.activeElement as HTMLElement).textContent!.trim() || document.activeElement!.className; };
    s.get('#win [data-dismiss="modal"]').focus();
    expect([seen(), seen()]).toEqual(['Crear cliente', 'Asistente']);
    expect(seen()).toBe('hd-win-back');
    key('Tab', { shiftKey: true });
    expect(document.activeElement!.textContent).toBe('Asistente');
    // Where the window leaves the side menu in sight, the menu is part of the round.
    s.win.getBoundingClientRect = () => ({ left: 248 }) as DOMRect;
    s.get('app-menu a').focus();
    expect(seen()).toBe('hd-win-back');
  });

  it('leaves Tab to the browser between the parts of a date, except at an edge of the window', () => {
    const s = windows(true);
    s.open();
    const date = s.get<HTMLInputElement>('#win .first');
    date.type = 'date'; date.focus();
    expect(key('Tab').defaultPrevented).toBe(false);
    expect(key('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
    s.win.querySelector('.hd-dialog-foot')!.appendChild(date); date.focus();
    for (const button of Array.from(s.win.querySelectorAll('.hd-dialog-foot button'))) s.win.querySelector('.hd-dialog-body')!.appendChild(button);
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement!.textContent).toBe('Asistente');
  });

  it('over the page, leaves Tab to a dialog on top and to the older windows', () => {
    const s = windows(true);
    const older = document.body.appendChild(document.createElement('div'));
    older.className = 'modal';
    s.open();
    TestBed.inject(DialogService).confirm({ title: 't', action: 'A' });
    key('Tab'); expect(openDialogs().at(-1)!.contains(document.activeElement)).toBe(true);
    hideOpenModals();
    s.opener.setAttribute('data-target', '#older'); older.id = 'older';
    s.open();
    expect(key('Tab').defaultPrevented).toBe(false);
  });

  it('starts where a window of a format says, not where a dialog inside it does', () => {
    const s = windows(true);
    const body = s.win.querySelector('.hd-dialog-body')!;
    body.insertAdjacentHTML('afterbegin', '<dialog><button data-autofocus>dentro</button></dialog>');
    s.open();
    expect(document.activeElement).toBe(s.win);
    hideModal(s.win);
    body.insertAdjacentHTML('beforeend', '<input class="here" data-autofocus>');
    s.open();
    expect(document.activeElement!.className).toBe('here');
  });

  it('puts a window opened over another above it, under the assistant', () => {
    const s = windows(true);
    const under = document.body.appendChild(document.createElement('div'));
    under.className = 'modal'; under.id = 'under';
    s.opener.setAttribute('data-target', '#under'); s.open();
    s.opener.setAttribute('data-target', '#win'); s.open();
    expect(s.win.style.zIndex).toBe('1052');
    expect(Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop')).at(-1)!.style.zIndex).toBe('1051');
    hideOpenModals();
    s.open();
    expect(s.win.style.zIndex).toBe('');
  });

  it('moves the toasts into the dialog on top and puts them back, keeping the focus when one is closed', () => {
    const s = windows(false);
    const toasts = s.get('hd-toasts');
    s.open();
    expect(toasts.parentElement).toBe(s.win);
    expect(s.win.contains(document.activeElement)).toBe(true);
    TestBed.inject(DialogService).confirm({ title: 't', action: 'A' });
    expect(toasts.parentElement).toBe(openDialogs().at(-1));
    hideModal(openDialogs().at(-1)!);
    expect(toasts.parentElement).toBe(s.win);
    TestBed.inject(ToastService).stay('No se pudo guardar'); s.detect();
    const close = toasts.querySelector<HTMLElement>('.hd-toast-close')!;
    close.focus(); close.click(); s.detect();
    expect(TestBed.inject(ToastService).toasts()).toEqual([]);
    expect(document.activeElement).toBe(s.win);
    hideModal(s.win);
    expect(toasts.parentElement).toBe(s.element);
    expect(toasts.nextElementSibling).toBe(s.opener);
    // Outside a dialog, closing a toast moves the focus nowhere.
    TestBed.inject(ToastService).stay('Otro'); s.detect();
    press(s, '.hd-toast-close');
    expect(TestBed.inject(ToastService).toasts()).toEqual([]);
  });

  it('ends above the keyboard of the phone', () => {
    const view = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', view);
    try {
      installPageBehaviors();
      const covered = () => document.documentElement.style.getPropertyValue('--hd-keyboard');
      view.dispatchEvent(new Event('resize'));
      expect(covered()).toBe('300px');
      view.scale = 2; view.dispatchEvent(new Event('scroll'));
      expect(covered()).toBe('0px');
      view.scale = 1; view.height = window.innerHeight; view.dispatchEvent(new Event('resize'));
      expect(covered()).toBe('0px');
      vi.stubGlobal('visualViewport', null);
      view.dispatchEvent(new Event('resize'));
      expect(covered()).toBe('0px');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a window without a guard closes at once', () => {
    let closed = false;
    requestClose(document.createElement('div'), () => closed = true);
    expect(closed).toBe(true);
  });
});

describe('photo field', () => {
  afterEach(() => { TestBed.resetTestingModule(); document.body.innerHTML = ''; });

  function photo() {
    const fixture = TestBed.createComponent(HdPhotoFieldComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput('name', ' ana pérez gil ');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, detect: () => fixture.detectChanges(), set: (name: string, value: unknown) => { fixture.componentRef.setInput(name, value); fixture.detectChanges(); } };
  }

  it('shows the initials, asks for a file and tells which', () => {
    const s = photo();
    expect(s.element.querySelector('.hd-photo-preview')!.textContent).toBe('AP');
    expect(s.element.querySelector('.hd-photo-remove')).toBeNull();
    const file = s.element.querySelector<HTMLInputElement>('input[type="file"]')!;
    const click = vi.spyOn(file, 'click').mockImplementation(() => { });
    press(s, 'Cambiar foto');
    expect(click).toHaveBeenCalled();
    const picked: unknown[] = [];
    s.fixture.componentInstance.picked.subscribe(files => picked.push(files));
    file.dispatchEvent(new Event('change'));
    expect(picked).toEqual([]);
    const files = [new File(['x'], 'foto.png')];
    Object.defineProperty(file, 'files', { value: files });
    file.dispatchEvent(new Event('change'));
    expect(picked).toEqual([files]);
    s.set('name', null);
    expect(s.element.querySelector('.hd-photo-preview')!.textContent).toBe('');
  });

  it('shows the photo, takes it away keeping the focus, and can be disabled', () => {
    const s = photo();
    s.set('src', 'data:image/png;base64,abc');
    expect(s.element.querySelector('img')!.getAttribute('alt')).toBe('Foto');
    let removed = 0;
    s.fixture.componentInstance.removed.subscribe(() => removed++);
    press(s, 'Quitar');
    expect(removed).toBe(1);
    expect(document.activeElement!.textContent!.trim()).toBe('Cambiar foto');
    s.set('disabled', true);
    expect(s.element.querySelector<HTMLButtonElement>('.hd-photo-change')!.disabled).toBe(true);
    expect(s.element.querySelector('.hd-photo-remove')).toBeNull();
  });
});
