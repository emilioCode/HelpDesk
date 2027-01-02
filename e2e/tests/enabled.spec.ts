import { Page } from '@playwright/test';
import { unique } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { signIn } from '../support/orders-screen.ts';

// The "Enabled" switch inside the window of a customer. It works on a customer of its own, created here.

async function open(page: Page, name: string) {
  await page.goto('/costumer');
  await page.locator('#example2 tbody tr').filter({ hasText: name }).locator('a.btn-link').first().click();
  return page.locator('#modal-default');
}

async function save(page: Page): Promise<void> {
  const saved = page.waitForResponse(r => /\/api\/Costumer\/Put\/\d+$/.test(r.url()));
  await page.locator('#modal-default .hd-dialog-foot').getByRole('button', { name: 'Guardar cambios' }).click();
  expect((await saved).ok()).toBe(true);
}

test('a customer is disabled from its window and stays so when edited again', async ({ page }) => {
  const name = unique('Estado E2E');
  await signIn(page, 'admin');

  await page.goto('/costumer');
  await page.getByRole('button', { name: 'Crear cliente' }).or(page.getByText('Crear cliente', { exact: true })).first().click();
  const created = page.locator('#modal-default');
  await expect(created.getByRole('switch')).toHaveCount(0);
  await created.getByLabel('Nombre completo').fill(name);
  await created.getByLabel('RNC o cédula').fill('000000000');
  const added = page.waitForResponse(r => r.url().endsWith('/api/Costumer') && r.request().method() === 'POST');
  await created.getByRole('button', { name: 'Crear cliente' }).click();
  expect((await added).ok()).toBe(true);

  let window = await open(page, name);
  const toggle = window.getByRole('switch', { name: 'Cliente habilitado' });
  await expect(toggle).toBeChecked();
  await toggle.press('Space');
  await expect(window.getByRole('alert')).toContainText('el cliente queda deshabilitado');
  await save(page);

  window = await open(page, name);
  await expect(window.getByRole('switch', { name: 'Cliente habilitado' })).not.toBeChecked();
  await expect(window.getByRole('alert')).toHaveCount(0);
  await window.getByLabel('Departamento').fill('Compras');
  await save(page);

  window = await open(page, name);
  await expect(window.getByLabel('Departamento')).toHaveValue('Compras');
  await expect(window.getByRole('switch', { name: 'Cliente habilitado' })).not.toBeChecked();
});
