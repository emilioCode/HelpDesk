import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, HostListener } from '@angular/core';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { Calendar, EventContentArg, EventInput } from '@fullcalendar/core';
import { showModal } from '../../../../ui/page-behaviors';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import esLocale from '@fullcalendar/core/locales/es';
import { ApiService } from '../../../../services/api.service';
import { CalendarEvent, CalendarViewName } from './calendar-view.model';
import { CalendarFilters, loadFilters, noFilters, saveFilters, StatusKey, STATUSES, TypeKey, TYPES } from './calendar-filters';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAY = 24 * 60 * 60 * 1000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));
const firstOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);
// Rounded: a day with a clock change does not last 24 hours.
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

@Component({
    imports: [HdLoadingComponent, HdDialogComponent, HdButtonDirective],
    selector: 'app-calendar',
    templateUrl: './calendar.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: []
})
export class CalendarComponent implements OnInit, OnDestroy {

  constructor(public service: ApiService, private cd: ChangeDetectorRef) {}

  readonly statuses = STATUSES;
  readonly types = TYPES;
  // Only the views that exist; PR D and E add theirs.
  readonly views: { name: CalendarViewName, label: string }[] = [
    { name: 'month', label: 'Mes' },
    { name: 'week', label: 'Semana' },
    { name: 'agenda', label: 'Agenda' }
  ];

  selected: { title: string, role: string, who: string, customer: string, description: string, path: string } | null = null;

  /** Everything the server sent, as it came. */
  allEvents: CalendarEvent[] = [];
  /** What passes the filters, still as it came: what every view draws, and what a child view receives. */
  events: CalendarEvent[] = [];
  view: CalendarViewName = 'month';
  /** Monday 00:00 of the visible week. */
  weekStart: Date = mondayOf(new Date());
  /** First day of the visible month. */
  month: Date = firstOfMonth(new Date());
  // One reading of the clock for all the events: with one new Date() per event the durations differed by a millisecond
  // and the calendar, which sorts equal starts by duration, showed the same events in a different order on each load.
  today: Date = startOfDay(new Date());

  filters: CalendarFilters = noFilters();
  technicians: { id: string, name: string }[] = [];
  phone = false;

  calendar: Calendar | null = null;
  // The view to return to when the window is wide again.
  private wideView: CalendarViewName = 'month';

  ngOnInit() {
    const user = this.service.getUser();
    this.filters = loadFilters(user.id);
    this.phone = this.isPhone();
    if (this.phone) this.view = 'agenda';
    this.getEvents(user.id);
  }

  ngOnDestroy() {
    this.destroyCalendar();
  }

  // Month, week and agenda on tablets and desktops, a plain list of the month on phones
  private isPhone() { return window.innerWidth < 768; }

  @HostListener('window:resize')
  onResize() {
    if (this.isPhone() === this.phone) return;
    this.phone = this.isPhone();
    if (this.phone) this.wideView = this.view;
    this.view = this.phone ? 'agenda' : this.wideView;
    this.redraw();
  }

  get isTechnician(): boolean {
    return this.service.getUser()?.acceso === this.service.roles.technician;
  }

  get hasFilters(): boolean {
    return (!this.isTechnician && this.technicianFilter !== 'all') || this.filters.status !== 'all' || this.filters.type !== 'all';
  }

  /** The technician in use: a remembered one who has no orders any more does not empty the calendar. */
  get technicianFilter(): string {
    const id = this.filters.technician;
    return id === 'none' || this.technicians.some(t => t.id === id) ? id : 'all';
  }

  get undated(): CalendarEvent[] {
    return this.events.filter(e => !e.start && !e.end);
  }

  get title(): string {
    if (this.view === 'month' || this.view === 'agenda') return capitalized(MONTHS[this.month.getMonth()]) + ' ' + this.month.getFullYear();
    const from = this.weekStart;
    const to = addDays(from, 6);
    const first = from.getDate() + (from.getMonth() === to.getMonth() ? '' : ' de ' + MONTHS[from.getMonth()]);
    return first + ' – ' + to.getDate() + ' de ' + MONTHS[to.getMonth()] + ' ' + to.getFullYear();
  }

  setView(view: CalendarViewName) {
    this.view = view;
    this.redraw();
  }

