import { ChangeDetectionStrategy, Component, EventEmitter, inject, Input, OnChanges, Output } from '@angular/core';
import { ApiService } from '../../../../../services/api.service';
import { STATUSES } from '../calendar-filters';
import { addDays, daysBetween, spanOf, startOfDay, statusKeyOf } from '../calendar-helpers';
import { CalendarEvent, CalendarTechnician } from '../calendar-view.model';

interface Card { event: CalendarEvent; label: string; sub: string; status: string; tone: string; pending: boolean; }
interface Row { key: string; filterId: string; name: string; unassigned: boolean; unlisted: boolean; count: number; highlight: boolean; cells: Card[][]; }
interface Day { title: string; today: boolean; }

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WORK_DAYS = 5;
const WEEK_DAYS = 7;
const UNASSIGNED = 'unassigned';

// The week of the technicians: one row for each active technician of the company and one for the orders with no technician, Monday to
// Friday. An order is on every day it covers (see spanOf): an unfinished one reaches today. What the grid cannot hold (no date, or only
// on the weekend) is listed under it. An order of somebody who is not in the list, such as a disabled technician, still gets its row.
@Component({
  selector: 'app-calendar-technicians',
  templateUrl: './calendar-technicians.component.html',
  styleUrl: './calendar-technicians.component.css',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class CalendarTechniciansComponent implements OnChanges {
  /** Already filtered, including the ones with no date or no technician. */
  @Input() events: CalendarEvent[] = [];
  /** Monday 00:00 of the visible week. */
  @Input() weekStart: Date;
  /** The reading of the clock of the screen: unfinished orders count up to it. */
  @Input() today: Date = startOfDay(new Date());
  /** The active technicians of the company; null while they are not known. */
  @Input() technicians: CalendarTechnician[] | null = null;
  /** The list of technicians could not be loaded. */
  @Input() failed = false;
  /** The technician filter in use: 'all', 'none' or an id. */
  @Input() technician = 'all';
  /** A filter of status or type is hiding orders. */
  @Input() filtered = false;
  @Output() eventSelected = new EventEmitter<CalendarEvent>();

  days: Day[] = [];
  rows: Row[] = [];
  outside: Card[] = [];

  private service = inject(ApiService);

  ngOnChanges() {
    this.days = Array.from({ length: WORK_DAYS }, (_, i) => {
      const date = addDays(this.weekStart, i);
      return { title: DAY_NAMES[date.getDay()] + ' ' + date.getDate(), today: daysBetween(date, this.today) === 0 };
    });

    const rows = new Map<string, Row>();
    const row = (key: string, filterId: string, name: string, unlisted = false) => {
      if (!rows.has(key)) {
        rows.set(key, { key, filterId, name, unassigned: key === UNASSIGNED, unlisted, count: 0, highlight: false, cells: this.days.map(() => []) });
      }
      return rows.get(key)!;
    };
    const unassigned = row(UNASSIGNED, 'none', 'Sin asignar');
    for (const t of this.technicians ?? []) row('id:' + t.id, String(t.id), t.nombre);
    this.outside = [];

    for (const event of this.events) {
      const user: any = event.user;
      let mine = unassigned;
      if (user) {
        const id = user.id ?? (event.ticket as any).idUsuario;
        // The filterId is what the technician filter of the screen uses for this order.
        mine = row(id != null ? 'id:' + id : 'name:' + user.nombre, String((event.ticket as any).idUsuario ?? user.nombre), user.nombre, !!this.technicians);
      }

      if (!event.start && !event.end) {
        this.leaveOutside(mine, event, 'Sin fecha');
        continue;
      }
      const span = spanOf(event, this.today);
      const start = daysBetween(this.weekStart, span.first);
      const first = Math.max(start, 0);
      const last = Math.min(start + span.days - 1, WEEK_DAYS - 1);
      if (first > last) continue; // Another week.

      if (first >= WORK_DAYS) {
        const date = addDays(this.weekStart, first);
        this.leaveOutside(mine, event, DAY_NAMES[date.getDay()] + ' ' + date.getDate());
        continue;
      }
      const card = this.card(event);
      if (!event.end) card.sub = 'Sin terminar';
      for (let i = first; i <= Math.min(last, WORK_DAYS - 1); i++) mine.cells[i].push(card);
      mine.count++;
      mine.highlight ||= mine.unassigned && card.pending;
    }

    // With one technician chosen, the others would look free only because their orders are hidden: only that row stays.
    this.rows = Array.from(rows.values())
      .filter(r => this.technician === 'all' || r.filterId === this.technician)
      .sort((a, b) => Number(a.unassigned) - Number(b.unassigned) || a.name.localeCompare(b.name, 'es'));
  }

  private leaveOutside(row: Row, event: CalendarEvent, when: string) {
    const card = this.card(event);
    card.sub = [when, row.name, card.status].join(' · ');
    this.outside.push(card);
    row.highlight ||= row.unassigned && card.pending;
  }

  private card(event: CalendarEvent): Card {
    const key = statusKeyOf(event, this.service);
    const status = STATUSES.find(s => s.key === key)!.label;
    const label = ['No.' + (event.ticket as any).noSecuencia, event.customer?.nombre].filter(Boolean).join(' ');
    return { event, label, sub: status, status, tone: 'hd-ev-' + key, pending: key === 'open' || key === 'progress' };
  }
}
