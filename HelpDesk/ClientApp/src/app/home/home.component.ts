import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import * as signalR from '@microsoft/signalr';
import { orderBadge, orderStage, OrderStage } from '../components/shared/content/ticket-shared/orders';
import { ApiService } from '../services/api.service';
import { dateOnly } from '../services/date-only';
import { HdAlertComponent } from '../ui/hd-alert.component';
import { HdBadgeComponent, HdTone } from '../ui/hd-badge.component';
import { HdButtonDirective } from '../ui/hd-button.directive';
import { HdEmptyComponent } from '../ui/hd-empty.component';
import { HdSpinnerComponent } from '../ui/hd-spinner.component';

// What one of the three calls of the screen brought. A later failure keeps what was already there.
interface Loaded<T> { value: T | null; failed: boolean; }

interface Figure {
  label: string; value: number | null; failed: boolean; hint: string; tone: string;
  link: string; query: Record<string, string> | null; name: string;
}

type Filter = 'all' | 'unassigned' | 'toApprove' | 'open' | 'inProgress';

// How many orders "Para atender ahora" shows; the rest are in the list it links to.
const LIST_SIZE = 5;

@Component({
    selector: 'app-home',
    changeDetection: ChangeDetectionStrategy.Eager,
    templateUrl: './home.component.html',
    styleUrls: ['./home.component.css'],
    imports: [RouterLink, HdAlertComponent, HdBadgeComponent, HdButtonDirective, HdEmptyComponent, HdSpinnerComponent],
})
export class HomeComponent implements OnInit, OnDestroy {

  // The orders the person may see (all of the company for a moderator or more, their own for a technician), the customers of the
  // company and the events of the calendar.
  orders: Loaded<any[]> = { value: null, failed: false };
  customers: Loaded<number> = { value: null, failed: false };
  events: Loaded<any[]> = { value: null, failed: false };
  filter: Filter = 'all';
  hubConnection: signalR.HubConnection;

  constructor(public service: ApiService) {
    this.load();
  }

  get user() { return this.service.getUser(); }

  // Moderators and above work with all the orders of the company; a technician with their own.
  get manages(): boolean { return this.service.getLevel(this.user.acceso) > 1; }

  get ordersPath(): string { return this.manages ? '/ticket' : '/inbox'; }

  private load(): void {
    const id = this.user.id;
    this.fetch(this.service.get('Ticket/' + id + '/' + (this.manages ? '*' : 'unique')), this.orders, (res: any[]) => res);
    this.fetch(this.service.get('Ticket/numbersOfTickets/' + id), this.customers, (res: any) => res.data?.costumers ?? null);
    this.fetch(this.service.post('Event', { id }), this.events, (res: any) => res.data ?? null);
  }

  private fetch<T>(call: any, into: Loaded<T>, read: (res: any) => T): void {
    call.subscribe((res: any) => {
      into.value = read(res);
      into.failed = false;
    }, (error: any) => {
      console.error(error);
      into.failed = true;
    });
  }

  // ---- The figures ----
  // The figures of the orders are counted on the same list that is shown below them, so both always say the same.
  private stageOf(order: any): OrderStage | null { return orderStage(order, this.service); }

  private staged(stage: OrderStage, orders: any[] = this.orders.value ?? []): any[] {
    return orders.filter(order => this.stageOf(order) === stage);
  }

  // The orders of the person that still need work.
  private get mine(): any[] {
    return (this.orders.value ?? []).filter(o => o.idUsuario == this.user.id && ['open', 'inProgress'].includes(this.stageOf(o)));
  }

  get figures(): Figure[] {
    const known = this.orders.value !== null;
    const order = (label: string, value: number, hint: string, tone: string, link: string, destination: string, spoken = '',
                   query: Record<string, string> = null): Figure => {
      const failed = !known && this.orders.failed;
      const said = known ? value + spoken : failed ? 'no se pudo cargar' : 'cargando';
      return { label, value: known ? value : null, failed, hint, tone, link, query, name: `${label}: ${said}. Abrir ${destination}` };
    };

    const figures = this.manages ? this.managerFigures(order) : this.technicianFigures(order);
    const failed = this.customers.value === null && this.customers.failed;
    const said = this.customers.value ?? (failed ? 'no se pudo cargar' : 'cargando');
    figures.push({ label: 'Clientes registrados', value: this.customers.value, failed, hint: 'Ver clientes', tone: 'ink',
                   link: '/costumer', query: null, name: `Clientes registrados: ${said}. Abrir Clientes` });
    return figures;
  }