  /** Shows the week of that day. */
  setWeek(date: Date) {
    this.weekStart = mondayOf(date);
    // A week that crosses two months belongs to the one that has most of its days.
    this.month = firstOfMonth(addDays(this.weekStart, 3));
    this.redraw();
  }

  private setMonth(date: Date) {
    this.month = firstOfMonth(date);
    const sameMonth = this.today.getFullYear() === this.month.getFullYear() && this.today.getMonth() === this.month.getMonth();
    this.weekStart = mondayOf(sameMonth ? this.today : this.month);
    this.redraw();
  }

  move(step: -1 | 1) {
    if (this.view === 'month' || this.view === 'agenda') this.setMonth(new Date(this.month.getFullYear(), this.month.getMonth() + step, 1));
    else this.setWeek(addDays(this.weekStart, 7 * step));
  }

  goToday() {
    this.month = firstOfMonth(this.today);
    this.weekStart = mondayOf(this.today);
    this.redraw();
  }

  setFilter(name: keyof CalendarFilters, value: string) {
    this.filters = { ...this.filters, [name]: value };
    this.saveAndFilter();
  }

  clearFilters() {
    this.filters = noFilters();
    this.saveAndFilter();
  }

  private saveAndFilter() {
    saveFilters(this.service.getUser().id, this.filters);
    this.applyFilters();
    this.redraw();
  }

  private applyFilters() {
    const technician = this.isTechnician ? 'all' : this.technicianFilter;
    const { status, type } = this.filters;
    this.events = this.allEvents.filter(e =>
      (technician === 'all' || (technician === 'none' ? !e.user : this.technicianId(e) === technician)) &&
      (status === 'all' || this.statusOf(e) === status) &&
      (type === 'all' || this.typeOf(e) === type));
  }

  private technicianId(e: CalendarEvent): string {
    const user: any = e.user;
    return user ? String((e.ticket as any).idUsuario ?? user.nombre) : 'none';
  }

