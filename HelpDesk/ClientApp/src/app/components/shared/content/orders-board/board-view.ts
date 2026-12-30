export type OrdersView = 'list' | 'board';

const key = (userId: number) => 'hd-orders-view:' + userId;

// How each person left the orders screen, in this browser. A storage that is blocked or full only means the choice is not remembered.
export function readOrdersView(userId: number): OrdersView {
  try { return localStorage.getItem(key(userId)) === 'board' ? 'board' : 'list'; } catch { return 'list'; }
}

export function saveOrdersView(userId: number, view: OrdersView): void {
  try { localStorage.setItem(key(userId), view); } catch { /* the choice lasts while the screen is open */ }
}
