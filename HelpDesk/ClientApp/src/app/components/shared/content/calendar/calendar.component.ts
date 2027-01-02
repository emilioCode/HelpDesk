import { NgComponentOutlet } from '@angular/common';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, HostListener, inject, Injector, viewChild } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { Calendar, EventContentArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import esLocale from '@fullcalendar/core/locales/es';
import { ApiService } from '../../../../services/api.service';
import { closeHub } from '../../../../services/hub-notices';
import { PendingWork } from '../../../../services/pending-work.service';
import { SINGLE_ORDER, SingleOrder } from '../waiting/single-order';
import { WaitingComponent } from '../waiting/waiting.component';
import { CalendarEvent, CalendarTechnician, CalendarViewName } from './calendar-view.model';
import { CalendarFilters, loadFilters, noFilters, saveFilters, StatusKey, STATUSES, TYPES } from './calendar-filters';
import { addDays, capitalized, daysBetween, mondayOf, MONTHS, orderModeOf, spanOf, startOfDay, statusKeyOf, typeKeyOf } from './calendar-helpers';
import { CalendarDetailComponent } from './views/calendar-detail.component';
import { CalendarPhoneComponent } from './views/calendar-phone.component';
import { CalendarTechniciansComponent } from './views/calendar-technicians.component';

const firstOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

@Component({
    imports: [NgComponentOutlet, HdLoadingComponent, HdButtonDirective, CalendarDetailComponent, CalendarPhoneComponent, CalendarTechniciansComponent],
    selector: 'app-calendar',
    templateUrl: './calendar.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: []
})
export class CalendarComponent implements OnInit, OnDestroy {

  constructor(public service: ApiService, private cd: ChangeDetectorRef) {}

  readonly statuses = STATUSES;
  readonly types = TYPES;
  // The views of the buttons; some roles get one more (see ngOnInit). The phone view has no button.
  readonly views: { name: CalendarViewName, label: string }[] = [
    { name: 'month', label: 'Mes' },
    { name: 'week', label: 'Semana' },
    { name: 'agenda', label: 'Agenda' }
  ];

  /** The order of the detail. */
  selected: CalendarEvent | null = null;
  private detail = viewChild.required(CalendarDetailComponent);

  // The window of an order is the one of the orders screens; it is there while this has what it needs to open (see SingleOrder).
  readonly orderScreen = WaitingComponent;
  orderWindow: Injector | null = null;
  private injector = inject(Injector);
  private pending = inject(PendingWork);
  private gone = false;

  hubConnection: signalR.HubConnection;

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
  /** The filters as they apply, for the phone view: its technician is the one in use. */
  shownFilters: CalendarFilters = noFilters();
  technicians: { id: string, name: string }[] = [];
  phone = false;

  /** The rows of the view by technician: null until they are loaded. */
  activeTechnicians: CalendarTechnician[] | null = null;
  techniciansFailed = false;
  private loadingTechnicians = false;

  calendar: Calendar | null = null;
  // The view to return to when the window is wide again.
  private wideView: CalendarViewName = 'month';

  ngOnInit() {
    const user = this.service.getUser();
    this.filters = loadFilters(user.id);
    if (this.seesTechnicians) this.views.push({ name: 'technicians', label: 'Por técnico' });
    this.phone = this.isPhone();
    if (this.phone) this.view = 'phone';
    this.getEvents(user.id);
    this.listen();
  }

  // The notice every screen sends when it saves something of an order, the window opened from here included. All those of the company
  // count: an order that goes from one technician to another only names the new one.
  private listen() {
    this.hubConnection = new signalR.HubConnectionBuilder()
      .withUrl(this.service.baseUrl + 'hub', { accessTokenFactory: () => this.service.getToken() })
      .build();
    this.hubConnection.on('refresh', (component, idEmpresa) => {
      if (component == 'ticket' && idEmpresa == this.service.getUser()?.idEmpresa) this.refresh();
    });
    this.hubConnection.start().catch(err => console.error(err.toString()));
  }

  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.gone = true;
    closeHub(this.hubConnection);
    this.destroyCalendar();
  }

  // Month, week and agenda on tablets and desktops, the week strip with its agenda on phones
  private isPhone() { return window.innerWidth < 768; }

  @HostListener('window:resize')
  onResize() {
    if (this.isPhone() === this.phone) return;
    this.phone = this.isPhone();
    if (this.phone) this.wideView = this.view;
    this.view = this.phone ? 'phone' : this.wideView;
    this.redraw();
  }

  get isTechnician(): boolean {
    return this.service.getUser()?.acceso === this.service.roles.technician;
  }

  // A list of the roles that may, not "everyone but technicians": an unknown role gets nothing.
  get seesTechnicians(): boolean {
    const { moderator, admin, root } = this.service.roles;
    return [moderator, admin, root].includes(this.service.getUser()?.acceso);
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
    if (view === 'technicians' && !this.seesTechnicians) return;
    this.view = view;
    this.redraw();
    if (view === 'technicians') this.loadTechnicians();
  }

  // Asked for the first time the view is opened, and again on the next one if it failed.
  private loadTechnicians() {
    if (this.activeTechnicians || this.loadingTechnicians) return;
    this.loadingTechnicians = true;
    this.techniciansFailed = false;
    this.service.get('Event/Technicians').subscribe((res: any) => {
      this.activeTechnicians = res.data;
      this.loadingTechnicians = false;
      this.cd.markForCheck();
    }, () => {
      // The view says so and shows the technicians of the orders.
      this.techniciansFailed = true;
      this.loadingTechnicians = false;
      this.cd.markForCheck();
    });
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
    this.shownFilters = { ...this.filters, technician: this.technicianFilter };
    this.events = this.allEvents.filter(e =>
      (technician === 'all' || (technician === 'none' ? !e.user : this.technicianId(e) === technician)) &&
      (status === 'all' || this.statusOf(e) === status) &&
      (type === 'all' || typeKeyOf(e, this.service) === type));
  }

  private technicianId(e: CalendarEvent): string {
    const user: any = e.user;
    return user ? String((e.ticket as any).idUsuario ?? user.nombre) : 'none';
  }

  private listTechnicians() {
    const names = new Map<string, string>();
    // The one being looked at stays when a change leaves them without orders: the filter does not drop by itself.
    const inUse = this.technicians.find(t => t.id === this.technicianFilter);
    if (inUse) names.set(inUse.id, inUse.name);
    this.allEvents.filter(e => !!e.user).forEach(e => names.set(this.technicianId(e), (e.user as any).nombre));
    this.technicians = Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  statusOf(e: CalendarEvent): StatusKey {
    return statusKeyOf(e, this.service);
  }

  statusLabel(e: CalendarEvent): string {
    return STATUSES.find(s => s.key === this.statusOf(e))!.label;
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

  openDetail(event: CalendarEvent) {
    this.selected = event;
    this.cd.detectChanges();
    this.detail().open();
  }

  /** The window of the order, over the calendar, with the rules of the screen of each role. */
  async openOrder(event: CalendarEvent) {
    const mode = orderModeOf(event, this.service);
    if (!mode) return;
    const opener = document.activeElement as HTMLElement | null;
    // The window of the order before may still be saving.
    await this.pending.settled();
    if (this.gone) return;
    const order: SingleOrder = {
      mode,
      number: String((event.ticket as any).noSecuencia),
      closed: () => {
        if (this.gone || this.orderWindow !== window_) return;
        this.orderWindow = null;
        this.cd.detectChanges();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      }
    };
    const window_ = Injector.create({ providers: [{ provide: SINGLE_ORDER, useValue: order }], parent: this.injector });
    this.orderWindow = window_;
    this.cd.detectChanges();
  }

  /** What FullCalendar draws in the view in use. The events themselves are not changed. */
  calendarEvents(): EventInput[] {
    const dated = this.events.filter(e => e.start || e.end);
    const input = (e: CalendarEvent, start: any, sub: string): EventInput =>
      ({ title: this.label(e), start, classNames: [this.classOf(e)], extendedProps: { source: e, sub } });

    if (this.view === 'week') {
      return dated.flatMap(e => {
        const { first, days } = spanOf(e, this.today);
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
      const type = TYPES.find(t => t.key === typeKeyOf(e, this.service))!.label;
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

  // Only the last answer asked for counts: several notices can arrive together.
  private asked = 0;

  getEvents = (idUser: number) =>{
    const request = {
      id: idUser
    }
    const turn = ++this.asked;
    this.service.isLoading = true;
    this.service.post('Event', request)
      .subscribe(res=>{
        if (turn === this.asked) {
          this.receive(res.data);
          this.redraw();
        }
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  // Somebody saved an order: the events are read again and the person stays where they are, with the same view, dates and filters.
  private refresh() {
    const turn = ++this.asked;
    this.service.post('Event', { id: this.service.getUser().id }).subscribe((res: any) => {
      if (this.gone || turn !== this.asked) return;
      const day = this.today.getTime();
      this.receive(res.data);
      this.updateDetail();
      // Changing only the events keeps the page where it is scrolled; a new day is drawn again.
      if (!this.calendar || day !== this.today.getTime()) { this.redraw(); return; }
      this.cd.detectChanges();
      this.calendar.setOption('events', this.calendarEvents());
    }, error => {
      if (!this.gone && turn === this.asked) this.service.handleHttpError(error);
    });
  }

  private receive(events: CalendarEvent[]) {
    this.today = startOfDay(new Date());
    this.allEvents = events;
    this.listTechnicians();
    this.applyFilters();
  }

  // The detail shows the order as it is now; it closes when the order is no longer for this person.
  private updateDetail() {
    if (!this.selected) return;
    const id = (this.selected.ticket as any).id;
    const now = this.allEvents.find(e => (e.ticket as any).id === id);
    if (now) this.selected = now;
    else this.detail().close();
  }
}
