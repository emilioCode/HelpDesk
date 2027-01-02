// What the calendar screen and its child views work out the same way.
import { ApiService } from '../../../../services/api.service';
import { CalendarEvent } from './calendar-view.model';
import { StatusKey, TypeKey } from './calendar-filters';

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAY = 24 * 60 * 60 * 1000;

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));
// Rounded: a day with a clock change does not last 24 hours.
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);
export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The days an order covers, from its start to its end; an unfinished one reaches today. */
export function spanOf(event: CalendarEvent, today: Date): { first: Date, days: number } {
  const first = startOfDay(new Date(event.start ?? event.end!));
  const last = event.end ? startOfDay(new Date(event.end)) : today;
  return { first, days: Math.max(1, daysBetween(first, last) + 1) };
}

// Aprobada is a completed order that somebody approved.
export function statusKeyOf(event: CalendarEvent, service: ApiService): StatusKey {
  const ticket: any = event.ticket;
  switch (ticket.estado) {
    case service.ticketStatuses.inProgress: return 'progress';
    case service.ticketStatuses.completed: return ticket.aprobadoPor ? 'approved' : 'done';
    default: return 'open';
  }
}

export function typeKeyOf(event: CalendarEvent, service: ApiService): TypeKey {
  return (event.ticket as any).tipoSolicitud === service.requestTypes.workshop ? 'workshop' : 'onsite';
}

export interface OrderReport { url: string; kind: string; why: string; }

/** The printable document of an order, without the script that prints and closes the page (preview=1). */
export function reportOf(event: CalendarEvent, service: ApiService): OrderReport {
  const ticket: any = event.ticket;
  const url = (page: string) => service.baseUrl + page + '?value=' + ticket.noSecuencia + '-' + ticket.idEmpresa + '&preview=1';
  // Orden de servicio  = /OrderReport?value=20200105-1
  // Taller             = /OrderReport1?value=20200102-1
  // Taller (Cerrado)   = /OrderReportF?value=20200103-1
  if (typeKeyOf(event, service) === 'onsite') return { url: url('OrderReport'), kind: 'Orden de servicio', why: 'Orden a domicilio: hoja de servicio con partes, actividades y encuesta.' };
  if (ticket.aprobadoPor) return { url: url('OrderReportF'), kind: 'Servicio de taller (cierre)', why: 'Taller aprobada: hoja final de entrega.' };
  return { url: url('OrderReport1'), kind: 'Ingreso de equipos a taller', why: 'Taller sin aprobar: recibo de ingreso del equipo con las condiciones del taller.' };
}

/**
 * The orders screen whose rules apply to an order opened from the calendar: "Órdenes de servicio" for moderators and above, the
 * inbox for a technician. Null when the person cannot open it: the inbox has no approved orders nor those of somebody else.
 */
export function orderModeOf(event: CalendarEvent, service: ApiService): 'all' | 'inbox' | null {
  const user = service.getUser();
  const { moderator, admin, root, technician } = service.roles;
  if ([moderator, admin, root].includes(user?.acceso)) return 'all';
  const mine = (event.ticket as any).idUsuario == user?.id;
  return user?.acceso === technician && mine && statusKeyOf(event, service) !== 'approved' ? 'inbox' : null;
}
