import { Directive, DoCheck, ElementRef, OnDestroy, Renderer2 } from '@angular/core';
import { AbstractControl, FormControl, NgControl } from '@angular/forms';

// The marks every reactive form shows, written once. It sits on every control of a form (formControlName) and:
//  - marks the label of the field (in its ".form-group") with the attribute data-required while the control is required and editable,
//    so the label gets its "*" from the stylesheet (styles.css), which is the only place that says how it looks;
//  - shows, under the control, why its value is not valid, once the person has touched or changed it.
//
// A field of the standard kind (".form-group.hd-field", ui/README.md) also gets its label tied to the control, the "*" with the hidden word
// "obligatorio" (read aloud), and aria-describedby / aria-invalid for its help and message. Radios are one field: the fieldset and its legend.
// A control opts out with the attribute data-no-hints (the sign-in screen has no labels and says nothing until you submit).
let ids = 0;

@Directive({ selector: '[formControlName]:not([data-no-hints])' })
export class FieldHintsDirective implements DoCheck, OnDestroy {
  private message: HTMLElement = null;
  private shown = '';
  // Of a standard field: its group, what carries the aria attributes, and the ids this directive put in aria-describedby.
  private group: HTMLElement | null = null;
  private target: HTMLElement | null = null;
  private described: string[] = [];

  constructor(private control: NgControl, private element: ElementRef, private renderer: Renderer2) { }

  ngDoCheck() {
    const control = this.control.control;
    if (!control) { return; }
    const host = this.element.nativeElement as HTMLElement;
    const group = host.closest<HTMLElement>('.form-group');
    this.group = group?.classList.contains('hd-field') ? group : null;
    // Of the radios of a standard field, the first one speaks for all.
    const radio = !!this.group && (host as HTMLInputElement).type === 'radio';
    if (radio && this.group!.querySelector('input[type="radio"]') !== host) { return; }
    this.target = radio ? this.group : host;
    this.markRequired(control, group);
    this.showMessage(control);
    if (this.group) { this.describe(); }
  }

  ngOnDestroy() {
    this.removeMessage();
  }

  private markRequired(control: AbstractControl, group: HTMLElement | null) {
    const failsWhenEmpty = control.validator ? control.validator(new FormControl('')) : null;
    const required = !!(failsWhenEmpty && failsWhenEmpty.required) && control.enabled;
    // The mark is on the label of the group (which nothing else rewrites) and is checked on every pass, so it cannot be lost.
    const label = group ? group.querySelector<HTMLElement>(this.group ? ':scope > label, :scope > legend' : ':scope > label') : null;
    if (!label) { return; }
    if (this.group) { this.tie(label, required); }
    if (label.hasAttribute('data-required') === required) { return; }
    if (required) { this.renderer.setAttribute(label, 'data-required', ''); } else { this.renderer.removeAttribute(label, 'data-required'); }
  }

  private tie(label: HTMLElement, required: boolean) {
    const target = this.target!;
    if (label.tagName === 'LEGEND') {
      label.id ||= 'hd-field-' + ++ids;
      this.renderer.setAttribute(target, 'role', 'radiogroup');
      this.renderer.setAttribute(target, 'aria-labelledby', label.id);
    } else if (!(label as HTMLLabelElement).control) {
      target.id ||= 'hd-field-' + ++ids;
      (label as HTMLLabelElement).htmlFor = target.id;
    }
    const marks = label.querySelectorAll(':scope > .hd-mark');
    if (required && !marks.length) {
      // The star is for the eyes and the word for the screen reader.
      this.addMark(label, 'hd-mark', ' *').setAttribute('aria-hidden', 'true');
      this.addMark(label, 'hd-mark sr-only', ' obligatorio');
    } else if (!required) {
      marks.forEach(mark => mark.remove());
    }
  }

  private addMark(label: HTMLElement, classes: string, text: string): HTMLElement {
    const mark = this.renderer.createElement('span') as HTMLElement;
    mark.className = classes;
    mark.textContent = text;
    this.renderer.appendChild(label, mark);
    return mark;
  }

  // Ties the help and the messages under the field to the control, keeping what the template already put there.
  private describe() {
    const target = this.target!;
    const notes = Array.from(this.group!.querySelectorAll<HTMLElement>(':scope > .hd-help, :scope > .hd-error'));
    if (this.message) { notes.push(this.message); }
    const noteIds = notes.map(note => note.id ||= 'hd-field-' + ++ids);
    const current = (target.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id);
    const wanted = [...current.filter(id => !this.described.includes(id) && !noteIds.includes(id)), ...noteIds];
    this.described = noteIds;
    if (wanted.join(' ') !== current.join(' ')) {
      if (wanted.length) { this.renderer.setAttribute(target, 'aria-describedby', wanted.join(' ')); }
      else { this.renderer.removeAttribute(target, 'aria-describedby'); }
    }
    if (!!this.message !== (target.getAttribute('aria-invalid') === 'true')) {
      if (this.message) { this.renderer.setAttribute(target, 'aria-invalid', 'true'); }
      else { this.renderer.removeAttribute(target, 'aria-invalid'); }
    }
  }

  private showMessage(control: AbstractControl) {
    const text = control.enabled && control.invalid && (control.touched || control.dirty) ? FieldHintsDirective.describe(control) : '';
    if (text === this.shown) { return; }
    this.shown = text;
    if (!text) {
      this.removeMessage();
      return;
    }
    if (!this.message) {
      const host = this.element.nativeElement as HTMLElement;
      this.message = this.renderer.createElement('small');
      this.renderer.addClass(this.message, 'field-error');
      // In a standard field it goes last, under the help.
      if (this.group) { this.renderer.appendChild(this.group, this.message); }
      else { this.renderer.insertBefore(host.parentNode, this.message, host.nextSibling); }
    }
    this.message.textContent = text;
  }

  private removeMessage() {
    if (this.message && this.message.parentNode) {
      this.renderer.removeChild(this.message.parentNode, this.message);
    }
    this.message = null;
  }

  // The first rule that fails, in words.
  static describe(control: AbstractControl): string {
    const errors = control.errors || {};
    if (errors.required) { return 'Este campo es obligatorio'; }
    if (errors.maxlength) { return `Máximo ${errors.maxlength.requiredLength} caracteres (lleva ${errors.maxlength.actualLength})`; }
    if (errors.minlength) { return `Mínimo ${errors.minlength.requiredLength} caracteres`; }
    if (errors.min) { return `Debe ser al menos ${errors.min.min}`; }
    return 'Valor no válido';
  }
}
