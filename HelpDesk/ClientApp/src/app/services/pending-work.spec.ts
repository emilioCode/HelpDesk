import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { installPageBehaviors } from '../ui/page-behaviors';
import { App, openApp, openOrder } from '../testing/app-testing';
import { page, press, typeIn, USERS, reply, shownDialog } from '../testing/screen-testing';
import { chooseType } from '../testing/orders-testing';

// Nothing half done is lost: leaving by the chat, by the menu or by the browser asks first.

let app: App;
const W = 'app-waiting #modal-default ';
const ACTIVITY = W + 'input[placeholder^="Escribe una actividad"]';
const DESCRIPTION = W + 'textarea[formcontrolname=descripcion]';
// The question and what is told while saving are dialogs of the page, outside the application element.
const dialog = () => document.querySelector<HTMLElement>('dialog.hd-leave[open]');
const lines = () => Array.from(app.element.querySelectorAll('.hd-chat-line')).map(p => p.textContent!.trim());
const value = (selector: string) => app.element.querySelector<HTMLInputElement>(selector)!.value;
const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
/** Follows an entry of the menu, as with the keyboard. */
const menu = async (label: string) => { press(app, label, 'app-menu'); await app.pause(); };
const back = async () => { TestBed.inject(Location).back(); await app.pause(); };
const chat = async (text: string) => {
  if (!app.element.querySelector('.hd-chat')) { press(app, '.hd-fab'); }
  typeIn(app, '.hd-chat input', text);
  app.element.querySelector('.hd-chat form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await app.settle();
};
/** Types without leaving the field: the change has not happened yet. */
const typing = (selector: string, text: string) => {
  const field = app.element.querySelector<HTMLInputElement>(selector)!;
  field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); app.detect();
};
const plus = (table: string) => { app.element.querySelector<HTMLElement>(W + table + ' th:not([hidden]) button.btn-link')!.click(); app.detect(); };

