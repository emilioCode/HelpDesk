import { Page } from '@playwright/test';
import { Order } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { answer, OrdersScreen, signIn } from '../support/orders-screen.ts';

const column = (page: Page, title: string) => page.getByRole('region', { name: new RegExp(`^${title}: \\d+ (orden|órdenes)$`) });
const card = (page: Page, title: string, order: Order) => column(page, title).getByRole('article', { name: `Orden No.${order.number}`, exact: true });

async function openBoard(page: Page): Promise<void> {
  await signIn(page, 'admin');
  await new OrdersScreen(page, '/ticket').load();
  await page.getByRole('button', { name: 'Tablero', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tablero de órdenes' })).toBeVisible();
}

test.describe('The board of orders as an administrator', () => {
  test('an order is assigned from its card, and the board is still there after loading again', async ({ page, admin, technician }) => {
    const order = await admin.createOrder();
    await openBoard(page);

    await card(page, 'Sin asignar', order).getByRole('button', { name: `Asignar orden No.${order.number}` }).click();
    await page.locator('dialog[open]').getByLabel('Técnico asignado').selectOption(String(technician.user.id));
    await answer(page, 'Continuar');
    const saved = page.waitForResponse(r => r.url().endsWith('/api/Ticket/EDIT/USUARIO'));
    await answer(page, 'Asignar orden');
    expect((await saved).ok(), 'the change is accepted by the server').toBe(true);

    await expect(card(page, 'Abierto', order)).toBeVisible();
    await expect(card(page, 'Sin asignar', order)).toHaveCount(0);
    await expect(page.getByRole('button', { name: `Abrir orden No.${order.number}` })).toBeFocused();
    const stored = await admin.read(order);
    expect(stored.idUsuario).toBe(technician.user.id);
    expect(stored.estado).toBe('Abierto');
    expect(stored.tipoServicio).toBe('Contrato');

    await page.reload();
    await expect(card(page, 'Abierto', order)).toBeVisible();
  });

  test('a completed order is approved from its card', async ({ page, admin, technician }) => {
    const order = await admin.createOrder(technician);
    await admin.complete(order);
    const before = await admin.read(order);
    await openBoard(page);

    await card(page, 'Completado · por aprobar', order).getByRole('button', { name: `Aprobar orden No.${order.number}` }).click();
    const saved = page.waitForResponse(r => r.url().endsWith('/api/Ticket/EDIT/APROBAR'));
    await answer(page, 'Confirmar completado');
    expect((await saved).ok(), 'the approval is accepted by the server').toBe(true);

    await expect(page.getByRole('article', { name: `Orden No.${order.number}`, exact: true })).toHaveCount(0);
    expect(await admin.read(order)).toEqual({ ...before, aprobadoPor: admin.user.id });
  });

  test('cancelling and Escape change nothing', async ({ page, admin, technician }) => {
    const order = await admin.createOrder();
    const before = await admin.read(order);
    const writes: string[] = [];
    page.on('request', r => { if (r.url().includes('/api/Ticket/EDIT/')) { writes.push(r.url()); } });
    await openBoard(page);
    const assign = card(page, 'Sin asignar', order).getByRole('button', { name: `Asignar orden No.${order.number}` });

    // The focus leaves a card as it does anywhere else.
    await assign.press('Shift+Tab');
    await expect(card(page, 'Sin asignar', order).getByRole('button', { name: `Abrir orden No.${order.number}` })).toBeFocused();

    await assign.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(assign).toBeFocused();

    await assign.press('Enter');
    await page.locator('dialog[open]').getByLabel('Técnico asignado').selectOption(String(technician.user.id));
    await answer(page, 'Continuar');
    await answer(page, 'Cancelar');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(assign).toBeFocused();

    expect(writes).toEqual([]);
    expect(await admin.read(order)).toEqual(before);
    // No order is left waiting for a technician because of this test.
    await admin.assign(order, technician);
  });
});
