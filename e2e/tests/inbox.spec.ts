import { dayOf, Order, unique } from '../support/api.ts';
import { expect, test } from '../support/fixtures.ts';
import { answer, OrdersScreen, signIn } from '../support/orders-screen.ts';

test.describe('Buzón as a technician', () => {
  let order: Order;
  let inbox: OrdersScreen;

  test.beforeEach(async ({ page, admin, technician }) => {
    order = await admin.createOrder(technician);
    inbox = new OrdersScreen(page, '/inbox');
    await signIn(page, 'technician');
  });

  test('the start and end dates and times stay after closing the order and after a reload', async () => {
    const expected: [string, string][] = [
      ['Fecha inicio', dayOf(order)], ['Hora inicio', '08:30'], ['Fecha fin', dayOf(order, 1)], ['Hora fin', '16:45']
    ];
    // A time comes back with its seconds.
    const check = async () => {
      for (const [label, value] of expected) await expect(inbox.field(label)).toHaveValue(new RegExp(`^${value}(:00)?$`));
    };
    await inbox.reloadAndOpen(order);
    for (const [label, value] of expected) {
      await expect(inbox.field(label)).toHaveValue('');
      await inbox.saved(() => inbox.field(label).fill(value));
    }

    await inbox.close();
    await inbox.open(order);
    await check();

    await inbox.reloadAndOpen(order);
    await check();
  });

  test('a date typed with the keyboard is sent once and is there after a reload', async ({ page }) => {
    // The third of March of the next year: it reads the same whether the browser asks for the day or the month first.
    const year = Number(order.created.slice(0, 4)) + 1;
    await inbox.reloadAndOpen(order);
    let sent = 0;
    page.on('request', r => { if (r.url().includes('/api/Ticket/EDIT/')) sent++; });
    const start = inbox.field('Fecha inicio');
    await start.focus();
    await page.keyboard.type(`0303${year}`, { delay: 50 });
    await expect(start).toHaveValue(`${year}-03-03`);
    expect(sent, 'nothing is sent while the date is typed').toBe(0);
    await inbox.saved(() => page.keyboard.press('Enter'));

    await inbox.reloadAndOpen(order);
    await expect(inbox.field('Fecha inicio')).toHaveValue(`${year}-03-03`);
    expect(sent).toBe(1);
  });

  const device = (serial: string) => ['Impresora inventada', 'No imprime', 'MarcaFicticia', 'Modelo-1', serial];
  const deviceLabels = ['Descripción', 'Falla reportada', 'Marca', 'Modelo', 'Serial No.'];

  async function addDevice(serial: string) {
    await inbox.reloadAndOpen(order);
    await inbox.general.getByRole('button', { name: 'Agregar equipo' }).click();
    const adding = inbox.deviceWindow;
    for (const [i, value] of device(serial).entries()) await adding.getByLabel(deviceLabels[i]).fill(value);
    const save = inbox.page.waitForResponse(r => r.url().endsWith('/api/Device/PostOne'));
    await adding.getByRole('button', { name: 'Agregar equipo' }).click();
    expect((await save).ok()).toBe(true);
    await expect(adding).toBeHidden();
  }

  test('the "+" of the devices adds a device, and the inbox shows it after a reload', async () => {
    const serial = unique('EQ');
    await addDevice(serial);
    await expect(inbox.deviceRow(serial)).toBeVisible();

    await inbox.reloadAndOpen(order);
    await expect(inbox.deviceRow(serial).getByRole('cell')).toHaveText(device(serial));
  });

  test('the device added with the "+" is saved: the administrator sees it in the list of all the orders', async ({ browser }) => {
    const serial = unique('EQ');
    await addDevice(serial);

    const other = await browser.newContext();
    try {
      const all = new OrdersScreen(await other.newPage(), '/ticket');
      await signIn(all.page, 'admin');
      await all.reloadAndOpen(order);
      await expect(all.deviceRow(serial)).toBeVisible();
      for (const value of device(serial)) await expect(all.deviceRow(serial)).toContainText(value);
    } finally {
      await other.close();
    }
  });

  test('a part is added; the technician has no controls to edit or delete it', async () => {
    const serial = unique('PZ');
    await inbox.reloadAndOpen(order);
    await inbox.tab('Partes utilizadas');
    await inbox.parts.locator('thead .fa-plus').click();
    await inbox.addingPart.getByRole('spinbutton').fill('3');
    await inbox.addingPart.getByRole('textbox').nth(0).fill(serial);
    await inbox.addingPart.getByRole('textbox').nth(1).fill('Rodillo inventado');
    await inbox.addingPart.locator('button:has(.fa-check)').click();
    await expect(inbox.partRow(serial)).toBeVisible();

    await inbox.reloadAndOpen(order);
    await inbox.tab('Partes utilizadas');
    await expect(inbox.partRow(serial).getByRole('cell')).toHaveText(['3', serial, 'Rodillo inventado']);
    await expect(inbox.partRow(serial).getByTitle('editar')).toHaveCount(0);
    await expect(inbox.partRow(serial).getByTitle('eliminar')).toHaveCount(0);
  });

  test('an activity is written and stays', async () => {
    const text = unique('Se reviso el equipo inventado');
    await inbox.reloadAndOpen(order);
    await inbox.tab('Actividades');
    await inbox.activities.getByPlaceholder('Escribe una actividad').fill(text);
    await inbox.activities.getByRole('button', { name: 'Colocar actividad' }).click();
    await expect(inbox.activities.locator('.box-comment')).toContainText([text]);

    await inbox.reloadAndOpen(order);
    await inbox.tab('Actividades');
    await expect(inbox.activities.locator('.box-comment')).toHaveCount(1);
    await expect(inbox.activities.locator('.box-comment')).toContainText(text);
    await expect(inbox.activities.locator('.box-comment')).toContainText('Tecnico Ficticio');
  });

  test('the order moves to Completado', async ({ page, admin, technician }) => {
    await admin.setDates(order);
    await technician.addActivity(order, 'Trabajo inventado terminado');
    await inbox.reloadAndOpen(order);
    await expect(inbox.state).toHaveValue('Abierto');
    await inbox.saved(async () => {
      await inbox.state.selectOption('Completado');
      await answer(page, 'No, ya está completo');
    });
    await expect(inbox.state).toHaveValue('Completado');

    await inbox.load();
    await expect(inbox.row(order)).toContainText('Completado');
    await inbox.open(order);
    await expect(inbox.state).toHaveValue('Completado');
  });
});

