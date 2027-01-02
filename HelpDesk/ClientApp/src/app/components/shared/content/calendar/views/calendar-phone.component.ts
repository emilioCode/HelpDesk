import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges, viewChild } from '@angular/core';
import { ApiService } from '../../../../../services/api.service';
import { HdButtonDirective } from '../../../../../ui/hd-button.directive';
import { HdDialogComponent } from '../../../../../ui/hd-dialog.component';
import { CalendarEvent } from '../calendar-view.model';

// Temporary: the same declarations as calendar-filters.ts of the calendar base. When this view is mounted, replace this
// block with the import from '../calendar-filters'. The filtering and what is remembered stay with the parent.
export type StatusKey = 'open' | 'progress' | 'done' | 'approved';
export type TypeKey = 'workshop' | 'onsite';
export interface CalendarFilters { technician: string; status: StatusKey | 'all'; type: TypeKey | 'all'; }
const STATUSES: { key: StatusKey, label: string }[] = [
  { key: 'open', label: 'Abierta' }, { key: 'progress', label: 'En proceso' }, { key: 'done', label: 'Completada' }, { key: 'approved', label: 'Aprobada' }
];
const TYPES: { key: TypeKey, label: string }[] = [{ key: 'workshop', label: 'Taller' }, { key: 'onsite', label: 'Domicilio' }];
const noFilters = (): CalendarFilters => ({ technician: 'all', status: 'all', type: 'all' });
// End of the temporary block.

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const INITIALS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));
// Rounded: a day with a clock change does not last 24 hours.
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();
// The server sends the dates as text, whatever the interface says. Without a start, the order sits on its end day.
const momentOf = (e: CalendarEvent) => new Date(e.start ?? e.end!);

export interface PhoneCard { event: CalendarEvent; title: string; sub: string; status: StatusKey; }
export interface PhoneDay { date: Date; initial: string; number: number; label: string; orders: number; selected: boolean; today: boolean; }

// The calendar on the phone: the week as a strip, the agenda of the chosen day and the orders without date.
// It draws what it is given: the parent filters, asks the server and opens the detail.
@Component({
  selector: 'app-calendar-phone',
  templateUrl: './calendar-phone.component.html',
  styleUrl: './calendar-phone.component.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgTemplateOutlet, HdButtonDirective, HdDialogComponent]
})
export class CalendarPhoneComponent implements OnChanges {
  /** Already filtered, the undated and the unassigned ones included. */
  @Input() events: CalendarEvent[] = [];
  /** Monday 00:00 of the visible week. */
  @Input() weekStart: Date = mondayOf(new Date());
  /** The filters in use: a technician who is not in the options counts as 'all' before it gets here. */
  @Input() filters: CalendarFilters = noFilters();
  @Input() technicians: { id: string, name: string }[] = [];
  /** False for a technician, who only sees "Mis órdenes". */
  @Input() showTechnicianFilter = true;

  @Output() eventSelected = new EventEmitter<CalendarEvent>();
  @Output() weekChange = new EventEmitter<Date>();
  @Output() filtersChange = new EventEmitter<CalendarFilters>();

  readonly statuses = STATUSES;
  readonly types = TYPES;

  days: PhoneDay[] = [];
  agenda: PhoneCard[] = [];
  undated: PhoneCard[] = [];
  dayTitle = '';