  private managerFigures(figure: (...args: any[]) => Figure): Figure[] {
    const unassigned = this.staged('unassigned');
    const workshop = unassigned.filter(o => o.tipoSolicitud === this.service.requestTypes.workshop).length;
    const onSite = unassigned.filter(o => o.tipoSolicitud === this.service.requestTypes.onSite).length;
    const known = this.orders.value !== null;
    return [
      figure('Órdenes pendientes', this.mine.length, 'Abiertas y en proceso', 'accent', '/inbox', 'Buzón'),
      figure('Sin asignar', unassigned.length, known ? `Taller ${workshop} · Domicilio ${onSite}` : 'Taller · Domicilio', 'prog',
             '/waiting', 'Sin asignar', `, taller ${workshop}, domicilio ${onSite}`),
      figure('Por aprobar', this.staged('toApprove').length, 'Completadas sin aprobar', 'done', '/finished', 'Completadas')
    ];
  }

  private technicianFigures(figure: (...args: any[]) => Figure): Figure[] {
    const mine = this.mine;
    const { open, inProgress } = this.service.ticketStatuses;
    // The inbox has no filter by state: its search, which the assistant also uses, is what brings these up.
    return [
      figure('Mis pendientes', mine.length, 'Abiertas y en proceso', 'accent', '/inbox', 'Buzón'),
      figure('Abiertas', this.staged('open', mine).length, 'Sin empezar', 'open', '/inbox', 'Buzón', '', { q: open }),
      figure('En proceso', this.staged('inProgress', mine).length, 'Con actividad', 'accent', '/inbox', 'Buzón', '', { q: inProgress })
    ];
  }

  // ---- "Para atender ahora" ----
  get filters(): { id: Filter, label: string }[] {
    return this.manages
      ? [{ id: 'all', label: 'Todas' }, { id: 'unassigned', label: 'Sin asignar' }, { id: 'toApprove', label: 'Por aprobar' }]
      : [{ id: 'all', label: 'Todas' }, { id: 'open', label: 'Abiertas' }, { id: 'inProgress', label: 'En proceso' }];
  }

  private get filtered(): any[] {
    if (this.filter !== 'all') { return this.staged(this.filter, this.manages ? undefined : this.mine); }
    // Everything not approved yet for who manages; what is still to be done for a technician.
    return this.manages ? (this.orders.value ?? []).filter(o => this.stageOf(o) !== null) : this.mine;
  }

  get total(): number { return this.filtered.length; }

  get rows() {
    return this.filtered.slice(0, LIST_SIZE).map(order => ({
      id: order.id,
      number: order.noSecuencia,
      client: order.cliente,
      detail: [order.tipoSolicitud, order.descripcion].filter(Boolean).join(' · '),
      badge: this.badge(order)
    }));
  }

  private badge(order: any): { tone: HdTone, label: string } {
    switch (this.stageOf(order)) {
      case 'unassigned': return { tone: 'prog', label: 'Sin asignar' };
      case 'toApprove': return { tone: 'done', label: 'Completado · por aprobar' };
      default: return orderBadge(order, this.service);
    }
  }

  // ---- "Agenda de hoy" ----
  // The day of the device of the person, as the calendar screen marks it. The dates of an order are days without a time zone, so they are
  // compared as text: nothing is converted to UTC.
  private get now(): Date { return new Date(); }

  private get today(): string {
    const now = this.now;
    const two = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  }

  get todayText(): string {
    const text = this.now.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // The orders whose dates include today: those that start today, and those that started before and end today or later.
  get agenda(): { id: number, time: string, text: string }[] {
    const today = this.today;
    const clients = new Map((this.orders.value ?? []).map(o => [o.id, o.cliente]));
    return (this.events.value ?? []).map(e => e.ticket)
      .filter(t => {
        const start = dateOnly(t.fechaInicio);
        return !!start && start <= today && today <= (dateOnly(t.fechaTermino) || start);
      })
      .map(t => {
        const startsToday = dateOnly(t.fechaInicio) === today;
        const time = !startsToday ? 'En curso' : t.horaInicio ? t.horaInicio.slice(0, 5) : 'Sin hora';
        const client = clients.get(t.id);
        return { id: t.id, time, text: 'Orden No.' + t.noSecuencia + (client ? ' · ' + client : '') };
      })
      .sort((a, b) => a.time.localeCompare(b.time));
  }

  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.hubConnection.stop().catch(() => {});
  }

  ngOnInit() {
    this.hubConnection = new signalR.HubConnectionBuilder()
      .withUrl(this.service.baseUrl + 'hub', { accessTokenFactory: () => this.service.getToken() })
      .build();

    this.hubConnection.on('refresh', (component, idEmpresa, idUsuario, idOther) => {
      if ((component == 'ticket' && idEmpresa == this.user.idEmpresa && idUsuario == this.user.id)
        || (this.manages && idEmpresa == this.user.idEmpresa)
        || (component == 'customer' && idEmpresa == this.user.idEmpresa)) {
        this.load();
      }

      if (component == 'session' && idEmpresa == this.user.idEmpresa && idUsuario == this.user.id && idOther == 0) {
        alert(this.service.messages.userDisabled);
        this.service.closeSession();
      }
    });

    this.hubConnection.start().catch(err => console.error(err.toString()));
  }
}
