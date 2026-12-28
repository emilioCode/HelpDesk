import { COMPANY, CUSTOMER_EMAIL, Order, unique } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { waitForMail } from '../support/mail.ts';
import { answer, OrdersScreen, signIn } from '../support/orders-screen.ts';

test.describe('Completadas as an administrator', () => {
  let order: Order;
  let device: string;
  let part: string;
  let finished: OrdersScreen;

  test.beforeEach(async ({ page, admin, technician }) => {
    order = await admin.createOrder(technician);
    device = unique('EQ');
    part = unique('PZ');
    await technician.addDevice(order, device);
    await technician.addPart(order, part);
    await technician.addActivity(order, 'Trabajo inventado terminado');
    await admin.complete(order);
    finished = new OrdersScreen(page, '/finished');
    await signIn(page, 'admin');
    await finished.reloadAndOpen(order);
  });

  test('the device and the part are shown without controls to change them', async () => {
    await expect(finished.deviceRow(device)).toBeVisible();
    await expect(finished.general.locator('.hd-devices').locator('.fa-plus, .fa-edit, .fa-remove, .fa-minus, .fa-check').filter({ visible: true })).toHaveCount(0);

    await finished.tab('Partes utilizadas');
    await expect(finished.partRow(part)).toBeVisible();
    await expect(finished.parts.locator('.fa-plus, .fa-edit, .fa-remove, .fa-check').filter({ visible: true })).toHaveCount(0);
  });

  test('the order is reopened', async ({ page }) => {
    await finished.saved(async () => {
      await finished.state.selectOption('Abierto');
      await answer(page, 'Reabrir orden');
    });
    await expect(finished.row(order)).toHaveCount(0);

    await finished.load();
    await expect(finished.row(order)).toHaveCount(0);
    const all = new OrdersScreen(page, '/ticket');
    await all.load();
    await expect(all.row(order)).toContainText('Abierto');
  });

  test('the order is approved and leaves the list', async ({ page }) => {
    await finished.saved(async () => {
      await finished.general.getByText('Aprobar', { exact: true }).click();
      await answer(page, 'Confirmar completado');
    });
    await expect(finished.row(order)).toHaveCount(0);

    await finished.load();
    await expect(finished.row(order)).toHaveCount(0);
    const all = new OrdersScreen(page, '/ticket');
    await all.load();
    await expect(all.row(order).getByTitle('Aprobado', { exact: true })).toBeVisible();
  });

  test('the customer receives the link of the order by e-mail', async ({ page, request }) => {
    await finished.window.getByText('Enviar al cliente').click();
    await expect(page.locator('.hd-toast').filter({ hasText: 'Se envió el enlace de seguimiento' })).toBeVisible();

    const mail = await waitForMail(request, CUSTOMER_EMAIL, `Siga su orden No. ${order.number} - ${COMPANY}`);
    const link = mail.HTML.match(/href="([^"]+\/t\/[^"]+)"/)?.[1];
    expect(link, 'the message has the link').toBeTruthy();

    // The customer has no session.
    const customer = await page.context().browser()!.newContext();
    try {
      const tracking = await customer.newPage();
      await tracking.goto(link!);
      await expect(tracking.getByRole('heading', { name: `Orden No. ${order.number}` })).toBeVisible();
    } finally {
      await customer.close();
    }
  });
});
