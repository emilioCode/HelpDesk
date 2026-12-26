import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { ApiService } from './services/api.service';
import { AuthGuard } from './services/auth.guard';
import { SessionStore } from './services/session-store.service';
import { ToastService } from './ui/toast.service';
import { installPageBehaviors } from './ui/page-behaviors';
import { fakeHub, press, typeIn, USERS } from './testing/screen-testing';
import { order, orders } from './testing/orders-testing';

// The links into the screens, followed in the application's own routes: the real guard, and the screen that stays when only the address changes.

const customers = [
  { id: 2, nombre: 'Bufete Almonte', rnc: '130000011', habilitado: true, idEmpresa: 1 },
  { id: 3, nombre: 'Colegio Horizonte', rnc: '130000022', habilitado: true, idEmpresa: 1 }
];
const people = [{ ...USERS.admin, habilitado: true }, { ...USERS.technician, habilitado: true }];
const rows = [{ noSecuencia: 5, tipoSolicitud: 'Servicio Taller', cliente: 'Bufete' }];

async function visit(url: string, user: any = USERS.admin) {
  sessionStorage.clear();
  const hub = fakeHub();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter(routes),
      { provide: 'BASE_URL', useValue: 'http://app/' },
      ApiService, SessionStore, AuthGuard
    ]
  });
  new SessionStore().store('user', user);
  const service = TestBed.inject(ApiService);
  const swal = vi.fn(() => Promise.resolve({ value: true }));
  service.swal = swal as any;
  const http = TestBed.inject(HttpTestingController);
  const harness = await RouterTestingHarness.create();
  const router = TestBed.inject(Router);
  const app = {
    service, swal, http, hub, router,
    element: harness.fixture.nativeElement as HTMLElement,
    detect: () => harness.detectChanges(),
    /** What the server has for each call that waits for an answer. */
    settle: (answers: Record<string, unknown> = {}) => {
      const bodies: Record<string, unknown> = { 'Ticket/2/*': orders, 'Ticket/2/unique': orders, 'Ticket/4/unique': orders, 'Costumer/2/*': customers, 'User/2/*': people, 'Ticket/GetJsonTicket': rows, ...answers };
      http.match(() => true).forEach(r => {
        const key = Object.keys(bodies).find(k => r.request.url.endsWith(k));
        // A copy: the screen writes on what it receives.
        r.flush(structuredClone(key ? bodies[key] : []) as any);
      });
      harness.detectChanges();
    },
    go: async (to: string) => { await router.navigateByUrl(to); await harness.fixture.whenStable(); harness.detectChanges(); }
  };
  await app.go(url);
  return app;
}
type App = Awaited<ReturnType<typeof visit>>;

const box = (app: App) => app.element.querySelector<HTMLInputElement>('input[name="table_search"]')!;
const listed = (app: App) => Array.from(app.element.querySelectorAll('#example2 tbody tr, .box-body table tbody tr')).map(tr => tr.textContent!.replace(/\s+/g, ' ').trim());
const orderWindow = (app: App) => app.element.querySelector<HTMLElement>('#modal-default')!;
const isOpen = (app: App) => orderWindow(app).classList.contains('in');
const notFound = (app: App) => app.swal.mock.calls.filter((c: any[]) => c[0] === 'Orden no encontrada').length;
const settled = () => new Promise(resolve => setTimeout(resolve, 0));

