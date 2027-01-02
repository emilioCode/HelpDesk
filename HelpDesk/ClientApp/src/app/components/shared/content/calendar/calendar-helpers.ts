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
