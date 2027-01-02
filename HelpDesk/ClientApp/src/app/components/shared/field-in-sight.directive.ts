import { AfterViewInit, Directive, ElementRef, inject, OnDestroy, OnInit } from '@angular/core';

// Room for the outline of the focus.
const MARGIN = 4;

// Brings the field of a window whole between its head and its foot: label, control, help and message, and above the first field of a
// section its title too when both fit. It moves only what it must, and nothing for what is already whole.
export function keepInSight(control: Element | null): void {
  const body = control?.closest<HTMLElement>('.hd-dialog-body');
  const group = control?.closest<HTMLElement>('.form-group');
  if (!body || !group) return;
  const view = body.getBoundingClientRect();
  const field = group.getBoundingClientRect();
  const section = group.closest('.hd-section');
  const title = section?.querySelector('.form-group') === group ? section.querySelector(':scope > h3') : null;
  let top = title ? title.getBoundingClientRect().top : field.top;
  if (field.bottom - top > view.height - 2 * MARGIN) top = field.top;
  const above = top - view.top - MARGIN;
  const below = field.bottom - view.bottom + MARGIN;
  // Below the foot it comes up only as far as its start stays in sight.
  const by = above < 0 ? above : below > 0 ? Math.min(below, above) : 0;
  if (by) body.scrollTop += by;
}

// On something that appears in a window as a field is changed (a notice under it): if it came up below the foot, it is brought up.
@Directive({ selector: '[hdBroughtInSight]' })
export class BroughtInSightDirective implements AfterViewInit {
  private element: HTMLElement = inject(ElementRef).nativeElement;

  ngAfterViewInit(): void {
    // Once it has its height.
    setTimeout(() => {
      const body = this.element.closest<HTMLElement>('.hd-dialog-body');
      if (!body) return;
      const below = this.element.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + MARGIN;
      if (below > MARGIN) body.scrollTop += below;
    });
  }
}

// On the form of a window. A browser that takes the focus somewhere only makes sure of the control, or of part of it, and a press moves
// nothing: so a field reached with Tab or pressed is brought whole, and again when the keyboard of a phone makes the window shorter.
@Directive({
  selector: 'form[hdFieldInSight]',
  host: { '(keyup)': 'onKey($event)', '(click)': 'onClick($event)', '(change)': 'onChange($event)', '(window:resize)': 'onResize()' }
})
export class FieldInSightDirective implements OnInit, OnDestroy {
  private form: HTMLElement = inject(ElementRef).nativeElement;
  private view: VisualViewport | null | undefined;
  // After the windows have taken their new height (page-behaviors.ts).
  onResize = () => { setTimeout(() => { if (this.form.contains(document.activeElement)) keepInSight(document.activeElement); }); };

  ngOnInit(): void {
    this.view = window.visualViewport;
    this.view?.addEventListener('resize', this.onResize);
  }

  ngOnDestroy(): void { this.view?.removeEventListener('resize', this.onResize); }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Tab') keepInSight(event.target as Element);
  }

  // Once the press is over, so what is pressed does not move from under it. A list is left to its choice: moving would close it.
  onClick(event: Event): void {
    const control = event.target as Element;
    if (control.matches('input, textarea')) keepInSight(control);
  }

  onChange(event: Event): void {
    const control = event.target as Element;
    if (control.matches('select')) keepInSight(control);
  }
}
