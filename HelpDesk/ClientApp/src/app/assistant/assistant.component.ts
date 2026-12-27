import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { LeaveAnswer } from '../services/pending-work.service';
import { HdBadgeComponent } from '../ui/hd-badge.component';
import { HdButtonDirective } from '../ui/hd-button.directive';
import { HdIconComponent } from '../ui/hd-icon.component';
import { AssistantChat } from './assistant-chat.service';
import { AssistantTravel, Place } from './assistant-travel.service';

// The floating chat of the signed-in screens. It follows fixed rules (assistant-rules.ts) and leads to the screens by their links.
@Component({
  selector: 'app-assistant',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant.component.html',
  styleUrls: ['./assistant.component.css'],
  imports: [HdBadgeComponent, HdButtonDirective, HdIconComponent],
  providers: [AssistantChat],
  host: { '(keydown.escape)': 'onEscape($event)' }
})
export class AssistantComponent {
  chat = inject(AssistantChat);
  travel = inject(AssistantTravel);
  private location = inject(Location);

  open = signal(false);
  private fab = viewChild.required<ElementRef<HTMLElement>>('fab');
  private log = viewChild<ElementRef<HTMLElement>>('log');
  private question = viewChild<ElementRef<HTMLInputElement>>('question');

  constructor() {
    // The last thing said is always in view, and the keyboard goes to the question when there is one.
    effect(() => {
      const last = this.chat.entries().at(-1);
      const log = this.log()?.nativeElement;
      if (!log) { return; }
      setTimeout(() => {
        log.scrollTop = log.scrollHeight;
        if (last?.kind === 'question') { log.querySelector<HTMLElement>('.hd-chat-question button')?.focus({ preventScroll: true }); }
      });
    });
    effect(() => this.question()?.nativeElement.focus({ preventScroll: true }));
  }

  show() { this.open.set(true); }

  close() {
    this.open.set(false);
    this.fab().nativeElement.focus({ preventScroll: true });
  }

  // Only the chat closes: the window of the order behind it does not hear the key.
  onEscape(event: Event) {
    if (!this.open()) { return; }
    event.stopPropagation();
    this.close();
  }

  send(event: Event) {
    event.preventDefault();
    const field = this.question()!.nativeElement;
    if (this.chat.busy()) { return; }
    this.chat.ask(field.value);
    field.value = '';
  }

  choose(answer: LeaveAnswer) {
    this.question()?.nativeElement.focus({ preventScroll: true });
    this.chat.choose(answer);
  }

  visit(event: MouseEvent, to: Place) {
    // With a key held it opens in another tab, as any link.
    if (event.ctrlKey || event.metaKey || event.shiftKey) { return; }
    event.preventDefault();
    this.chat.follow(to.link, 'Abrí ' + to.name + '.');
  }

  href(link: string): string { return this.location.prepareExternalUrl(link); }
  readable(link: string): string { return decodeURI(link); }
}
