// The filters of the calendar, remembered in the browser for each person.

export type StatusKey = 'open' | 'progress' | 'done' | 'approved';
export type TypeKey = 'workshop' | 'onsite';

export interface CalendarFilters {
  /** 'all', 'none' (orders without a technician) or the id of the technician. */
  technician: string;
  status: StatusKey | 'all';
  type: TypeKey | 'all';
}

export const STATUSES: { key: StatusKey, label: string }[] = [
  { key: 'open', label: 'Abierta' },
  { key: 'progress', label: 'En proceso' },
  { key: 'done', label: 'Completada' },
  { key: 'approved', label: 'Aprobada' }
];

export const TYPES: { key: TypeKey, label: string }[] = [
  { key: 'workshop', label: 'Taller' },
  { key: 'onsite', label: 'Domicilio' }
];

export const noFilters = (): CalendarFilters => ({ technician: 'all', status: 'all', type: 'all' });

const key = (userId: number) => 'hd-calendar-filters:' + userId;

/** What was remembered; anything missing or not understood counts as not filtering. */
export function loadFilters(userId: number): CalendarFilters {
  const filters = noFilters();
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)) ?? 'null');
    if (typeof saved?.technician === 'string' && saved.technician) filters.technician = saved.technician;
    if (STATUSES.some(s => s.key === saved?.status)) filters.status = saved.status;
    if (TYPES.some(t => t.key === saved?.type)) filters.type = saved.type;
  } catch { /* blocked storage or a broken value: no filters */ }
  return filters;
}

export function saveFilters(userId: number, filters: CalendarFilters): void {
  try { localStorage.setItem(key(userId), JSON.stringify(filters)); } catch { /* the choice lasts until the screen goes away */ }
}
