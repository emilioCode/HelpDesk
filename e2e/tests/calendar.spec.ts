import { Locator, Page } from '@playwright/test';
import { dayOf, Order } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { OrdersScreen, signIn } from '../support/orders-screen.ts';

// The detail of an order of the calendar: its document, its window and what the calendar shows after a change.
class CalendarScreen {
  readonly detail: Locator;
  readonly preview: Locator;

  constructor(readonly page: Page) {
    this.detail = page.locator('#exampleModal');
    this.preview = page.locator('#orderPreview');
  }

  async load(): Promise<void> {
    const events = this.page.waitForResponse(r => r.url().endsWith('/api/Event'));
    await this.page.goto('/calendar');
    expect((await events).ok()).toBe(true);
    await expect(this.page.locator('.box > hd-loading .hd-loading')).toBeHidden();
  }

  private label = (order: Order) => new RegExp(`No\\.${order.number} `);

  undated(order: Order): Locator {
    return this.page.locator('.hd-cal-undated button').filter({ hasText: this.label(order) });
  }

  inAgenda(order: Order): Locator {
    return this.page.locator('#calendar .fc-list-event').filter({ hasText: this.label(order) });
  }

  async view(name: 'Mes' | 'Semana' | 'Agenda'): Promise<void> {
    await this.page.getByRole('button', { name, exact: true }).click();
  }
}

test.describe('The detail of an order in the calendar', () => {
  test('an administrator previews the document, opens the order and sees it move after giving it a date', async ({ page, admin, technician }) => {
    const order = await admin.createOrder(technician);
    const calendar = new CalendarScreen(page);
    await signIn(page, 'admin');
    await calendar.load();
    await calendar.view('Agenda');

    await calendar.undated(order).click();
    await expect(calendar.detail.getByRole('heading', { name: `Orden No.${order.number}` })).toBeVisible();
    await expect(calendar.detail).toContainText('Sin fecha de inicio');

    // The document is only shown: the page neither prints nor closes by itself.
    await calendar.detail.getByRole('button', { name: 'Imprimir' }).click();
    await expect(calendar.preview.getByRole('heading', { name: 'Orden de servicio' })).toBeVisible();
    await expect(calendar.preview.frameLocator('iframe').locator('.service-order--number').first()).toHaveText(order.number);
    await expect(calendar.preview.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
    // The head has a "Volver" too, for the phone: this is the button at the bottom.
    await calendar.preview.locator('.hd-dialog-foot').getByRole('button', { name: 'Volver' }).click();

    await calendar.detail.getByRole('button', { name: 'Abrir orden' }).click();
    const opened = new OrdersScreen(page, '/ticket');
    await expect(opened.window.getByRole('heading', { name: `Orden No.${order.number}` })).toBeVisible();
    await expect(opened.window.locator('.hd-dialog-foot hd-loading .hd-loading')).toBeHidden();
    await opened.saved(() => opened.field('Fecha inicio').fill(dayOf(order)));
    await opened.close();

    await expect(page).toHaveURL(/\/calendar$/);
    await expect(calendar.undated(order)).toHaveCount(0);
    await expect(calendar.inAgenda(order)).toBeVisible();
  });

  test('a technician opens an order with the rules of the inbox, and only reads and prints an approved one', async ({ page, admin, technician }) => {
    const working = await admin.createOrder(technician);
    const approved = await admin.createOrder(technician);
    await admin.complete(approved);
    await admin.approve(approved);
    const calendar = new CalendarScreen(page);
    await signIn(page, 'technician');
    await calendar.load();
    await calendar.view('Agenda');

    await calendar.undated(working).click();
    await calendar.detail.getByRole('button', { name: 'Abrir orden' }).click();
    const opened = new OrdersScreen(page, '/inbox');
    await expect(opened.window.getByRole('heading', { name: `Orden No.${working.number}` })).toBeVisible();
    // Their own name, not a list to reassign it.
    await expect(opened.window.locator('[formcontrolname="idUsuario"]')).toHaveCount(0);
    await opened.close();

    await calendar.inAgenda(approved).click();
    await expect(calendar.detail).toContainText('Orden aprobada: solo consulta e impresión.');
    await expect(calendar.detail.getByRole('button', { name: 'Imprimir' })).toBeVisible();
    await expect(calendar.detail.getByRole('button', { name: 'Abrir orden' })).toHaveCount(0);
  });
});