  private service = inject(ApiService);
  private sheet = viewChild.required(HdDialogComponent);
  private strip = viewChild<ElementRef<HTMLElement>>('strip');
  private today = startOfDay(new Date());
  private selected: Date | null = null;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['events']) this.today = startOfDay(new Date());
    // The chosen day stays while it is in the week; another week starts on today, or on its Monday.
    const inWeek = (date: Date) => sameDay(mondayOf(date), startOfDay(this.weekStart));
    if (!this.selected || !inWeek(this.selected)) this.selected = inWeek(this.today) ? this.today : startOfDay(this.weekStart);
    this.refresh();
  }

  /** The month of a week is the one that has most of its days. */
  get title(): string {
    const middle = addDays(this.weekStart, 3);
    const month = MONTHS[middle.getMonth()];
    return month.charAt(0).toUpperCase() + month.slice(1) + ' ' + middle.getFullYear();
  }

  get activeFilters(): number {
    const { technician, status, type } = this.filters;
    return Number(this.showTechnicianFilter && technician !== 'all') + Number(status !== 'all') + Number(type !== 'all');
  }

  pickDay(date: Date) {
    this.selected = date;
    this.refresh();
  }

  move(step: -1 | 1) {
    this.weekChange.emit(addDays(this.weekStart, 7 * step));
  }

  goToday() {
    this.today = startOfDay(new Date());
    this.pickDay(this.today);
    this.weekChange.emit(mondayOf(this.today));
  }

  /** Left and right choose the day beside the chosen one, inside the week. */
  onStripKey(event: KeyboardEvent, index: number) {
    const to = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? 6 : -1;
    if (to < 0 || to > 6) return;
    event.preventDefault();
    this.pickDay(this.days[to].date);
    this.strip()?.nativeElement.querySelectorAll('button')[to].focus();
  }

  openFilters() {
    this.sheet().open();
  }

  closeFilters() {
    this.sheet().close();
  }

  setFilter(name: keyof CalendarFilters, value: string) {
    this.filtersChange.emit({ ...this.filters, [name]: value });
  }

  clearFilters() {
    this.filtersChange.emit(noFilters());
  }

  private refresh() {
    const dated = this.events.filter(e => e.start || e.end)
      .map(event => ({ event, time: momentOf(event).getTime(), ...this.spanOf(event) }))
      .sort((a, b) => a.time - b.time);
    // Which day of the order that date is, counting from 1; 0 when the order does not cover it.
    const dayOf = (d: { first: Date, days: number }, date: Date) => {
      const k = daysBetween(d.first, date) + 1;
      return k >= 1 && k <= d.days ? k : 0;
    };
    this.days = DAYS.map((name, i) => {
      const date = addDays(this.weekStart, i);
      const orders = dated.filter(d => dayOf(d, date)).length;
      const today = sameDay(date, this.today);
      const count = orders === 0 ? 'sin órdenes' : orders === 1 ? '1 orden' : orders + ' órdenes';
      const label = [name + ' ' + date.getDate() + ' de ' + MONTHS[date.getMonth()], ...(today ? ['hoy'] : []), count].join(', ');
      return { date, initial: INITIALS[i], number: date.getDate(), label, orders, selected: sameDay(date, this.selected!), today };
    });
    const chosen = this.days.find(d => d.selected) ?? this.days[0];
    this.dayTitle = DAYS[(chosen.date.getDay() + 6) % 7] + ' ' + chosen.number + (chosen.today ? ' · hoy' : '');
    this.agenda = dated.filter(d => dayOf(d, chosen.date)).map(d => {
      const open = !d.event.end;
      if (d.days === 1) return this.card(d.event, open ? ['sin terminar'] : []);
      return this.card(d.event, ['Día ' + dayOf(d, chosen.date) + ' de ' + d.days + (open ? ' (sin terminar)' : '')]);
    });
    this.undated = this.events.filter(e => !e.start && !e.end).map(e => this.card(e));
  }

  /** The days an order covers, from its start to its end; an unfinished one reaches today. */
  private spanOf(event: CalendarEvent): { first: Date, days: number } {
    const first = startOfDay(momentOf(event));
    const last = event.end ? startOfDay(new Date(event.end)) : this.today;
    return { first, days: Math.max(1, daysBetween(first, last) + 1) };
  }

  private card(event: CalendarEvent, progress: string[] = []): PhoneCard {
    const ticket: any = event.ticket;
    const status = this.statusOf(ticket);
    const type = TYPES[ticket.tipoSolicitud === this.service.requestTypes.workshop ? 0 : 1].label;
    const technician = (event.user as any)?.nombre ?? 'Sin asignar';
    return {
      event,
      status,
      title: event.customer?.nombre ? 'No.' + ticket.noSecuencia + ' · ' + event.customer.nombre : event.title,
      sub: [STATUSES.find(s => s.key === status)!.label, type, technician, ...progress].join(' · ')
    };
  }

  // Aprobada is a completed order that somebody approved.
  private statusOf(ticket: any): StatusKey {
    switch (ticket.estado) {
      case this.service.ticketStatuses.inProgress: return 'progress';
      case this.service.ticketStatuses.completed: return ticket.aprobadoPor ? 'approved' : 'done';
      default: return 'open';
    }
  }
}
