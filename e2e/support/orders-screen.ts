import { expect, Locator, Page } from '@playwright/test';
import { accounts, Order, Role } from './api.ts';

export async function signIn(page: Page, role: Role): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Usuario').fill(accounts[role].user);
  await page.getByLabel('Contraseña').fill(accounts[role].password);
  // The application stores the session and loads the page again.
  const loaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await loaded;
  await expect(page.getByRole('link', { name: 'Buzón', exact: true })).toBeVisible();
}

// The button of the dialog that is open (a question of the application).
export async function answer(page: Page, button: string): Promise<void> {
  await page.locator('dialog[open]').getByRole('button', { name: button, exact: true }).click();
}

// The list of orders of /inbox, /finished or /ticket and the window that opens from it.
export class OrdersScreen {
  readonly window: Locator;
  readonly general: Locator;
  readonly activities: Locator;
  readonly parts: Locator;

  constructor(readonly page: Page, private path: '/inbox' | '/finished' | '/ticket') {
    this.window = page.locator('#modal-default');
    this.general = this.window.locator('#activity');
    this.activities = this.window.locator('#timeline');
    this.parts = this.window.locator('app-ticket-parts');
  }

  // Loads the page from the server, so what it shows is what was saved.
  async load(): Promise<void> {
    const list = this.page.waitForResponse(r => /\/api\/Ticket\/\d+\/(unique|\*)$/.test(decodeURIComponent(r.url())));
    await this.page.goto(this.path);
    expect((await list).ok()).toBe(true);
    await expect(this.page.locator('.box > hd-loading .hd-loading')).toBeHidden();
  }

  row(order: Order): Locator {
    return this.page.locator('#example2 tbody tr').filter({ has: this.page.getByRole('cell', { name: order.number, exact: true }) });
  }

  async open(order: Order): Promise<void> {
    // Opening the window asks for the devices, the parts and the activities of the order.
    const ready = this.page.waitForResponse(r => /\/api\/Trace\/\d+\/\d+$/.test(r.url()));
    await this.row(order).locator('a.btn-link').click();
    await ready;
    await expect(this.window.getByRole('heading', { name: `Orden No.${order.number}` })).toBeVisible();
    await expect(this.window.locator('.hd-dialog-foot hd-loading .hd-loading')).toBeHidden();
  }

  async close(): Promise<void> {
    // The cross of the window is called "Cerrar" too: this is the button at the bottom.
    await this.window.locator('.hd-dialog-foot').getByRole('button', { name: 'Cerrar', exact: true }).click();
    await expect(this.window).toBeHidden();
  }

  async reloadAndOpen(order: Order): Promise<void> {
    await this.load();
    await this.open(order);
  }

  async tab(name: 'General' | 'Actividades' | 'Partes utilizadas'): Promise<void> {
    // A tab also says how many it holds.
    await this.window.getByRole('tab', { name: new RegExp(`^${name}( \\d+)?$`) }).click();
  }

  // The field of the group of the window that has this label (the label of a required one also has its mark).
  field(label: string): Locator {
    return this.general.locator('.form-group:not(:has(.form-group))').filter({ has: this.page.locator('label', { hasText: label }) })
      .locator('input, select, textarea').first();
  }

  get state(): Locator {
    return this.field('Estado');
  }

  // The window to add a device (the same one edits it).
  get deviceWindow(): Locator {
    return this.page.locator('#modalclient5');
  }

  deviceRow(serial: string): Locator {
    return this.general.locator('.hd-devices tbody tr').filter({ hasText: serial });
  }

  partRow(serial: string): Locator {
    return this.parts.locator('tbody tr').filter({ hasText: serial });
  }

  get editingPart(): Locator {
    return this.parts.locator('tbody tr.parts-editing');
  }

  get addingPart(): Locator {
    return this.parts.locator('tbody tr').first();
  }

  // After a change the application saves it and then brings the list again (the real-time notice). The next change of a person comes after that.
  async saved(change: () => Promise<unknown>): Promise<void> {
    const save = this.page.waitForResponse(r => r.url().includes('/api/Ticket/EDIT/'));
    const refresh = save.then(() => this.page.waitForResponse(r => /\/api\/Ticket\/\d+\//.test(r.url())));
    await Promise.all([save, refresh, change()]);
    expect((await save).ok(), 'the change is accepted by the server').toBe(true);
  }
}
