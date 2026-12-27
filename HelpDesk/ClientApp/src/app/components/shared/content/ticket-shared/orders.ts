import { ApiService } from '../../../../services/api.service';
import { HdTone } from '../../../../ui/hd-badge.component';

// The orders each list shows, out of the ones the server sent (see "mode" in WaitingComponent).
export function listedOrders(tickets: any[], mode: string, service: ApiService, requestType: string = null): any[] {
  switch (mode) {
    case 'inbox':
      return tickets.filter(t => t.aprobadoPor == null);
    case 'finished':
      return tickets.filter(x => x.estado == service.ticketStatuses.completed && x.aprobadoPor == null);
    case 'all':
      return tickets;
    default:
      // No technician yet, and of the type this screen shows.
      return tickets.filter(x => x.idUsuario == 0 && (requestType == null || x.tipoSolicitud == requestType));
  }
}

// The state of an order as the badge of the design shows it.
export function orderBadge(item: any, service: ApiService): { tone: HdTone, label: string } {
  const s = service.ticketStatuses;
  if (item.estado == s.completed && item.aprobadoPor != null) { return { tone: 'appr', label: 'Aprobado' }; }
  if (item.estado == s.completed) { return { tone: 'done', label: 'Completado' }; }
  if (item.estado == s.inProgress) { return { tone: 'prog', label: 'En proceso' }; }
  return { tone: 'open', label: 'Abierto' };
}
