import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AppComponent } from './app.component';
import { routes } from './app.routes';
import { ApiService } from './services/api.service';
import { AuthGuard } from './services/auth.guard';
import { internalLink } from './services/return-link.service';
import { SessionService } from './services/session.service';
import { SessionStore } from './services/session-store.service';
import { hideModal } from './ui/page-behaviors';
import { fakeHub, press, typeIn, USERS, reply } from './testing/screen-testing';
import { orders } from './testing/orders-testing';

// From the link to the screen, through the sign-in: the whole application with its own routes and guard, on the address and the storage
// of the browser. The reload of the sign-in is the application built again on what the browser keeps.

const rows = [{ noSecuencia: 5, tipoSolicitud: 'Servicio Taller', cliente: 'Bufete' }];
const customers = [
  { id: 2, nombre: 'Bufete Almonte', rnc: '130000011', habilitado: true, idEmpresa: 1 },
  { id: 3, nombre: 'Colegio Horizonte', rnc: '130000022', habilitado: true, idEmpresa: 1 }
];
const address = () => location.pathname + location.search;
const wait = () => new Promise(resolve => setTimeout(resolve, 10));

/** Loads the page at the address the browser has. */
async function load() {
  TestBed.resetTestingModule();
  fakeHub();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter(routes),
      { provide: PlatformLocation, useExisting: BrowserPlatformLocation },
      { provide: 'BASE_URL', useValue: 'http://app/' },
      { provide: SessionService, useValue: { start: () => { } } },
      ApiService, SessionStore, AuthGuard
    ]
  });
  const service = TestBed.inject(ApiService);
  const notify = vi.spyOn(service, 'notify');
  const reload = vi.spyOn(service, 'reload').mockImplementation(() => { });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(AppComponent);
  const app = {
    service, notify, reload, http, router,
    element: fixture.nativeElement as HTMLElement,
    detect: () => fixture.detectChanges(),
    settle: () => {
      const bodies: Record<string, unknown> = { 'Ticket/2/*': orders, 'Ticket/2/unique': orders, 'Ticket/4/unique': orders, 'Costumer/2/*': customers, 'Ticket/GetJsonTicket': rows };
      http.match(() => true).filter(r => !r.cancelled).forEach(r => {
        const key = Object.keys(bodies).find(k => r.request.url.endsWith(k));
        r.flush(structuredClone(key ? bodies[key] : []) as any);
      });
      fixture.detectChanges();
    },
    rest: async () => { await wait(); fixture.detectChanges(); await wait(); }
  };
  app.detect();
  router.initialNavigation();   // what the start of the application does after showing the first component
  await app.rest();
  return app;
}
type App = Awaited<ReturnType<typeof load>>;

const open = (url: string) => { history.pushState(null, '', url); return load(); };
const loginShown = (app: App) => app.element.querySelector('app-login') !== null;

/** Fills the form and presses the button. `user` is who the server says it is; null when the password is wrong. */
async function signIn(app: App, user: any): Promise<App> {
  typeIn(app, '#login-user', 'alguien');
  typeIn(app, '#login-pwd', 'algo');
  press(app, 'Ingresar');
  app.http.expectOne(r => r.url.endsWith('api/Login')).flush(user && structuredClone(user));
  await app.rest();
  if (!app.reload.mock.calls.length) { return app; }
  return load();
}

async function signOut(app: App) {
  press(app, '.hd-avatar');
  press(app, 'Cerrar sesión');
  await reply('Cerrar sesión');
  await app.rest();
  expect(loginShown(app)).toBe(true);
}

