import { Event } from '../../../../interfaces';

/** Customer of an order, as the Event endpoint returns it. */
export interface CalendarCustomer { id: number; nombre: string; }

/** Device of an order, as the Event endpoint returns it. */
export interface CalendarDevice { id: number; descripcion: string; marca: string; modelo: string; noSerial: string; }

/** What the Event endpoint returns; the optional fields may be missing. */
export type CalendarEvent = Event & { customer?: CalendarCustomer | null; devices?: CalendarDevice[]; };

/** An active technician of the company, as Event/Technicians returns it. */
export interface CalendarTechnician { id: number; nombre: string; }

/** Views of the calendar. The first three are FullCalendar's; the others are child components. */
export type CalendarViewName = 'month' | 'week' | 'agenda' | 'technicians' | 'phone';
