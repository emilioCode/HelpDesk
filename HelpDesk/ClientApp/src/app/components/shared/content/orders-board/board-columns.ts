import { OrderStage } from '../ticket-shared/orders';

// The columns of the board, one for each stage of an order that is not approved yet (orderStage).
export const BOARD_COLUMNS: readonly { key: OrderStage, title: string, action: string }[] = [
  { key: 'unassigned', title: 'Sin asignar', action: 'Asignar' },
  { key: 'open', title: 'Abierto', action: '' },
  { key: 'inProgress', title: 'En proceso', action: '' },
  { key: 'toApprove', title: 'Completado · por aprobar', action: 'Aprobar' }
];
