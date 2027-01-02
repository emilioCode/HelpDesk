import { ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output } from '@angular/core';
import { ApiService } from '../../../../../services/api.service';
import { HdTone } from '../../../../../ui/hd-badge.component';
import { HdButtonDirective } from '../../../../../ui/hd-button.directive';
import { orderBadge } from '../../ticket-shared/orders';
import { CalendarEvent } from '../calendar-view.model';

interface Card { event: CalendarEvent; label: string; sub: string; status: string; tone: string; pending: boolean; }
interface Row { key: string; name: string; unassigned: boolean; count: number; highlight: boolean; cells: Card[][]; }
interface Day { title: string; today: boolean; }

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WORK_DAYS = 5;
const WEEK_DAYS = 7;
const UNASSIGNED = 'unassigned';
const TONES: Record<HdTone, { css: string, status: string }> = {
  open: { css: 'hd-ev-open', status: 'Abierta' },
  prog: { css: 'hd-ev-progress', status: 'En proceso' },
  done: { css: 'hd-ev-done', status: 'Completada' },
  appr: { css: 'hd-ev-approved', status: 'Aprobada' }
};

// A day as a number, so that days compare and subtract without hours or time zones. Only the day of a text is read (see date-only.ts).
function dayNumber(value: Date | string | null | undefined): number | null {
  if (!value) { return null; }
  if (typeof value === 'string') {
    const [year, month, day] = value.split('T')[0].split('-').map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  }
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000;
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// The week of the technicians: one row for each one and one for the orders with no technician, Monday to Friday. An order with a start and
// an end is on every day between them; one that is not finished is only on its start day. What the grid cannot hold (no date, or only on
// the weekend) is listed under it. The rows come from the events received, so a technician with none of them has no row.
@Component({
  selector: 'app-calendar-technicians',
  templateUrl: './calendar-technicians.component.html',
  styleUrl: './calendar-technicians.component.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [HdButtonDirective]
})
export class CalendarTechniciansComponent implements OnChanges {
  /** Already filtered, including the ones with no date or no technician. */
  @Input() events: CalendarEvent[] = [];
  /** Monday 00:00 of the visible week. */
  @Input() weekStart: Date;
  @Output() eventSelected = new EventEmitter<CalendarEvent>();
  @Output() weekChange = new EventEmitter<Date>();

  title = '';
  days: Day[] = [];
  rows: Row[] = [];
  outside: Card[] = [];

  private service = inject(ApiService);

  ngOnChanges() {
    const monday = dayNumber(this.weekStart);
    const today = dayNumber(new Date());
    this.title = this.weekTitle();
    this.days = Array.from({ length: WORK_DAYS }, (_, i) => {
      const date = addDays(this.weekStart, i);
      return { title: DAY_NAMES[date.getDay()] + ' ' + date.getDate(), today: dayNumber(date) === today };
    });

    const rows = new Map<string, Row>();
    const row = (key: string, name: string) => {
      if (!rows.has(key)) {
        rows.set(key, { key, name, unassigned: key === UNASSIGNED, count: 0, highlight: false, cells: this.days.map(() => []) });
      }
      return rows.get(key);
    };
    const unassigned = row(UNASSIGNED, 'Sin asignar');
    this.outside = [];

    for (const event of this.events ?? []) {
      const user: any = event.user;
      const key = user?.id != null ? 'id:' + user.id : user?.nombre ? 'name:' + user.nombre : UNASSIGNED;
      const mine = key === UNASSIGNED ? unassigned : row(key, user.nombre);
      const start = dayNumber(event.start);

      if (start === null) {
        this.leaveOutside(mine, event, 'Sin fecha');
        continue;
      }
      const end = Math.max(start, dayNumber(event.end) ?? start);
      const first = Math.max(start - monday, 0);
      const last = Math.min(end - monday, WEEK_DAYS - 1);
      if (first > last) { continue; } // Another week.

      if (first >= WORK_DAYS) {
        const date = addDays(this.weekStart, first);
        this.leaveOutside(mine, event, DAY_NAMES[date.getDay()] + ' ' + date.getDate());
        continue;
      }
      const card = this.card(event);
      if (!event.end) { card.sub = 'Sin terminar'; }
      for (let i = first; i <= Math.min(last, WORK_DAYS - 1); i++) { mine.cells[i].push(card); }
      mine.count++;
      mine.highlight ||= mine.unassigned && card.pending;
    }

    this.rows = Array.from(rows.values()).sort((a, b) => Number(a.unassigned) - Number(b.unassigned) || a.name.localeCompare(b.name, 'es'));
  }

  /** Moves to the week that is `weeks` away from the visible one. */
  move(weeks: number) {
    this.weekChange.emit(addDays(this.weekStart, weeks * WEEK_DAYS));
  }

  goToday() {
    const now = new Date();
    this.weekChange.emit(addDays(now, -((now.getDay() + 6) % WEEK_DAYS)));
  }

  private leaveOutside(row: Row, event: CalendarEvent, when: string) {
    const card = this.card(event);
    card.sub = [when, row.name, card.status].join(' · ');
    this.outside.push(card);
    row.highlight ||= row.unassigned && card.pending;
  }

  private card(event: CalendarEvent): Card {
    const ticket: any = event.ticket ?? {};
    const { css, status } = TONES[orderBadge(ticket, this.service).tone];
    const label = ['No.' + ticket.noSecuencia, event.customer?.nombre].filter(Boolean).join(' ');
    return { event, label, sub: status, status, tone: css, pending: ticket.estado !== this.service.ticketStatuses.completed };
  }

  private weekTitle(): string {
    const friday = addDays(this.weekStart, WORK_DAYS - 1);
    const from = this.weekStart;
    const month = (date: Date) => MONTHS[date.getMonth()];
    const sameMonth = from.getMonth() === friday.getMonth();
    const sameYear = from.getFullYear() === friday.getFullYear();
    const start = from.getDate() + (sameMonth ? '' : ' de ' + month(from)) + (sameYear ? '' : ' de ' + from.getFullYear());
    return `${start} – ${friday.getDate()} de ${month(friday)} ${friday.getFullYear()}`;
  }
}
