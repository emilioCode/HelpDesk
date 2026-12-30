import { ApiService } from '../../../../services/api.service';
import { orderBadge } from '../ticket-shared/orders';

export type BoardColumnKey = 'unassigned' | 'open' | 'inProgress' | 'toApprove';

export const BOARD_COLUMNS: readonly { key: BoardColumnKey, title: string, action: string }[] = [
  { key: 'unassigned', title: 'Sin asignar', action: 'Asignar' },
  { key: 'open', title: 'Abierto', action: '' },
  { key: 'inProgress', title: 'En proceso', action: '' },
  { key: 'toApprove', title: 'Completado · por aprobar', action: 'Aprobar' }
];

// The one column an order is in, or null when the board does not show it (approved). Without a technician it is in "Sin asignar" whatever
// its state: somebody has to be given the order first, also one that was completed like that.
export function boardColumn(order: any, service: ApiService): BoardColumnKey | null {
  const { tone } = orderBadge(order, service);
  if (tone === 'appr') { return null; }
  if (!(order.idUsuario > 0)) { return 'unassigned'; }
  return tone === 'done' ? 'toApprove' : tone === 'prog' ? 'inProgress' : 'open';
}