// Each test starts the whole application: on a busy machine the usual 5 seconds are not enough.
describe('work in progress', { timeout: 30000 }, () => {
  beforeAll(() => installPageBehaviors());
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(async () => { await app.close(); TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('an order that was only looked at does not ask anything', async () => {
    app = await openApp('/ticket?orden=5');
    expect(app.pending.atRisk).toBe(false);
    expect(unload()).toBe(false);
    await menu('Clientes');
    expect(dialog()).toBeNull();
    expect(app.router.url).toBe('/costumer');
  });

  it('the dates the window shortens to their day are not a change', async () => {
    app = await openApp('/ticket?orden=9');
    expect(value(W + '[formcontrolname=fechaInicio]')).toBe('2026-12-21');
    expect(value(W + '[formcontrolname=fechaTermino]')).toBe('2026-12-22');
    expect(app.pending.atRisk).toBe(false);
    await menu('Clientes');
    expect(dialog()).toBeNull();
    app.noSave();
    expect(app.router.url).toBe('/costumer');
  });

  describe('from the menu', () => {
    beforeEach(async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'Se pidió la pieza');
      await menu('Clientes');
    });

    it('asks, and nothing moves until there is an answer', () => {
      expect(dialog()!.getAttribute('role')).toBe('alertdialog');
      expect(dialog()!.textContent).toContain('Tiene cambios sin guardar en la orden No. 5.');
      expect(document.activeElement!.textContent).toBe('Quedarme');
      expect(app.router.url).toBe('/ticket?orden=5');
      app.noSave();
    });

    it('"Quedarme" leaves everything as it was', async () => {
      press(page(), 'Quedarme', 'dialog.hd-leave[open]');
      await app.pause();
      expect(dialog()).toBeNull();
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(openOrder(app)).toBe('5');
      expect(value(ACTIVITY)).toBe('Se pidió la pieza');
    });

    it('Escape is the same as "Quedarme"', async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await app.pause();
      expect(dialog()).toBeNull();
      expect(value(ACTIVITY)).toBe('Se pidió la pieza');
    });

    it('the keyboard stays in the question', () => {
      const tab = (shiftKey = false) => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })); return document.activeElement!.textContent; };
      expect([tab(), tab(), tab(), tab(true)]).toEqual(['Seguir sin guardar', 'Guardar y seguir', 'Quedarme', 'Guardar y seguir']);
    });

    it('"Seguir sin guardar" goes and saves nothing', async () => {
      press(page(), 'Seguir sin guardar', 'dialog.hd-leave[open]');
      await app.settle();
      expect(app.router.url).toBe('/costumer');
      app.noSave();
      await app.go('/ticket?orden=5');
      expect(value(ACTIVITY)).toBe('');
    });

    it('"Guardar y seguir" saves it as the window does, and then goes', async () => {
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(dialog()!.textContent).toContain('Guardando…');
      const sent = await app.save('api/Trace');
      expect(sent).toMatchObject({ texto: 'Se pidió la pieza', idSolicitud: 1 });
      expect(app.router.url).toBe('/costumer');
      expect(dialog()).toBeNull();
    });

    it('stays and says so when it could not be saved, with everything in its place', async () => {
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      await app.save('api/Trace', 400);
      expect(app.notify).toHaveBeenCalledWith('Aviso', 'El servidor dijo que no', 'warning');
      expect(dialog()!.textContent).toContain('No se pudo guardar');
      expect(app.router.url).toBe('/ticket?orden=5');
      press(page(), 'Entendido', 'dialog.hd-leave[open]');
      expect(dialog()).toBeNull();
      expect(value(ACTIVITY)).toBe('Se pidió la pieza');
      expect(app.pending.atRisk).toBe(true);
    });

    it('asking for another screen meanwhile asks again, for that one', async () => {
      await menu('Calendario');
      expect(document.querySelectorAll('dialog.hd-leave[open]').length).toBe(1);
      press(page(), 'Seguir sin guardar', 'dialog.hd-leave[open]');
      await app.settle();
      expect(app.router.url).toBe('/calendar');
    });
  });

  describe('from the address', () => {
    it('the back button of the browser asks, and staying leaves the address and the window as they were', async () => {
      app = await openApp('/calendar');
      await app.go('/ticket');
      await app.go('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      const location = TestBed.inject(Location);
      await back();
      expect(dialog()).not.toBeNull();
      press(page(), 'Quedarme', 'dialog.hd-leave[open]');
      await app.pause();
      expect(location.path()).toBe('/ticket?orden=5');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(openOrder(app)).toBe('5');
      // The history is where it was: going back again leads to the same place.
      await back();
      press(page(), 'Seguir sin guardar', 'dialog.hd-leave[open]');
      await app.settle();
      expect(location.path()).toBe('/ticket');
      expect(openOrder(app)).toBeNull();
      await back();
      await app.settle();
      expect(location.path()).toBe('/calendar');
    });

    it('from one order to another of the same screen asks too', async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      app.router.navigateByUrl('/ticket?orden=7');
      await app.pause();
      expect(dialog()).not.toBeNull();
      expect(openOrder(app)).toBe('5');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      await app.save('api/Trace');
      expect(app.router.url).toBe('/ticket?orden=7');
      expect(openOrder(app)).toBe('7');
      expect(value(ACTIVITY)).toBe('');
    });

    it('does not ask when the window stays, nor when the person closes it', async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      await app.go('/ticket?q=Bufete&orden=5');
      expect(dialog()).toBeNull();
      expect(value(ACTIVITY)).toBe('a medias');
      press(app, 'Cerrar', W + '.hd-dialog-foot');
      await app.pause();
      expect(dialog()).toBeNull();
      expect(app.router.url).toBe('/ticket?q=Bufete');
      expect(app.pending.atRisk).toBe(false);
    });

    it('loading another page lets the browser ask, only when there is something to lose', async () => {
      app = await openApp('/ticket?orden=5');
      expect(unload()).toBe(false);
      typeIn(app, ACTIVITY, 'a medias');
      expect(unload()).toBe(true);
      typeIn(app, ACTIVITY, '');
      typeIn(app, W + '[formcontrolname=fechaTermino]', '2026-10-09');
      expect(unload()).toBe(true);
      await app.save('Ticket/EDIT/EDITAR');
      expect(unload()).toBe(false);
    });

    it('nobody is asked when the session ends', async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      app.service.closeSession();
      await app.pause();
      expect(dialog()).toBeNull();
      expect(app.element.querySelector('app-login')).not.toBeNull();
    });

    describe('and the link to return to after signing in again', () => {
      const RETURN = 'ng2-webstorage|returnTo';
      const signIn = () => { vi.spyOn(app.service, 'reload').mockImplementation(() => { }); app.service.setUser({ ...USERS.admin }); };
      beforeEach(async () => { app = await openApp('/ticket?orden=5'); typeIn(app, ACTIVITY, 'a medias'); });

      it('an expired session does not ask, and the person returns to the order', async () => {
        app.service.expireSession();
        await app.pause();
        expect(dialog()).toBeNull();
        expect(app.element.querySelector('app-login')).not.toBeNull();
        expect(unload()).toBe(false);
        signIn();
        expect(sessionStorage.getItem(RETURN)).toBe(JSON.stringify('/ticket?orden=5'));
      });

      it('one that expires with the question open closes it, and returns to the order too', async () => {
        await menu('Clientes');
        expect(dialog()).not.toBeNull();
        app.service.expireSession();
        await app.pause();
        expect(dialog()).toBeNull();
        expect(unload()).toBe(false);
        signIn();
        expect(sessionStorage.getItem(RETURN)).toBe(JSON.stringify('/ticket?orden=5'));
      });

      it('signing out does not ask, and does not keep the order for the next person', async () => {
        app.service.closeSession();
        await app.pause();
        expect(dialog()).toBeNull();
        expect(unload()).toBe(false);
        signIn();
        expect(sessionStorage.getItem(RETURN)).toBeNull();
      });
    });
  });

  describe('from the chat', () => {
    beforeEach(async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      await chat('horizonte');
      press(app, /RNC 130000022/);
      await app.pause();
    });
    const NAME = 'Tiene cambios sin guardar en la orden No. 5. ¿Qué hago antes de salir?';

    it('asks in the conversation and loses nothing', () => {
      expect(lines().at(-1)).toBe(NAME);
      expect(shownDialog()).toMatchObject({ title: 'Cambios sin guardar', buttons: ['Quedarme', 'Seguir sin guardar', 'Guardar y seguir'] });
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(value(ACTIVITY)).toBe('a medias');
      expect(document.activeElement!.textContent).toBe('Quedarme');
    });

    it('"Quedarme"', async () => {
      await reply('Quedarme');
      await app.settle();
      expect(lines().slice(-2)).toEqual(['Quedarme', 'Bien, sigue en la orden No. 5.']);
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(openOrder(app)).toBe('5');
      expect(value(ACTIVITY)).toBe('a medias');
      expect(shownDialog()).toBeNull();
    });

    it('"Seguir sin guardar"', async () => {
      await reply('Seguir sin guardar');
      await app.settle();
      app.noSave();
      expect(app.router.url).toBe('/costumer?q=Colegio%20Horizonte');
      expect(dialog()).toBeNull();
    });

    it('"Guardar y seguir"', async () => {
      await reply('Guardar y seguir');
      await app.pause();
      expect(lines().at(-1)).toBe('Espero a que se termine de guardar la orden No. 5…');
      expect(app.router.url).toBe('/ticket?orden=5');
      await app.save('api/Trace');
      expect(lines()).toContain('Se guardó. Sigo.');
      expect(app.router.url).toBe('/costumer?q=Colegio%20Horizonte');
      press(app, 'Volver a la orden No. 5');
      await app.settle();
      expect(openOrder(app)).toBe('5');
    });

    it('"Guardar y seguir" stays when the server refuses', async () => {
      await reply('Guardar y seguir');
      await app.pause();
      await app.save('api/Trace', 400);
      expect(lines().at(-1)).toBe('No se pudo guardar. Sigue en la orden No. 5.');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(value(ACTIVITY)).toBe('a medias');
    });
  });

  describe('while it is being saved', () => {
    beforeEach(async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, DESCRIPTION, 'Pantalla cambiada');
    });

    it('the chat waits for it to end, and then goes', async () => {
      await chat('por aprobar');
      expect(lines().at(-1)).toBe('Espero a que se termine de guardar la orden No. 5…');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(await app.save('Ticket/EDIT/EDITAR')).toMatchObject({ descripcion: 'Pantalla cambiada' });
      expect(lines()).toContain('Se guardó. Sigo.');
      expect(shownDialog()).toBeNull();
      expect(app.router.url).toBe('/finished');
    });

    it('the menu waits too', async () => {
      await menu('Clientes');
      expect(dialog()!.textContent).toContain('Guardando…');
      expect(app.router.url).toBe('/ticket?orden=5');
      await app.save('Ticket/EDIT/EDITAR');
      expect(app.router.url).toBe('/costumer');
      expect(dialog()).toBeNull();
    });

    it('if it fails the person stays, is told, and the order goes back to what is saved', async () => {
      await chat('por aprobar');
      await app.save('Ticket/EDIT/EDITAR', 400);
      expect(lines().at(-1)).toBe('No se pudo guardar. Sigue en la orden No. 5.');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(value(DESCRIPTION)).toBe('Laptop con pantalla dañada');
      expect(app.pending.atRisk).toBe(false);
      expect(unload()).toBe(false);
      await chat('por aprobar');
      expect(shownDialog()).toBeNull();
      app.noSave();
      expect(app.router.url).toBe('/finished');
    });

    it('a notice that arrives meanwhile does not leave the refused text in the window', async () => {
      app.hub.emit('refresh', 'ticket', 1, 4, 1);
      await app.settle();
      expect(value(DESCRIPTION)).toBe('Pantalla cambiada');
      await app.save('Ticket/EDIT/EDITAR', 400);
      expect(value(DESCRIPTION)).toBe('Laptop con pantalla dañada');
      expect(app.pending.atRisk).toBe(false);
    });

    it('a refused change keeps the activity that was being written', async () => {
      typeIn(app, ACTIVITY, 'a medias');
      await app.save('Ticket/EDIT/EDITAR', 400);
      expect(value(DESCRIPTION)).toBe('Laptop con pantalla dañada');
      expect(value(ACTIVITY)).toBe('a medias');
      expect(app.pending.atRisk).toBe(true);
    });

    it('from the menu, if it fails, the person stays and is told', async () => {
      await menu('Clientes');
      await app.save('Ticket/EDIT/EDITAR', 500);
      expect(dialog()!.textContent).toContain('No se pudo guardar');
      expect(app.router.url).toBe('/ticket?orden=5');
    });
  });

  describe('what counts as not saved in an order', () => {
    const leave = async () => { await menu('Clientes'); press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause(); };

    it('a description that is still being typed; leaving without saving does not leave it in the list', async () => {
      app = await openApp('/ticket?orden=5');
      typing(DESCRIPTION, 'a medio escribir');
      app.router.navigateByUrl('/ticket?orden=7');
      await app.pause();
      press(page(), 'Seguir sin guardar', 'dialog.hd-leave[open]');
      await app.settle();
      await app.go('/ticket?orden=5');
      expect(value(DESCRIPTION)).toBe('Laptop con pantalla dañada');
      expect(app.pending.atRisk).toBe(false);
    });

    it('not a state the server refused: the order goes back to the one it had', async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, W + '[formcontrolname=estado]', 'Abierto');
      await reply('Reabrir orden');
      await app.save('Ticket/EDIT/ESTADO', 400);
      expect(value(W + '[formcontrolname=estado]')).toBe('en Proceso');
      expect(app.pending.atRisk).toBe(false);
      await menu('Clientes');
      expect(dialog()).toBeNull();
      expect(app.router.url).toBe('/costumer');
    });

    it('not a change the person says no to', async () => {
            app = await openApp('/ticket?orden=5');
      typeIn(app, W + '[formcontrolname=estado]', 'Abierto');
      await reply('Cancelar');
      await app.save('Ticket/EDIT/NOCHANGEPLEASE');
      expect(value(W + '[formcontrolname=estado]')).toBe('en Proceso');
      expect(app.pending.atRisk).toBe(false);
    });

    it('a description refused when leaving: the person stays, with what is saved, and can then go', async () => {
      app = await openApp('/ticket?orden=5');
      typing(DESCRIPTION, 'a medio escribir');
      expect(app.pending.atRisk).toBe(true);
      await leave();
      await app.save('Ticket/EDIT/EDITAR', 400);
      expect(dialog()!.textContent).toContain('No se pudo guardar');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(value(DESCRIPTION)).toBe('Laptop con pantalla dañada');
      press(app, 'Entendido');
      await menu('Clientes');
      expect(dialog()).toBeNull();
      expect(app.router.url).toBe('/costumer');
    });

    it('a state still waiting for its question is not changed by leaving: the question goes and the order stays as it was', async () => {
      app = await openApp('/ticket');
      app.router.navigateByUrl('/ticket?orden=9');
      await app.pause();
      app.http.expectOne(r => r.url.includes('/Trace/')).flush({ data: [{ id: 1, texto: 'Se revisó', fecha: '2026-12-21', hora: '09:00', idUsuario: 2, tipo: 'text' }] });
      await app.settle();
      typeIn(app, W + '[formcontrolname=estado]', 'Completado');
      expect(shownDialog()!.title).toBe('¿Utilizó partes o repuestos?');
      await menu('Clientes');
      await app.settle();
      expect(shownDialog()).toBeNull();
      app.noSave();
      expect(app.router.url).toBe('/costumer');
      await app.go('/ticket?orden=9');
      expect(value(W + '[formcontrolname=estado]')).toBe('Abierto');
    });

    it('a device being written', async () => {
      app = await openApp('/ticket?orden=5');
      plus('.hd-devices');
      expect(app.pending.atRisk).toBe(false);
      typeIn(app, W + '.hd-devices [formcontrolname=marca]', 'Lenovo');
      await leave();
      // The window refuses it: the rest of the device is missing.
      expect(app.notify).toHaveBeenCalledWith(app.service.messages.titleRequiredFields, app.service.messages.deviceDataRequired, 'info');
      expect(dialog()!.textContent).toContain('No se pudo guardar');
      press(app, 'Entendido');
      expect(value(W + '.hd-devices [formcontrolname=marca]')).toBe('Lenovo');
      for (const [name, text] of [['descripcion', 'Laptop'], ['fallaReportada', 'No enciende'], ['modelo', 'E14'], ['noSerial', 'SN1']]) { typeIn(app, W + `.hd-devices [formcontrolname=${name}]`, text); }
      await leave();
      await app.save('Device/PostOne', 500);
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(app.pending.atRisk).toBe(true);
      press(app, 'Entendido');
      await leave();
      expect(await app.save('Device/PostOne')).toMatchObject({ marca: 'Lenovo', idSolicitud: 1 });
      expect(app.router.url).toBe('/costumer');
    });

    it('a part being written, together with an activity: both are saved, one after the other', async () => {
      app = await openApp('/ticket?orden=5');
      plus('.hd-parts');
      for (const [name, text] of [['cantidad', '2'], ['noSerial', 'RAM-1'], ['descripcion', 'Memoria']]) { typeIn(app, W + `.hd-parts [formcontrolname=${name}]`, text); }
      typeIn(app, ACTIVITY, 'Se cambió la memoria');
      await leave();
      app.http.expectNone(r => r.url.endsWith('api/Part'));
      await app.save('api/Trace');
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(await app.save('api/Part')).toMatchObject({ noSerial: 'RAM-1', idSolicitud: 1 });
      expect(app.router.url).toBe('/costumer');
    });

    it('a saved part or device changed in its own window', async () => {
      const part = { id: 7, cantidad: 2, noSerial: 'LCD-1', descripcion: 'Pantalla' };
      const device = { id: 5, descripcion: 'Laptop', fallaReportada: 'No enciende', marca: 'Lenovo', modelo: 'E14', noSerial: 'SN1' };
      app = await openApp('/ticket');
      app.router.navigateByUrl('/ticket?orden=5');
      await app.pause();
      app.http.expectOne(r => r.url.includes('/Part/')).flush([part]);
      app.http.expectOne(r => r.url.includes('/Device/')).flush([device]);
      await app.settle();
      app.element.querySelector<HTMLElement>('[data-target="#modalclient3"]')!.click(); app.detect();
      expect(app.pending.atRisk).toBe(false);
      typeIn(app, '#modalclient3 [formcontrolname=descripcion]', 'Pantalla nueva');
      expect(app.pending.atRisk).toBe(true);
      await leave();
      expect(await app.save('Part/Put')).toMatchObject({ id: 7, descripcion: 'Pantalla nueva' });
      expect(app.router.url).toBe('/costumer');
    });

    it('is not lost when somebody else saves something in the same order', async () => {
      app = await openApp('/ticket?orden=5');
      typeIn(app, ACTIVITY, 'a medias');
      typing(DESCRIPTION, 'a medio escribir');
      app.hub.emit('refresh', 'ticket', 1, 4, 1);
      await app.settle();
      expect(value(ACTIVITY)).toBe('a medias');
      expect(value(DESCRIPTION)).toBe('a medio escribir');
      expect(app.pending.atRisk).toBe(true);
    });
  });

  describe('a new order', () => {
    beforeEach(async () => {
      app = await openApp('/ticket');
      press(app, 'Crear orden');
      await app.settle();
    });
    const fill = () => {
      typeIn(app, W + '[formcontrolname=idCliente]', '2');
      chooseType(app, 'Servicio a Domicilio', 'app-waiting #modal-default');
      typeIn(app, W + '[formcontrolname=tipoServicio]', 'Renta');
      typeIn(app, W + '[placeholder="Falla Reportada"]', 'No enciende');
    };

    it('empty has nothing to lose', async () => {
      expect(app.pending.atRisk).toBe(false);
      await menu('Clientes');
      expect(app.router.url).toBe('/costumer');
    });

    it('incomplete cannot be saved: the window says what is missing and the person stays', async () => {
      typeIn(app, W + '[formcontrolname=idCliente]', '2');
      await menu('Clientes');
      expect(dialog()!.textContent).toContain('la orden nueva');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      expect(app.notify).toHaveBeenCalledWith(app.service.messages.titleRequiredFields, app.service.messages.completeMinimumOrderData, 'warning');
      expect(app.router.url).toBe('/ticket');
      app.noSave();
      expect(app.pending.atRisk).toBe(true);
    });

    it('complete is created before leaving', async () => {
      fill();
      await menu('Clientes');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      expect(await app.save('api/Ticket')).toMatchObject({ idCliente: '2', descripcion: 'No enciende' });
      expect(app.router.url).toBe('/costumer');
    });

    it('of the workshop goes with its devices, and leaves only when they are saved too', async () => {
      typeIn(app, W + '[formcontrolname=idCliente]', '2');
      chooseType(app, 'Servicio Taller', 'app-waiting #modal-default');
      typeIn(app, W + '[formcontrolname=tipoServicio]', 'Renta');
      plus('.hd-devices');
      for (const name of ['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial']) { typeIn(app, W + `.hd-devices [formcontrolname=${name}]`, 'x'); }
      await menu('Clientes');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      await app.save('api/Ticket');
      expect(app.router.url).toBe('/ticket');
      await app.save('Device/PostArray', 500);
      expect(app.router.url).toBe('/ticket');
      press(app, 'Entendido');
      expect(app.pending.atRisk).toBe(true);
      await menu('Clientes');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
      await app.pause();
      expect((await app.save('Device/PostArray')).length).toBe(1);
      expect(app.router.url).toBe('/costumer');
    });

    it('with a new customer half written, saves the customer first', async () => {
      fill();
      press(app, /Desea validar/); await app.settle();
      press(app, /agregar cliente/, '#modalclient');
      typeIn(app, '#modalclient2 [formcontrolname=nombre]', 'Cliente nuevo');
      await menu('Clientes');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause();
      app.noSave();
      press(app, 'Entendido');
      typeIn(app, '#modalclient2 [formcontrolname=rnc]', '999');
      await menu('Clientes');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause();
      expect(await app.save('api/Costumer')).toMatchObject({ nombre: 'Cliente nuevo' });
      await app.save('api/Ticket');
      expect(app.router.url).toBe('/costumer');
    });
  });

  describe('the forms of the other screens', () => {
    it('a customer half edited asks, and is saved', async () => {
      app = await openApp('/costumer');
      app.element.querySelector<HTMLElement>('app-costumer tbody a.btn-link')!.click();
      await app.settle();
      expect(app.pending.atRisk).toBe(false);
      typeIn(app, 'app-costumer [formcontrolname=nombre]', '');
      await menu('Calendario');
      expect(dialog()!.textContent).toContain('la ficha del cliente');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause();
      app.noSave();
      press(app, 'Entendido');
      typeIn(app, 'app-costumer [formcontrolname=nombre]', 'Otro nombre');
      await menu('Calendario');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause();
      expect(await app.save('Costumer/Put/2')).toMatchObject({ nombre: 'Otro nombre' });
      expect(app.router.url).toBe('/calendar');
      await new Promise(r => setTimeout(r, 200));
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(0);
    });

    it('a user half created asks', async () => {
      app = await openApp('/user');
      press(app, 'Crear usuario'); await app.settle();
      typeIn(app, 'app-user [formcontrolname=nombre]', 'Nuevo');
      await menu('Calendario');
      expect(dialog()!.textContent).toContain('la ficha del usuario');
      press(page(), 'Seguir sin guardar', 'dialog.hd-leave[open]'); await app.settle();
      expect(app.router.url).toBe('/calendar');
    });

    it('a company half created asks', async () => {
      app = await openApp('/business', USERS.root);
      press(app, 'Crear entidad'); await app.settle();
      expect(app.pending.atRisk).toBe(false);
      typeIn(app, 'app-empresa [formcontrolname=razonSocial]', 'Nueva');
      await menu('Calendario');
      expect(dialog()!.textContent).toContain('la ficha de la empresa');
      press(page(), 'Quedarme', 'dialog.hd-leave[open]'); await app.pause();
      expect(app.router.url).toBe('/business');
      expect(value('app-empresa [formcontrolname=razonSocial]')).toBe('Nueva');
    });

    it('a new password asks, until it is saved', async () => {
      app = await openApp('/calendar');
      app.router.navigateByUrl('/profile'); await app.pause();
      app.http.match(r => r.url.endsWith('User/2/UNIQUE')).forEach(r => r.flush([{ ...USERS.admin }]));
      app.http.match(r => r.url.endsWith('Business/2')).forEach(r => r.flush([{ id: 1, image: null }]));
      await app.settle();
      typeIn(app, 'app-profile [formcontrolname=contrasena]', 'clave-nueva');
      typeIn(app, 'app-profile [formcontrolname=confirmacion]', 'clave-nueva');
      await menu('Calendario');
      expect(dialog()!.textContent).toContain('la contraseña nueva');
      press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]'); await app.pause();
      const request = app.http.expectOne(r => r.url.endsWith('User/Put/2'));
      expect(request.request.body.contrasena).toBe('clave-nueva');
      request.flush({ code: '1', title: 'Guardado', message: '', icon: 'success' });
      await app.pause();
      app.http.match(r => r.method === 'GET').forEach(r => r.flush([{ ...USERS.admin, id: 1 }]));
      await app.settle();
      expect(app.router.url).toBe('/calendar');
    });
  });
});