describe('returning to the opened link after signing in', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal('alert', vi.fn());
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
  });
  afterEach(() => {
    // The page is shared with the other spec files: no window stays open.
    document.querySelectorAll<HTMLElement>('.modal').forEach(modal => hideModal(modal));
    TestBed.resetTestingModule();
    document.querySelectorAll('.modal-backdrop').forEach(e => e.remove());
    history.replaceState(null, '', '/');
    sessionStorage.clear();
    vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  it('an order: signs in and sees it open', async () => {
    const login = await open('/ticket?orden=5');
    expect(loginShown(login)).toBe(true);
    expect(address()).toBe('/');
    const app = await signIn(login, USERS.admin);
    app.settle();
    expect(address()).toBe('/ticket?orden=5');
    expect(app.element.querySelector('#modal-default')!.classList.contains('in')).toBe(true);
    expect(app.element.querySelector('#modal-default .hd-dialog-title')!.textContent).toContain('5');
  });

  it('a search of customers', async () => {
    const app = await signIn(await open('/costumer?q=horizonte'), USERS.admin);
    app.settle();
    expect(address()).toBe('/costumer?q=horizonte');
    expect(app.element.querySelector<HTMLInputElement>('input[name="table_search"]')!.value).toBe('horizonte');
  });

  it('a report, with all its filters', async () => {
    const url = '/report?tipo=taller&desde=2026-10-01&hasta=2026-10-31';
    const app = await signIn(await open(url), USERS.admin);
    app.detect();
    expect(address()).toBe(url);
    const search = app.http.expectOne(r => r.url.endsWith('Ticket/GetJsonTicket'));
    expect(search.request.body).toMatchObject({ tipoSolicitud: 'Servicio Taller', fechaInicio: '2026-10-01', fechaTermino: '2026-10-31' });
  });

  it('a wrong password does not lose it', async () => {
    const login = await open('/ticket?orden=5');
    expect(await signIn(login, null)).toBe(login);
    expect(login.notify).toHaveBeenCalledWith('Acceso Denegado', expect.any(String), 'error');
    expect(loginShown(login)).toBe(true);
    await signIn(login, USERS.admin);
    expect(address()).toBe('/ticket?orden=5');
  });

  it('a technician goes to the order in the inbox', async () => {
    const app = await signIn(await open('/ticket?orden=5'), USERS.technician);
    expect(address()).toBe('/inbox?orden=5');
    expect(app.notify).not.toHaveBeenCalled();
  });

  it('a technician is still told they cannot see the reports', async () => {
    const app = await signIn(await open('/report?tipo=taller'), USERS.technician);
    expect(address()).toBe('/');
    expect(app.notify).toHaveBeenCalledTimes(1);
    expect(app.notify).toHaveBeenCalledWith(app.service.messages.titleAccessDenied, app.service.messages.noPermissionToAccess, 'warning');
    app.http.expectNone(r => r.url.endsWith('Ticket/GetJsonTicket'));
  });

  it('without a link begins at the start page', async () => {
    const app = await signIn(await open('/'), USERS.admin);
    expect(address()).toBe('/');
    expect(app.element.querySelector('app-home')).not.toBeNull();
  });

  it('is used once: loading the start page later stays there', async () => {
    await signIn(await open('/costumer?q=horizonte'), USERS.admin);
    expect(address()).toBe('/costumer?q=horizonte');
    await open('/');
    expect(address()).toBe('/');
  });

  describe('after signing out', () => {
    it('another person begins at the start page', async () => {
      const app = await signIn(await open('/costumer?q=horizonte'), USERS.admin);
      expect(address()).toBe('/costumer?q=horizonte');
      await signOut(app);
      expect(address()).toBe('/');
      await signIn(app, USERS.moderator);
      expect(address()).toBe('/');
    });

    // The sign-in takes a moment to load the page again. Until then nothing of the screen that was open may come back.
    for (const [who, user] of [['a technician', USERS.technician], ['an administrator', USERS.admin]] as const) {
      it(`nothing of the screen left behind runs for ${who} who signs in`, async () => {
        const app = await signIn(await open('/'), USERS.admin);
        await app.router.navigateByUrl('/ticket');
        await app.rest();
        app.settle();
        await signOut(app);
        app.settle();
        app.notify.mockClear();
        typeIn(app, '#login-user', 'alguien');
        typeIn(app, '#login-pwd', 'algo');
        press(app, 'Ingresar');
        app.http.expectOne(r => r.url.endsWith('api/Login')).flush(structuredClone(user));
        await app.rest();
        expect(app.reload).toHaveBeenCalledTimes(1);
        expect(alert).not.toHaveBeenCalled();
        expect(app.notify).not.toHaveBeenCalled();
        app.http.expectNone(() => true);
        expect(app.element.querySelector('app-waiting')).toBeNull();
      });
    }

    it('also when the page is loaded again in between', async () => {
      const app = await signIn(await open('/costumer?q=horizonte'), USERS.admin);
      expect(address()).toBe('/costumer?q=horizonte');
      await signOut(app);
      await signIn(await load(), USERS.moderator);
      expect(address()).toBe('/');
    });

    it('also when they pressed the back button first', async () => {
      const app = await signIn(await open('/costumer?q=horizonte'), USERS.admin);
      await app.router.navigateByUrl('/profile');
      await signOut(app);
      history.back();
      await new Promise(resolve => setTimeout(resolve, 60));
      expect(address()).toBe('/');
      await signIn(await load(), USERS.moderator);
      expect(address()).toBe('/');
    });
  });

  describe('when the session expires', () => {
    const expire = async () => {
      const app = await signIn(await open('/'), USERS.admin);
      await app.router.navigateByUrl('/costumer?q=horizonte');
      await app.rest();
      app.service.expireSession();
      await app.rest();
      expect(loginShown(app)).toBe(true);
      expect(address()).toBe('/');
      return app;
    };

    it('the same person returns to where they were', async () => {
      await signIn(await expire(), USERS.admin);
      expect(address()).toBe('/costumer?q=horizonte');
    });

    it('another person does not', async () => {
      await signIn(await expire(), USERS.moderator);
      expect(address()).toBe('/');
    });
  });

  describe('goes only to the screens of the application', () => {
    const bad = [
      'https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', '%2F%2Fevil.example',
      '/%2Fevil.example', '/%5Cevil.example', '/%2e%2e/ticket', '//evil.example/ticket', '/ticket/../../evil', '/ticket\n', '\t/ticket', '/ticket?q=%0d%0aX',
      ' /ticket', 'ticket', '/unknown', '/login', '/t/abc', '/t/:token', '/ticket(popup:x)', '/', '', null, 5, { url: '/ticket' }
    ];
    for (const value of bad) {
      it(`${JSON.stringify(value)} ends at the start page`, async () => {
        history.replaceState(null, '', '/');
        new SessionStore().store('user', USERS.admin);
        new SessionStore().store('returnTo', value);
        const app = await load();
        expect(internalLink(app.router, value)).toBeNull();
        expect(address()).toBe('/');
        expect(app.element.querySelector('app-home')).not.toBeNull();
        expect(sessionStorage.getItem('ng2-webstorage|returnTo')).toBeNull();
      });
    }

    it('a query that cannot be read ends at the start page', async () => {
      history.replaceState(null, '', '/');
      new SessionStore().store('user', USERS.admin);
      new SessionStore().store('returnTo', '/ticket?q=%E0%A4%A');
      await load();
      expect(address()).toBe('/');
    });

    it('the same way in, with a good value, does go', async () => {
      history.replaceState(null, '', '/');
      new SessionStore().store('user', USERS.admin);
      new SessionStore().store('returnTo', '/costumer?q=a%2F%2Fb');
      const app = await load();
      expect(app.router.parseUrl(app.router.url).queryParams).toEqual({ q: 'a//b' });
      expect(location.pathname).toBe('/costumer');
    });

    for (const url of ['/unknown?x=1', '/%2Fevil.example']) {
      it(`${url} opened without a session ends at the start page`, async () => {
        const app = await signIn(await open(url), USERS.admin);
        expect(address()).toBe('/');
        expect(app.element.querySelector('app-home')).not.toBeNull();
      });
    }
  });
});
