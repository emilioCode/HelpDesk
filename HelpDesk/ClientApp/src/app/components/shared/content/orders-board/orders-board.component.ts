import { DatePipe } from '@angular/common';
import { AfterViewChecked, ChangeDetectionStrategy, ChangeDetectorRef, Component, DoCheck, ElementRef, EventEmitter, inject, Input, OnDestroy, OnInit, Output, viewChild } from '@angular/core';
import { FilterPipe } from '../../../../pipes/filter.pipe';
import { ApiService } from '../../../../services/api.service';
import { dateOnly } from '../../../../services/date-only';
import { PendingWork } from '../../../../services/pending-work.service';
import { DialogService } from '../../../../ui/dialog.service';
import { HdBadgeComponent } from '../../../../ui/hd-badge.component';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { isModalOpen } from '../../../../ui/page-behaviors';
import { orderBadge, OrderStage, orderStage } from '../ticket-shared/orders';
import { BOARD_COLUMNS } from './board-columns';

// How many cards a column draws at a time; the rest are one button away.
export const COLUMN_PAGE = 50;
// The window of an order fades before it gives the focus back.
const AFTER_WINDOW_MS = 200;

interface Column { key: OrderStage; title: string; action: string; total: number; cards: any[]; }
// The control of the board that has (or had) the focus: which order, which control and where it was.
interface Held { id: string; control: string; column: OrderStage; index: number; }

// The orders as columns, one for each state. It reads the list of the orders screen (which the real-time notices keep up to date), and
// assigns or approves from a card with the same questions and the same calls as the window of the order. It never touches that window:
// what is sent is a copy of the listed order.
@Component({
  selector: 'app-orders-board',
  templateUrl: './orders-board.component.html',
  styleUrl: './orders-board.component.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [DatePipe, HdBadgeComponent, HdButtonDirective, HdDialogComponent]
})
export class OrdersBoardComponent implements OnInit, DoCheck, AfterViewChecked, OnDestroy {
  /** Every order of the screen, before searching. Not there until the server answers. */
  @Input() tickets: any[] | undefined;
  @Input() search = '';
  @Input() failed = false;
  // A function and not an output: what was saved reaches the screen also when the person went back to the list meanwhile.
  @Input() saved: (id: number, changes: object) => void = () => { };
  @Output() openOrder = new EventEmitter<any>();
  @Output() retry = new EventEmitter<void>();

  readonly types: { label: string, value: string }[];
  type = '';
  columns: Column[] = [];
  users: any[] | null = null;
  usersFailed = false;
  /** The order whose technician is being chosen. */
  choosing: any = null;
  chosen = '';
  /** The name of the order being saved, for whoever tries to leave meanwhile. */
  get sending(): string | null {
    const [number] = this.saving.values();
    return number === undefined ? null : 'la orden No. ' + number;
  }

  private dialogs = inject(DialogService);
  private pending = inject(PendingWork);
  private changes = inject(ChangeDetectorRef);
  private board = viewChild<ElementRef<HTMLElement>>('board');
  private chooser = viewChild.required(HdDialogComponent);

  // Orders with a question open or a call on its way: a second press does nothing.
  private busy = new Set<number>();
  private saving = new Map<number, string>();
  private limits: Partial<Record<OrderStage, number>> = {};
  private found: { from: any[], search: string, list: any[] } | null = null;
  private held: Held | null = null;
  // The control of the board that had the focus when the cards were about to be drawn again.
  private had: Element | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  private filter = new FilterPipe();

  constructor(public service: ApiService) {
    this.types = [
      { label: 'Todas', value: '' },
      { label: 'Taller', value: service.requestTypes.workshop },
      { label: 'Domicilio', value: service.requestTypes.onSite }
    ];
  }

  /** Assigning and approving need the moderator level, in the window and on the server. */
  get canAct(): boolean { return this.service.getLevel(this.service.getUser().acceso) > 1; }

  ngOnInit() {
    document.addEventListener('pointerdown', this.pointed);
    this.loadUsers();
  }

  ngOnDestroy() {
    this.destroyed = true;
    document.removeEventListener('pointerdown', this.pointed);
    clearTimeout(this.timer);
    this.dialogs.withdraw(this);
  }

