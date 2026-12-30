import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, OnDestroy, viewChild } from '@angular/core';
import { HdBadgeComponent } from '../ui/hd-badge.component';
import { HdButtonDirective } from '../ui/hd-button.directive';
import { HdIconComponent } from '../ui/hd-icon.component';
import { AssistantAccess } from './assistant-access.service';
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
export class AssistantComponent implements OnDestroy {
  chat = inject(AssistantChat);
  travel = inject(AssistantTravel);
  private location = inject(Location);

  // Kept where the one who switches the assistant off can see it.
  open = inject(AssistantAccess).chatOpen;
  private fab = viewChild.required<ElementRef<HTMLElement>>('fab');
  private log = viewChild<ElementRef<HTMLElement>>('log');
  private question = viewChild<ElementRef<HTMLInputElement>>('question');

  constructor() {
    // The last thing said is always in view.
    effect(() => {
      this.chat.entries();
      const log = this.log()?.nativeElement;
      if (!log) { return; }
      setTimeout(() => log.scrollTop = log.scrollHeight);
    });
    effect(() => this.question()?.nativeElement.focus({ preventScroll: true }));
  }

  ngOnDestroy() { this.open.set(false); }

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

  visit(event: MouseEvent, to: Place) {
    // With a key held it opens in another tab, as any link.
    if (event.ctrlKey || event.metaKey || event.shiftKey) { return; }
    event.preventDefault();
    this.chat.follow(to.link, 'Abrí ' + to.name + '.');
  }

  href(link: string): string { return this.location.prepareExternalUrl(link); }
  readable(link: string): string { return decodeURI(link); }
}