test.describe('Buzón as an administrator', () => {
  test('a part of an own order is edited and then deleted', async ({ page, admin }) => {
    const order = await admin.createOrder(admin);
    const before = unique('PZ');
    const after = unique('PZ-editada');
    await admin.addPart(order, before);
    const inbox = new OrdersScreen(page, '/inbox');
    await signIn(page, 'admin');

    await inbox.reloadAndOpen(order);
    await inbox.tab('Partes utilizadas');
    await inbox.partRow(before).getByTitle('editar').click();
    // The card turns into the form of the part.
    const edit = inbox.editingPart;
    await expect(edit.getByRole('textbox').nth(0)).toHaveValue(before);
    await edit.getByRole('spinbutton').fill('7');
    await edit.getByRole('textbox').nth(0).fill(after);
    await edit.getByRole('textbox').nth(1).fill('Descripcion editada');
    await edit.getByRole('button', { name: 'Guardar parte' }).click();
    await expect(page.locator('.hd-toast').filter({ hasText: 'Se modificó correctamente.' })).toBeVisible();

    await inbox.reloadAndOpen(order);
    await inbox.tab('Partes utilizadas');
    await expect(inbox.partRow(after).getByRole('cell')).toHaveText(['7', after, 'Descripcion editada', /Editar\s+Eliminar/]);
    await expect(inbox.partRow(before)).toHaveCount(0);

    await inbox.partRow(after).getByTitle('eliminar').click();
    await expect(page.locator('#modalclient4').getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await answer(page, 'Eliminar parte');
    await expect(inbox.partRow(after)).toHaveCount(0);

    await inbox.reloadAndOpen(order);
    await inbox.tab('Partes utilizadas');
    // Only the hidden row to add one is left.
    await expect(inbox.parts.locator('tbody tr')).toHaveCount(1);
  });
});