  ngDoCheck() {
    const active = document.activeElement;
    this.had = active && this.board()?.nativeElement.contains(active) ? active : null;
    const shown = this.matching().filter(o => !this.type || o.tipoSolicitud === this.type);
    const byColumn = shown.map(order => ({ order, key: orderStage(order, this.service) }));
    this.columns = BOARD_COLUMNS.map(column => {
      const all = byColumn.filter(x => x.key === column.key).map(x => x.order);
      return { ...column, total: all.length, cards: all.slice(0, this.limit(column.key)) };
    });
  }

  // A refresh that moves or removes the card with the focus leaves the focus on nothing. Only then: while the person is moving the focus
  // it is on nothing for a moment too, and taking it back there would hold them on the card.
  ngAfterViewChecked() {
    if (this.had && document.activeElement !== this.had) { this.restoreFocus(); }
  }

  badge(order: any) { return orderBadge(order, this.service); }
  day(value: string) { return dateOnly(value); }
  isSaving(order: any): boolean { return this.saving.has(order.id); }

  technician(order: any): string {
    // A completed order can be waiting for approval with nobody assigned to it.
    if (!(order.idUsuario > 0)) { return 'Sin técnico asignado'; }
    return (this.users || []).find(u => u.id == order.idUsuario)?.cuentaUsuario ?? 'Técnico asignado';
  }

  /** The people of the company of the order: the server refuses anybody else. */
  get technicians(): any[] {
    return (this.users || []).filter(u => u.idEmpresa == this.choosing?.idEmpresa);
  }

  countLabel(column: Column): string {
    return column.title + ': ' + column.total + (column.total === 1 ? ' orden' : ' órdenes');
  }

  showMore(column: Column) {
    // The button may go away: the focus then moves to the first card that appears.
    this.held = { id: '', control: 'more', column: column.key, index: column.cards.length };
    this.limits[column.key] = this.limit(column.key) + COLUMN_PAGE;
  }

  more(column: Column): number { return Math.min(COLUMN_PAGE, column.total - column.cards.length); }

  loadUsers() {
    this.usersFailed = false;
    this.service.get('User/' + this.service.getUser().id + '/*').subscribe(
      (res: any[]) => this.users = res || [],
      (error: any) => { this.usersFailed = true; this.service.handleHttpError(error); });
  }

  // ---- Assign ----
  assign(order: any) {
    if (!this.canAct || this.busy.has(order.id)) { return; }
    this.busy.add(order.id);
    this.choosing = order;
    this.chosen = '';
    // Somebody may have been added since the board was opened.
    this.loadUsers();
    this.changes.detectChanges();
    this.chooser().open();
  }

  cancelChoice() {
    if (!this.choosing) { return; }
    this.busy.delete(this.choosing.id);
    this.choosing = null;
    this.chooser().close();
    this.windowClosed();
  }

  async confirmChoice() {
    const order = this.choosing;
    const technician = this.chosen;
    if (!order || !technician) { return; }
    this.choosing = null;
    this.chooser().close();
    const yes = await this.dialogs.confirm({
      title: 'Asignar la orden No. ' + order.noSecuencia, message: this.service.messages.confirmAssignTicket, action: 'Asignar orden', owner: this
    });
    this.send(order, yes, 'unassigned', 'USUARIO', { idUsuario: technician }, { idUsuario: Number(technician) });
  }

  // ---- Approve ----
  async approve(order: any) {
    if (!this.canAct || this.busy.has(order.id)) { return; }
    this.busy.add(order.id);
    const yes = await this.dialogs.confirm({
      title: 'Completar la orden No. ' + order.noSecuencia, message: this.service.messages.confirmCompleteTicket, action: 'Confirmar completado', owner: this
    });
    const approvedBy = { aprobadoPor: this.service.getUser().id };
    this.send(order, yes, 'toApprove', 'APROBAR', approvedBy, approvedBy);
  }

