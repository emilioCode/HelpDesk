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

// Where an order that is not approved yet stands, for the figures and lists that sort the work of the company. Each order has one stage:
//  - toApprove: completed, waiting for the approval
//  - unassigned: not completed and with no technician, whatever its state
//  - inProgress or open: not completed, with a technician
// An approved order has none (null).
export type OrderStage = 'unassigned' | 'open' | 'inProgress' | 'toApprove';

export function orderStage(item: any, service: ApiService): OrderStage | null {
  const s = service.ticketStatuses;
  if (item.estado == s.completed) { return item.aprobadoPor == null ? 'toApprove' : null; }
  if (!(item.idUsuario > 0)) { return 'unassigned'; }
  return item.estado == s.inProgress ? 'inProgress' : 'open';
}
