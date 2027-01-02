import { expect, test } from '../support/fixtures.ts';
import { signIn } from '../support/orders-screen.ts';

test.describe('Inicio', () => {
  for (const { role, path, seeAll } of [
    { role: 'admin', path: '/ticket', seeAll: 'Ver todas en Órdenes de servicio' },
    { role: 'technician', path: '/inbox', seeAll: 'Ver todas en Buzón' }
  ] as const) {
    test(`the ${role} opens an order from the start page`, async ({ page, admin, technician }) => {
      // The newest order: the first of "Para atender ahora".
      const order = await admin.createOrder(technician);
      await signIn(page, role);

      await expect(page.getByRole('region', { name: 'Resumen' }).getByRole('link')).toHaveCount(4);
      await expect(page.getByRole('link', { name: seeAll, exact: true })).toBeVisible();
      await page.getByRole('link', { name: `Abrir orden No.${order.number}`, exact: true }).click();

      await expect(page).toHaveURL(`${path}?orden=${order.number}`);
      await expect(page.locator('#modal-default').getByRole('heading', { name: `Orden No.${order.number}` })).toBeVisible();
    });
  }

  test('"Crear orden" and "Nuevo cliente" open the windows that create them', async ({ page }) => {
    await signIn(page, 'admin');
    await page.getByRole('link', { name: 'Crear orden', exact: true }).click();
    await expect(page).toHaveURL('/ticket');
    await expect(page.locator('#modal-default')).toBeVisible();
    await expect(page.locator('#modal-default .hd-dialog-foot').getByRole('button', { name: 'Crear orden', exact: true })).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: 'Nuevo cliente', exact: true }).click();
    await expect(page).toHaveURL('/costumer');
    await expect(page.locator('#modal-default [formcontrolname=nombre]')).toBeVisible();
  });
});