  private listTechnicians() {
    const names = new Map<string, string>();
    this.allEvents.filter(e => !!e.user).forEach(e => names.set(this.technicianId(e), (e.user as any).nombre));
    this.technicians = Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  // Aprobada is a completed order that somebody approved.
  statusOf(e: CalendarEvent): StatusKey {
    const ticket: any = e.ticket;
    switch (ticket.estado) {
      case this.service.ticketStatuses.inProgress: return 'progress';
      case this.service.ticketStatuses.completed: return ticket.aprobadoPor ? 'approved' : 'done';
      default: return 'open';
    }
  }

  statusLabel(e: CalendarEvent): string {
    return STATUSES.find(s => s.key === this.statusOf(e))!.label;
  }

  private typeOf(e: CalendarEvent): TypeKey {
    return (e.ticket as any).tipoSolicitud === this.service.requestTypes.workshop ? 'workshop' : 'onsite';
  }

  classOf(e: CalendarEvent): string {
    return 'hd-ev-' + this.statusOf(e);
  }

  label(e: CalendarEvent): string {
    return e.customer?.nombre ? 'No.' + (e.ticket as any).noSecuencia + ' ' + e.customer.nombre : e.title;
  }

  technicianName(e: CalendarEvent): string {
    return (e.user as any)?.nombre ?? 'Sin asignar';
  }

  /** The address of the printable order. */
  pathOf(e: CalendarEvent): string {
    const ticket: any = e.ticket;
    const report = this.typeOf(e) === 'onsite' ? 'OrderReport' : ticket.aprobadoPor ? 'OrderReportF' : 'OrderReport1';
    return this.service.baseUrl + report + '?value=' + ticket.noSecuencia + '-' + ticket.idEmpresa;
  }

  openDetail(event: CalendarEvent) {
    const user: any = event.user;
    this.selected = {
      title: event.title,
      role: user?.acceso ?? 'Técnico',
      who: this.technicianName(event),
      customer: event.customer?.nombre ?? '',
      description: (event.ticket as any).descripcion ?? '',
      path: this.pathOf(event)
    };
    this.cd.detectChanges();
    showModal(document.getElementById('exampleModal'));
  }

  /** The days an order covers, from its start to its end; an unfinished one reaches today. */
  private spanOf(e: CalendarEvent): { first: Date, days: number } {
    const first = startOfDay(new Date(e.start ?? e.end!));
    const last = e.end ? startOfDay(new Date(e.end)) : this.today;
    return { first, days: Math.max(1, daysBetween(first, last) + 1) };
  }

  /** What FullCalendar draws in the view in use. The events themselves are not changed. */
  calendarEvents(): EventInput[] {
    const dated = this.events.filter(e => e.start || e.end);
    const input = (e: CalendarEvent, start: any, sub: string): EventInput =>
      ({ title: this.label(e), start, classNames: [this.classOf(e)], extendedProps: { source: e, sub } });

    if (this.view === 'week') {
      return dated.flatMap(e => {
        const { first, days } = this.spanOf(e);
        return Array.from({ length: 7 }, (_, i) => addDays(this.weekStart, i)).flatMap(day => {
          const k = daysBetween(first, day) + 1;
          if (k < 1 || k > days) return [];
          const progress = days > 1 ? 'Día ' + k + ' de ' + days + (e.end ? '' : ' (sin terminar)') + ' · ' : '';
          return [{ ...input(e, day, progress + this.technicianName(e)), allDay: true }];
        });
      });
    }

    // Month and agenda show each order once, on its start day.
    return dated.map(e => {
      const type = TYPES.find(t => t.key === this.typeOf(e))!.label;
      const sub = [this.statusLabel(e), type, this.technicianName(e), ...(e.end ? [] : ['sin terminar'])].join(' · ');
      return input(e, e.start ?? e.end, this.view === 'agenda' ? sub : '');
    });
  }

  // The list draws its own dot beside the title; the grids get one here.
  private eventContent(arg: EventContentArg) {
    const line = (className: string, text: string) => {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      return span;
    };
    const title = line('hd-ev-title', arg.event.title);
    if (this.view !== 'agenda') title.prepend(line('hd-dot', ''));
    const sub = arg.event.extendedProps['sub'];
    return { domNodes: sub ? [title, line('hd-ev-sub', sub)] : [title] };
  }

  private destroyCalendar() {
    if (this.calendar) { this.calendar.destroy(); this.calendar = null; }
  }

  private redraw() {
    // The template first: the element of the calendar may not be there yet.
    this.cd.detectChanges();
    this.calendarInit();
  }

  calendarInit(){
    this.destroyCalendar();
    const el = document.getElementById('calendar');
    if (!el) return;
    const week = this.view === 'week';
    this.calendar = new Calendar(el, {
      plugins: [dayGridPlugin, listPlugin],
      locale: esLocale,
      initialView: week ? 'dayGridWeek' : this.view === 'agenda' ? 'listMonth' : 'dayGridMonth',
      initialDate: week ? this.weekStart : this.month,
      now: () => this.today,
      // The toolbar is the one of the screen: it also serves the views that are not FullCalendar's.
      headerToolbar: false,
      displayEventTime: false,
      eventDisplay: 'block',
      height: 'auto',
      dayMaxEvents: week ? false : 3,
      moreLinkText: n => '+' + n + ' más',
      // Deferred: the calendar is still handling the press when this runs.
      moreLinkClick: info => { setTimeout(() => this.showWeekOf(info.date)); },
      noEventsText: 'No hay órdenes con fecha este mes',
      events: this.calendarEvents(),
      eventContent: arg => this.eventContent(arg),
      editable: false,
      eventInteractive: true,
      eventClick: (info) => {
        info.jsEvent.preventDefault();
        this.openDetail(info.event.extendedProps['source']);
      }
    });
    this.calendar.render();
  }

  private showWeekOf(date: Date) {
    if (!this.calendar) return;
    this.view = 'week';
    this.setWeek(date);
  }

  getEvents = (idUser: number) =>{
    const request = {
      id: idUser
    }
    // Orden de servicio  = /OrderReport?value=20200105-1
    // Taller             = /OrderReport1?value=20200102-1
    // Taller (Cerrado)   = /OrderReportF?value=20200103-1
    this.service.isLoading = true;
    this.service.post('Event', request)
      .subscribe(res=>{
        this.today = startOfDay(new Date());
        this.allEvents = res.data;
        this.listTechnicians();
        this.applyFilters();
        this.redraw();
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }
}