describe('links into the screens', () => {
  beforeAll(() => installPageBehaviors());
  beforeEach(() => {
    vi.stubGlobal('alert', vi.fn());
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.querySelectorAll('.modal-backdrop').forEach(e => e.remove());
    vi.restoreAllMocks(); vi.unstubAllGlobals();
  });

  describe('?q= in the lists', () => {
    for (const [path, words] of [['/ticket', 'Clínica'], ['/inbox', 'Colegio'], ['/costumer', 'Horizonte'], ['/user', 'Carlos']]) {
      it(`${path} searches the words of the address as if they were typed`, async () => {
        const app = await visit(`${path}?q=${encodeURIComponent(words)}`);
        app.settle();
        expect(box(app).value).toBe(words);
        const byLink = listed(app);
        expect(byLink.length).toBe(1);
        typeIn(app, 'input[name="table_search"]', '');
        expect(listed(app).length).toBeGreaterThan(1);
        typeIn(app, 'input[name="table_search"]', words);
        expect(listed(app)).toEqual(byLink);
      });

      it(`${path} follows the address while the screen stays open`, async () => {
        const app = await visit(path);
        app.settle();
        expect(box(app).value).toBe('');
        await app.go(`${path}?q=${encodeURIComponent(words)}`);
        expect(box(app).value).toBe(words);
        expect(listed(app).length).toBe(1);
        // The same link again, after typing something else.
        typeIn(app, 'input[name="table_search"]', 'otra cosa');
        await app.go(`${path}?q=${encodeURIComponent(words)}`);
        expect(box(app).value).toBe(words);
        await app.go(path);
        expect(box(app).value).toBe('');
        app.http.expectNone(() => true);
      });
    }

    it('the words that arrive before the list do not break it', async () => {
      const app = await visit('/costumer?q=Horizonte');
      app.detect();
      app.settle();
      expect(listed(app).length).toBe(1);
    });

    it('what was typed stays when the address has no words', async () => {
      const app = await visit('/ticket');
      app.settle();
      typeIn(app, 'input[name="table_search"]', 'Clínica');
      await app.go('/ticket?orden=3');
      expect(box(app).value).toBe('Clínica');
    });
  });

  describe('/ticket?orden=', () => {
    it('opens the order with that number', async () => {
      const app = await visit('/ticket?orden=9');
      app.settle();
      expect(isOpen(app)).toBe(true);
      expect(orderWindow(app).querySelector('.modal-title')!.textContent).toContain('9');
    });

    it('opens it while the list is already on the screen', async () => {
      const app = await visit('/ticket');
      app.settle();
      expect(isOpen(app)).toBe(false);
      await app.go('/ticket?orden=3');
      app.settle();
      expect(isOpen(app)).toBe(true);
      expect(orderWindow(app).querySelector('.modal-title')!.textContent).toContain('3');
    });

    it('says it was not found when there is no such order, and takes it out of the address', async () => {
      const app = await visit('/ticket?orden=777');
      app.settle();
      await settled();
      expect(isOpen(app)).toBe(false);
      expect(notFound(app)).toBe(1);
      expect(app.router.url).toBe('/ticket');
      await app.go('/ticket?orden=777');
      await settled();
      expect(notFound(app)).toBe(2);
    });

    it('closes the open window when the next number is not found', async () => {
      const app = await visit('/ticket?orden=9');
      app.settle();
      await app.go('/ticket?orden=777');
      await settled();
      expect(isOpen(app)).toBe(false);
      expect(notFound(app)).toBe(1);
      expect(app.router.url).toBe('/ticket');
    });

    it('takes the number out of the address when the window is closed, keeping the rest', async () => {
      const app = await visit('/ticket?q=Bufete&orden=5');
      app.settle();
      press(app, 'Cerrar', '#modal-default .modal-footer');
      await settled();
      expect(app.router.url).toBe('/ticket?q=Bufete');
      expect(box(app).value).toBe('Bufete');
      // The same link opens it again.
      await app.go('/ticket?q=Bufete&orden=5');
      expect(isOpen(app)).toBe(true);
    });

    it('a window opened by hand closes without touching the address', async () => {
      const app = await visit('/ticket');
      app.settle();
      app.element.querySelector<HTMLElement>('#example2 tbody tr a.btn-link')!.click();
      app.settle();
      press(app, 'Cerrar', '#modal-default .modal-footer');
      await settled();
      expect(app.router.url).toBe('/ticket');
    });

    it('closes the window when the address stops asking for the order', async () => {
      const app = await visit('/ticket?orden=5');
      app.settle();
      await app.go('/ticket');
      expect(isOpen(app)).toBe(false);
    });

    it('leaves no dimmed background behind when the screen changes', async () => {
      const app = await visit('/ticket?orden=5');
      app.settle();
      await app.go('/inbox?orden=3');
      expect(app.router.url).toBe('/inbox?orden=3');
      await new Promise(resolve => setTimeout(resolve, 200));
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(0);
    });

    describe('for a technician, who has no list of all the orders', () => {
      it('opens an order of their own in the inbox', async () => {
        const app = await visit('/ticket?orden=5', USERS.technician);
        app.settle();
        expect(app.router.url).toBe('/inbox?orden=5');
        expect(isOpen(app)).toBe(true);
        expect(app.swal).not.toHaveBeenCalled();
      });

      it('says an order they cannot see was not found', async () => {
        const app = await visit('/ticket?orden=9', USERS.technician);
        app.settle({ 'Ticket/4/unique': [order()] });
        await settled();
        expect(isOpen(app)).toBe(false);
        expect(app.swal).toHaveBeenCalledWith('Orden no encontrada', 'No se encontró esa orden entre las que puede ver.', 'warning');
        expect(app.router.url).toBe('/inbox');
      });

      it('is still kept out of the list of all the orders without a number', async () => {
        const app = await visit('/ticket', USERS.technician);
        expect(app.router.url).toBe('/');
        expect(app.swal).toHaveBeenCalledWith(app.service.messages.titleAccessDenied, app.service.messages.noPermissionToAccess, 'warning');
      });
    });
  });

  describe('/report?tipo=&desde=&hasta=', () => {
    const type = (app: App) => app.element.querySelector<HTMLSelectElement>('select')!.value;
    const dates = (app: App) => Array.from(app.element.querySelectorAll<HTMLInputElement>('input[type="date"]')).map(i => i.value);
    const asked = (app: App) => app.http.expectOne(r => r.url.endsWith('Ticket/GetJsonTicket'));

    it('fills the filters and searches', async () => {
      const app = await visit('/report?tipo=taller&desde=2026-10-01&hasta=2026-10-31');
      app.detect();
      expect(type(app)).toBe('Servicio Taller');
      expect(dates(app)).toEqual(['2026-10-01', '2026-10-31']);
      const req = asked(app);
      expect(req.request.body).toMatchObject({ tipoSolicitud: 'Servicio Taller', fechaInicio: '2026-10-01', fechaTermino: '2026-10-31', idEmpresa: 1 });
      req.flush(rows); app.detect();
      expect(listed(app).length).toBe(1);
    });

    it('follows the address while the screen stays open, and empties when the link is left', async () => {
      const app = await visit('/report');
      app.http.expectNone(() => true);
      await app.go('/report?tipo=domicilio');
      expect(type(app)).toBe('Servicio a Domicilio');
      const first = asked(app);
      await app.go('/report?desde=2026-09-01&hasta=2026-09-30');
      expect(first.cancelled).toBe(true);
      expect(type(app)).toBe('');
      expect(dates(app)).toEqual(['2026-09-01', '2026-09-30']);
      app.settle();
      await app.go('/report');
      expect(dates(app)).toEqual(['', '']);
      expect(listed(app).length).toBe(0);
    });

    it('with one date fills it and waits for the rest', async () => {
      const app = await visit('/report?desde=2026-10-01');
      app.detect();
      expect(dates(app)).toEqual(['2026-10-01', '']);
      app.http.expectNone(() => true);
      expect(app.swal).not.toHaveBeenCalled();
    });

    it('leaves empty what it does not understand', async () => {
      const app = await visit('/report?tipo=otro&desde=ayer&hasta=2026-02-30');
      app.detect();
      expect(type(app)).toBe('');
      expect(dates(app)).toEqual(['', '']);
      app.http.expectNone(() => true);
    });

    it('is not for a technician', async () => {
      const app = await visit('/report?tipo=taller', USERS.technician);
      expect(app.router.url).toBe('/');
      app.http.expectNone(r => r.url.endsWith('Ticket/GetJsonTicket'));
    });
  });
});
