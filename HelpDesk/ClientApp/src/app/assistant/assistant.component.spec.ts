import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AuthGuard } from '../services/auth.guard';
import { navGroups } from '../components/shared/menu/nav-items';
import { FilterPipe } from '../pipes/filter.pipe';
import { installPageBehaviors } from '../ui/page-behaviors';
import { ALL_ORDERS, App, CUSTOMERS, openApp, openOrder, orderWindow } from '../testing/app-testing';
import { press, typeIn, USERS } from '../testing/screen-testing';
import { monthName } from './assistant-rules';

let app: App;
const chat = () => app.element.querySelector<HTMLElement>('.hd-chat');
const fab = () => app.element.querySelector<HTMLElement>('.hd-fab')!;
const lines = () => Array.from(app.element.querySelectorAll('.hd-chat-line')).map(p => p.textContent!.trim());
const last = () => lines().at(-1);
const options = () => Array.from(app.element.querySelectorAll('.hd-chat-options button')).map(b => b.textContent!.replace(/\s+/g, ' ').trim());
const chips = () => Array.from(app.element.querySelectorAll('.hd-chat-chips button')).map(b => b.textContent!.trim());
const moves = () => Array.from(app.element.querySelectorAll('.hd-chat-move')).map(b => b.textContent!.replace(/\s+/g, ' ').trim());
const submit = () => app.element.querySelector('.hd-chat form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

async function start(url = '/ticket', user: any = USERS.admin) {
  app = await openApp(url, user);
  press(app, '.hd-fab');
  await app.pause();
}
/** Writes the question and sends it; the server has not answered yet. */
async function say(text: string) {
  typeIn(app, '.hd-chat input', text);
  submit();
  await app.pause();
}
async function ask(text: string) { await say(text); await app.settle(); }
const listed = () => Array.from(app.element.querySelectorAll('#example2 tbody tr')).length;

// Each test starts the whole application: on a busy machine the usual 5 seconds are not enough.
describe('the assistant', { timeout: 30000 }, () => {
  beforeAll(() => installPageBehaviors());
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true)); });
  afterEach(async () => { await app.close(); TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); history.pushState({}, '', '/'); });

  describe('where it is', () => {
    it('is on the signed-in screens, closed', async () => {
      app = await openApp('/calendar');
      expect(fab().getAttribute('aria-expanded')).toBe('false');
      expect(chat()).toBeNull();
    });

    it('is not on the sign in', async () => {
      app = await openApp('/', null);
      expect(app.element.querySelector('app-login')).not.toBeNull();
      expect(fab()).toBeNull();
    });

    it('is not on the page of the customer, even for somebody who is signed in', async () => {
      history.pushState({}, '', '/t/abc');
      app = await openApp('/t/abc');
      expect(app.element.querySelector('app-assistant')).toBeNull();
      expect(fab()).toBeNull();
    });
  });

  describe('opening and closing', () => {
    it('is a labelled dialog with a live log, and takes the keyboard to the question', async () => {
      await start();
      expect(chat()!.getAttribute('role')).toBe('dialog');
      expect(document.getElementById(chat()!.getAttribute('aria-labelledby')!)!.textContent).toBe('Asistente');
      const log = chat()!.querySelector('[role=log]')!;
      expect(log.getAttribute('aria-live')).toBe('polite');
      expect(document.activeElement).toBe(chat()!.querySelector('input'));
      expect(fab().getAttribute('aria-expanded')).toBe('true');
      expect(lines()[0]).toContain('Hola, Ana.');
    });

    it('Escape closes it and returns the keyboard to the button, without reaching the windows behind', async () => {
      await start();
      const behind = vi.fn();
      document.addEventListener('keydown', behind);
      chat()!.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      app.detect();
      document.removeEventListener('keydown', behind);
      expect(chat()).toBeNull();
      expect(document.activeElement).toBe(fab());
      expect(behind).not.toHaveBeenCalled();
    });

    it('the cross closes it and returns the keyboard to the button; what was said is still there', async () => {
      await start();
      await ask('ayuda');
      press(app, '.hd-chat-close');
      expect(chat()).toBeNull();
      expect(document.activeElement).toBe(fab());
      press(app, '.hd-fab');
      expect(lines()).toContain('ayuda');
    });

    it('with an order open, the page is in the state that moves the window aside, only while the chat is open', async () => {
      // The same condition as the rule in styles/ui.css; where things end up needs a real browser.
      const aside = () => document.querySelector('body:has(.hd-chat) .modal.in');
      app = await openApp('/ticket?orden=5');
      expect(aside()).toBeNull();
      press(app, '.hd-fab');
      expect(aside()).toBe(orderWindow(app));
      press(app, '.hd-chat-close');
      expect(aside()).toBeNull();
      expect(openOrder(app)).toBe('5');
    });

    it('never says that it is an artificial intelligence', async () => {
      await start();
      await ask('ayuda');
      expect(chat()!.textContent).not.toMatch(/\bIA\b|inteligencia|\bAI\b/i);
    });
  });

  describe('orders', () => {
    it('finds an order by its number and takes the person to it', async () => {
      await start('/calendar');
      await say('orden 5');
      expect(last()).toBe('Escribiendo…');
      await app.settle();
      expect(lines()).not.toContain('Escribiendo…');
      expect(options()).toEqual(['Orden No. 5 · Bufete AlmonteServicio TallerEn proceso']);
      press(app, /Orden No. 5/);
      await app.settle();
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(openOrder(app)).toBe('5');
      expect(last()).toBe('Abrí la orden No. 5.');
    });

    it('says when there is no such order', async () => {
      await start();
      await ask('#777');
      expect(last()).toBe('No hay una orden No. 777 entre las que puede ver.');
      expect(options()).toEqual([]);
    });

    for (const [text, url, rows] of [['abiertas', '/ticket?q=Abierto', 2], ['En proceso', '/ticket?q=en%20Proceso', 1]] as [string, string, number][]) {
      it(`"${text}" searches the state in the list`, async () => {
        await start('/calendar');
        await ask(text);
        expect(app.router.url).toBe(url);
        expect(listed()).toBe(rows);
      });
    }

    for (const [text, url, title] of [
      ['mis pendientes', '/inbox', 'Buzón'], ['buzón', '/inbox', 'Buzón'],
      ['sin asignar', '/waiting', 'Ordenes pendiente por asignar'],
      ['sin asignar taller', '/waiting2', 'Ordenes de Servicio de Taller pendiente por asignar'],
      ['sin asignar domicilio', '/waiting3', 'Ordenes de Servicio a Domicilio pendiente por asignar'],
      ['por aprobar', '/finished', 'Ordenes Completadas'], ['completadas', '/finished', 'Ordenes Completadas']
    ]) {
      it(`"${text}" goes to ${url}`, async () => {
        await start('/calendar');
        await ask(text);
        expect(app.router.url).toBe(url);
        expect(app.element.querySelector('app-waiting .box-title')!.textContent).toBe(title);
      });
    }
  });

  describe('customers', () => {
    it('a name gives the customer and the orders, whatever the accents and the case', async () => {
      await start();
      await ask('HORIZÓNTE');
      expect(options()).toEqual([
        'Colegio HorizonteRNC 130000022 · 809-555-0122',
        'Orden No. 9 · Colegio HorizonteServicio a Domicilio · sin técnicoAbierto',
        'Orden No. 7 · Colegio HorizonteServicio TallerAbierto'
      ]);
      press(app, /RNC 130000022/);
      await app.settle();
      expect(app.router.url).toBe('/costumer?q=Colegio%20Horizonte');
      expect(app.element.querySelectorAll('app-costumer tbody tr').length).toBe(1);
    });

    it('a telephone or an RNC gives it too', async () => {
      await start();
      for (const q of ['8095550122', '555-0122', '130000022', '1 809 555 0122']) {
        await ask(q);
        expect(options().filter(o => o.startsWith('Colegio Horizonte')).length, q).toBeGreaterThan(0);
        expect(options().some(o => o.startsWith('Bufete')), q).toBe(false);
      }
      await ask('809-999-9999');
      expect(last()).toBe('Ningún cliente tiene ese teléfono o RNC.');
    });

    it('several customers are offered to choose, and each link leaves only that one on the screen', async () => {
      await start();
      await ask('clinica');
      expect(lines()).toContain('Encontré 2 clientes:');
      expect(options()).toEqual(['Clínica DentalRNC 130000033', 'Clínica CentralRNC 130000044']);
      expect(new FilterPipe().transform(CUSTOMERS, 'clinica').length).toBe(2);
    });

    it('the search box of the screen finds the same without accents', async () => {
      await start('/costumer?q=clinica');
      expect(app.element.querySelectorAll('app-costumer tbody tr').length).toBe(2);
    });

    it('points to the help when nothing is found or understood', async () => {
      await start();
      await ask('zzzz');
      expect(last()).toContain('No encontré «zzzz»');
      expect(last()).toContain('«ayuda»');
      await ask('ab');
      expect(last()).toBe('No entendí «ab». Escriba «ayuda» para ver ejemplos.');
    });

    it('shows what was written as text, never as markup', async () => {
      await start();
      await ask('<img src=x onerror=alert(1)>');
      expect(chat()!.querySelector('img')).toBeNull();
      expect(lines()).toContain('<img src=x onerror=alert(1)>');
    });

    it('says when the data cannot be read', async () => {
      await start();
      await say('horizonte');
      await app.settle(/Costumer/);
      expect(last()).toBe('No pude consultar los datos. Inténtelo de nuevo.');
      expect(lines()).not.toContain('Escribiendo…');
      await ask('orden 5');
      expect(options().length).toBe(1);
    });
  });

  describe('with many results', () => {
    const many = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
    const answer = async (path: RegExp, body: any) => { app.http.expectOne(r => path.test(r.url)).flush(body); await app.pause(); };

    it('offers the first ones and the list with all of them', async () => {
      await start('/calendar');
      await say('sucursal');
      await answer(/Costumer/, many(8, i => ({ id: 20 + i, nombre: 'Sucursal ' + i, rnc: '99' + i })));
      expect(options().length).toBe(6);
      expect(options().at(-1)).toContain('Ver todos en Clientes');
      await say('horizonte');
      await answer(/Costumer/, CUSTOMERS);
      await answer(/Ticket/, many(8, i => ({ ...ALL_ORDERS[1], id: 50 + i, noSecuencia: 50 + i })));
      expect(options().at(-1)).toBe('Ver todas en Órdenes de servicio8 órdenes');
      app.element.querySelectorAll<HTMLElement>('.hd-chat-options button')[options().length - 1].click();
      await app.settle();
      expect(app.router.url).toBe('/ticket?q=Colegio%20Horizonte');
    });
  });

  it('"usuario" searches the users', async () => {
    await start();
    await ask('usuario carlos');
    expect(app.router.url).toBe('/user?q=carlos');
    expect(app.element.querySelectorAll('app-user tbody tr').length).toBe(1);
  });

  it('"informe de" fills the dates of the last such month and the type, and searches', async () => {
    await start();
    await ask('informe de enero taller');
    const year = new Date().getFullYear();
    expect(app.router.url).toBe(`/report?tipo=taller&desde=${year}-01-01&hasta=${year}-01-31`);
    expect(Array.from(app.element.querySelectorAll<HTMLInputElement>('app-report input[type=date]')).map(i => i.value)).toEqual([`${year}-01-01`, `${year}-01-31`]);
    expect(app.asked).toContain('POST Ticket/GetJsonTicket');
    expect(last()).toBe(`Abrí el informe de enero de ${year}, taller.`);
  });

  describe('what each role has', () => {
    it('the guard, the menu and the assistant agree for every role', async () => {
      await start();
      const guard = TestBed.inject(AuthGuard);
      for (const user of Object.values(USERS)) {
        vi.spyOn(app.service, 'getUser').mockReturnValue(user);
        const seen = navGroups(app.service.getLevel(user.acceso)).flatMap(g => g.items.map(i => i.route));
        const all = navGroups(9).flatMap(g => g.items.map(i => i.route));
        expect(all.filter(route => guard.canOpen(route)), user.acceso).toEqual(seen);
      }
      vi.mocked(app.service.getUser).mockRestore();
    });

    it('suggests to an administrator everything', async () => {
      await start();
      expect(chips()).toEqual(['mis pendientes', 'abiertas', 'en proceso', 'sin asignar', 'sin asignar taller', 'por aprobar', 'informe de ' + monthName(new Date()), 'ayuda']);
      await ask('ayuda');
      expect(last()).toContain('usuarios');
      expect(last()).toContain('informes');
    });

    it('suggests to a moderator the lists, but neither users nor reports', async () => {
      await start('/ticket', USERS.moderator);
      expect(chips()).toContain('por aprobar');
      expect(chips().join()).not.toContain('informe');
      await ask('ayuda');
      expect(last()).not.toMatch(/usuarios|informes/);
    });

    it('a chip asks what it says', async () => {
      await start();
      press(app, 'por aprobar', '.hd-chat-chips');
      await app.settle();
      expect(app.router.url).toBe('/finished');
    });

    describe('a technician', () => {
      beforeEach(async () => { await start('/inbox', USERS.technician); app.asked.length = 0; });

      it('is only offered what the menu has', async () => {
        expect(chips()).toEqual(['mis pendientes', 'abiertas', 'en proceso', 'ayuda']);
        await ask('ayuda');
        expect(last()).not.toMatch(/usuarios|informes|asignar|aprobar/);
      });

      for (const text of ['usuario ana', 'usuarios', 'informe de diciembre', 'sin asignar', 'sin asignar taller', 'por aprobar', 'completadas']) {
        it(`does not get "${text}", and nothing is asked to the server`, async () => {
          await ask(text);
          expect(last()).toBe('Eso no está disponible para su rol.');
          expect(app.router.url).toBe('/inbox');
          expect(app.asked).toEqual([]);
          expect(app.swal).not.toHaveBeenCalled();
        });
      }

      it('finds only their own orders, with the calls of the inbox', async () => {
        await ask('orden 9');
        expect(last()).toBe('No hay una orden No. 9 entre las que puede ver.');
        // Theirs, but approved: the inbox does not show it either.
        await ask('orden 3');
        expect(last()).toBe('No hay una orden No. 3 entre las que puede ver.');
        await ask('horizonte');
        expect(options().map(o => o.split('·')[0].trim())).toEqual(['Colegio HorizonteRNC 130000022', 'Orden No. 7']);
        expect(new Set(app.asked)).toEqual(new Set(['GET Ticket/4/unique', 'GET Costumer/4/*']));
        press(app, /Orden No. 7/);
        await app.settle();
        expect(app.router.url).toBe('/inbox?orden=7');
        expect(openOrder(app)).toBe('7');
      });

      it('"abiertas" stays in the inbox', async () => {
        await ask('abiertas');
        expect(app.router.url).toBe('/inbox?q=Abierto');
      });
    });
  });

  describe('on the way', () => {
    it('says where it is going and shows the bar until the screen has its data', async () => {
      await start('/calendar');
      await say('por aprobar');
      expect(app.router.url).toBe('/finished');
      expect(last()).toBe('Llevándole a Completadas…');
      expect(app.element.querySelector('[role=progressbar].hd-load')).not.toBeNull();
      expect(moves()).toEqual([]);
      await app.pause();
      expect(last()).toBe('Llevándole a Completadas…');
      await app.settle();
      expect(last()).toBe('Abrí las completadas que esperan aprobación.');
      expect(app.element.querySelector('.hd-load')).toBeNull();
    });

    it('does not wait for what the screen it left was still loading', async () => {
      await start('/ticket');
      app.router.navigateByUrl('/inbox'); await app.pause();
      const slow = app.http.expectOne(r => r.url.endsWith('unique'));
      await say('por aprobar');
      app.http.expectOne(r => r.url.endsWith('Ticket/2/*')).flush(structuredClone(ALL_ORDERS));
      await app.pause();
      expect(last()).toBe('Abrí las completadas que esperan aprobación.');
      slow.flush([]);
    });

    it('waits for its turn: another question does nothing until it arrives', async () => {
      await start('/calendar');
      await say('por aprobar');
      typeIn(app, '.hd-chat input', 'buzón'); submit(); app.detect();
      expect(lines()).not.toContain('buzón');
      expect(app.element.querySelector<HTMLInputElement>('.hd-chat input')!.value).toBe('buzón');
      await app.settle();
      submit(); await app.settle();
      expect(app.router.url).toBe('/inbox');
    });

    it('says when the screen opened but its data could not be read', async () => {
      await start('/calendar');
      await say('por aprobar');
      await app.settle(/Ticket/);
      expect(last()).toBe('Abrí Completadas, pero no se pudieron cargar todos los datos. Inténtelo de nuevo.');
      expect(app.element.querySelector('.hd-load')).toBeNull();
    });

    it('says when it could not go', async () => {
      await start('/calendar');
      vi.spyOn(app.router, 'navigateByUrl').mockRejectedValueOnce(new Error('no'));
      await ask('por aprobar');
      expect(last()).toBe('No pude abrir Completadas. Inténtelo de nuevo.');
      expect(moves()).toEqual([]);
      expect(app.element.querySelector('.hd-load')).toBeNull();
      await ask('por aprobar');
      expect(app.router.url).toBe('/finished');
    });

    it('leaves a note with the screen, the link and the time, and the way back', async () => {
      await start('/costumer?q=horizonte');
      await ask('sin asignar taller');
      expect(moves().length).toBe(1);
      expect(moves()[0]).toMatch(/^Le llevé a Sin asignar de taller · \/waiting2 · \d\d:\d\dVolver a Clientes$/);
      press(app, 'Volver a Clientes');
      await app.settle();
      expect(app.router.url).toBe('/costumer?q=horizonte');
      expect(last()).toBe('Volví a Clientes.');
      expect(moves()[1]).toContain('Volver a Sin asignar de taller');
    });

    it('the link of the note can be followed again', async () => {
      await start('/calendar');
      await ask('abiertas');
      const link = app.element.querySelector<HTMLAnchorElement>('.hd-chat-move a')!;
      expect(link.getAttribute('href')).toBe('/ticket?q=Abierto');
      await app.go('/calendar');
      link.click();
      await app.settle();
      expect(app.router.url).toBe('/ticket?q=Abierto');
    });

    it('goes back to the order that was open, even one opened by hand', async () => {
      await start('/ticket');
      app.element.querySelector<HTMLElement>('#example2 tbody tr a.btn-link')!.click();
      await app.settle();
      expect(openOrder(app)).toBe('5');
      await ask('buzón');
      press(app, 'Volver a la orden No. 5');
      await app.settle();
      expect(app.router.url).toBe('/ticket?orden=5');
      expect(openOrder(app)).toBe('5');
    });

    it('closes the window that would cover the list of the same screen', async () => {
      await start('/ticket');
      app.element.querySelector<HTMLElement>('#example2 tbody tr a.btn-link')!.click();
      await app.settle();
      await ask('abiertas');
      expect(app.router.url).toBe('/ticket?q=Abierto');
      expect(openOrder(app)).toBeNull();
    });

    it('does not open again the order that is already there', async () => {
      await start('/ticket?orden=5');
      await ask('orden 5');
      press(app, /Orden No. 5/);
      await app.settle();
      expect(last()).toBe('Ya tiene abierta la orden No. 5.');
      expect(orderWindow(app)!.classList.contains('in')).toBe(true);
      expect(moves()).toEqual([]);
    });
  });
});
