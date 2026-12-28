import { Page } from '@playwright/test';
import { Api, COMPANY } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { signIn } from '../support/orders-screen.ts';

// Root switches the assistant of the company of the tests off and on; its administrator sees it go and come back.

const chat = (page: Page) => page.locator('app-assistant .hd-fab');

// Loads the page and waits until the server has said whether there is a chat: before that there is none either.
async function loaded(page: Page, load: () => Promise<unknown>): Promise<void> {
  const answer = page.waitForResponse(r => r.url().endsWith('/api/Business/Assistant'));
  await load();
  expect((await answer).ok()).toBe(true);
}

async function switchAssistant(page: Page, on: boolean): Promise<void> {
  await page.goto('/business');
  await page.locator('#example2 tbody tr').filter({ hasText: COMPANY }).locator('a.btn-link').first().click();
  const toggle = page.getByRole('switch', { name: 'Asistente' });
  await expect(toggle).toBeChecked({ checked: !on });
  // With the keyboard, as somebody who does not use a mouse.
  await toggle.press('Space');
  await expect(toggle).toBeChecked({ checked: on });
  const saved = page.waitForResponse(r => /\/api\/Business\/Put\/\d+$/.test(r.url()));
  await page.locator('#modal-default .modal-footer').getByRole('button', { name: 'Guardar' }).click();
  expect((await saved).ok()).toBe(true);
}

test.describe('The assistant of a company', () => {
  // Whatever happens here, the other tests find the company as it was.
  test.afterEach(async ({ request }) => (await Api.signIn(request, 'root')).setAssistant(true));

  test('root switches it off and on, and the administrator of the company sees it after loading again', async ({ page, browser }) => {
    const theirs = await browser.newContext();
    const administrator = await theirs.newPage();
    await loaded(administrator, () => signIn(administrator, 'admin'));
    await expect(chat(administrator)).toBeVisible();

    await signIn(page, 'root');
    await switchAssistant(page, false);

    await loaded(administrator, () => administrator.reload());
    await expect(chat(administrator)).toHaveCount(0);

    const other = await browser.newContext();
    const again = await other.newPage();
    await loaded(again, () => signIn(again, 'admin'));
    await expect(chat(again)).toHaveCount(0);
    await other.close();

    // The switch is only for root.
    await administrator.goto('/business');
    await administrator.locator('#example2 tbody tr').filter({ hasText: COMPANY }).locator('a.btn-link').first().click();
    await expect(administrator.locator('#modal-default [formcontrolname=razonSocial]')).toBeVisible();
    await expect(administrator.locator('#asistenteHabilitado')).toHaveCount(0);

    await switchAssistant(page, true);
    await loaded(administrator, () => administrator.reload());
    await expect(chat(administrator)).toBeVisible();
    await theirs.close();
  });
});