  // The call of the window of the order, with what the window would send: the order as it is listed now, the days without a time.
  private send(asked: any, yes: boolean | null | undefined, column: OrderStage, option: string, chosen: object, result: object) {
    const order = this.listed(asked.id);
    // The card may have moved while the question was open, and the question gives the focus back to where it was.
    this.windowClosed();
    if (yes !== true) { this.busy.delete(asked.id); return; }
    // A notice may have changed it while the question was open.
    if (!order || orderStage(order, this.service) !== column) {
      this.busy.delete(asked.id);
      this.service.notify('Orden sin cambios', 'La orden No. ' + asked.noSecuencia + ' cambió mientras respondía. No se hizo ningún cambio.', 'info');
      return;
    }
    const body = { ...order, fechaInicio: dateOnly(order.fechaInicio), fechaTermino: dateOnly(order.fechaTermino), ...chosen };
    const done = () => { this.busy.delete(order.id); this.saving.delete(order.id); };
    this.saving.set(order.id, order.noSecuencia);
    this.pending.saving<any>(this.service.post('Ticket/EDIT/' + option, body)).subscribe(res => {
      done();
      if (String(res.code) !== '1') { this.service.notify(res.title, res.message, res.icon); return; }
      this.saved(order.id, result);
    }, error => {
      done();
      this.failedToSave(error);
    });
  }

  private failedToSave(error: any) {
    this.service.handleHttpError(error);
    // An answer with no message and no status the application words by itself would otherwise say nothing.
    const status = error?.status;
    if (!error?.error?.errors && status !== 0 && status !== 401 && status !== 403 && !(status >= 500)) {
      this.service.notify(this.service.messages.titleError, this.service.messages.requestNotCompleted, 'error');
    }
  }

  private listed(id: number): any { return (this.tickets || []).find(t => t.id === id); }

  private limit(key: OrderStage): number { return this.limits[key] ?? COLUMN_PAGE; }

  private matching(): any[] {
    if (!this.tickets) { return []; }
    if (this.found?.from !== this.tickets || this.found.search !== this.search) {
      this.found = { from: this.tickets, search: this.search, list: this.filter.transform(this.tickets, this.search) };
    }
    return this.found.list;
  }

  // ---- The focus ----
  focused(event: Event) {
    const control = (event.target as HTMLElement).closest<HTMLElement>('[data-control]');
    if (!control) { return; }
    const column = control.closest<HTMLElement>('[data-column]')!.dataset['column'] as OrderStage;
    const card = control.closest<HTMLElement>('[data-order]');
    const cards = this.columns.find(c => c.key === column)!.cards;
    const id = card?.dataset['order'] ?? '';
    const index = card ? cards.findIndex(o => String(o.id) === id) : cards.length;
    this.held = { id, control: control.dataset['control']!, column, index };
  }

  // Leaving for another part of the screen forgets the card. A window over the board does not: it gives the focus back.
  left(event: FocusEvent) {
    const to = event.relatedTarget as HTMLElement | null;
    if (to && !this.board()!.nativeElement.contains(to) && !to.closest('.modal, dialog')) { this.held = null; }
  }

  private pointed = (event: Event) => {
    const target = event.target as HTMLElement;
    if (!this.board()?.nativeElement.contains(target) && !target.closest('.modal, dialog')) { this.held = null; }
  };

  /** A window over the board was closed: the card it was opened from may not be where it was. */
  windowClosed() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.restoreFocus(), AFTER_WINDOW_MS);
  }

  private restoreFocus() {
    const board = this.board()?.nativeElement;
    const held = this.held;
    if (this.destroyed || !held || !board || !this.lost()) { return; }
    const card = held.id ? board.querySelector<HTMLElement>(`[data-order="${held.id}"]`) : null;
    if (card) {
      const same = card.closest<HTMLElement>('[data-column]')!.dataset['column'] === held.column;
      const control = card.querySelector<HTMLElement>(`[data-control="${held.control}"]`) ?? card.querySelector<HTMLElement>('[data-control]')!;
      // Where it was, the column stays as the person scrolled it; in another column it has to come into view.
      control.focus({ preventScroll: same });
      return;
    }
    // It is gone: the card that took its place, the one before it, or the column itself.
    const column = board.querySelector<HTMLElement>(`[data-column="${held.column}"]`)!;
    const cards = column.querySelectorAll<HTMLElement>('[data-order]');
    const next = cards[Math.min(held.index, cards.length - 1)];
    (next ? next.querySelector<HTMLElement>('[data-control]')! : column).focus();
  }

  private lost(): boolean {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) { return true; }
    const window = active.closest<HTMLElement>('.modal');
    return !!window && !isModalOpen(window);
  }
}
