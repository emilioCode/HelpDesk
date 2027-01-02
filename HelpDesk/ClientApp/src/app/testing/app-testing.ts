import { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router, withRouterConfig } from '@angular/router';
import { Calendar } from '@fullcalendar/core';
import { vi } from 'vitest';
import { AppComponent } from '../app.component';
import { routes } from '../app.routes';
import { ApiService } from '../services/api.service';
import { PendingWork } from '../services/pending-work.service';
import { SessionService } from '../services/session.service';
import { SessionStore } from '../services/session-store.service';
import { hideOpenModals } from '../ui/page-behaviors';
import { ToastService } from '../ui/toast.service';
import { fakeHub, USERS } from './screen-testing';
import { order } from './orders-testing';

// The whole application in its own routes, with a fake server: the menu, the guards, the screens and the assistant together.

export const CUSTOMERS = [
  { id: 2, nombre: 'Bufete Almonte', rnc: '130000011', telefono: '809-555-0111', habilitado: true, idEmpresa: 1 },
  { id: 3, nombre: 'Colegio Horizonte', rnc: '130000022', telefono: '809-555-0122', habilitado: true, idEmpresa: 1 },
  { id: 4, nombre: 'Clínica Dental', rnc: '130000033', telefono: null, habilitado: true, idEmpresa: 1 },
  { id: 5, nombre: 'Clínica Central', rnc: '130000044', telefono: '', habilitado: true, idEmpresa: 1 }
];
export const ALL_ORDERS = [
  order(),
  order({ id: 2, noSecuencia: 9, tipoSolicitud: 'Servicio a Domicilio', tipoServicio: 'Renta', estado: 'Abierto', idUsuario: 0, idCliente: 3, cliente: 'Colegio Horizonte',
    // Dates that carry a time zone: the window shows only their day.
    fechaCreacion: '2026-12-20T00:00:00+00:00', fechaInicio: '2026-12-21T00:00:00+00:00', fechaTermino: '2026-12-22T00:00:00+00:00' }),
  order({ id: 3, noSecuencia: 3, estado: 'Completado', aprobadoPor: 9, idCliente: 4, cliente: 'Clínica Dental' }),
  order({ id: 7, noSecuencia: 7, estado: 'Abierto', idCliente: 3, cliente: 'Colegio Horizonte', descripcion: 'No enciende' })
];
// Two of the calls that only read are a POST.
const READS = (r: { method: string, url: string }) => r.method === 'GET' || /GetJsonTicket$|api\/Event$/.test(r.url);
const TRACKED = { orderNumber: '5', company: 'Demo Company', status: 'open', step: 1, activities: [], devices: [] };
const PEOPLE = [{ ...USERS.admin, habilitado: true }, { ...USERS.technician, habilitado: true }];

export async function openApp(url: string, user: any = USERS.admin, extra: Provider[] = []) {
  sessionStorage.clear();
  const hub = fakeHub();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter(routes, withRouterConfig({ canceledNavigationResolution: 'computed' })),
      { provide: 'BASE_URL', useValue: 'http://app/' },
      { provide: SessionService, useValue: { start: () => { } } },
      ApiService, SessionStore,
      ...extra
    ]
  });
  if (user) { new SessionStore().store('user', user); }
  const service = TestBed.inject(ApiService);
  const notify = vi.spyOn(service, 'notify');
  vi.spyOn(console, 'log').mockImplementation(() => { });
  vi.spyOn(console, 'error').mockImplementation(() => { });
  // The calendar of the library needs a real layout.
  vi.spyOn(Calendar.prototype, 'render').mockImplementation(() => { });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(AppComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const asked: string[] = [];
  const mine = ALL_ORDERS.filter(o => o.idUsuario === 4);

  const bodies: [RegExp, unknown][] = [
    [/Business\/Assistant$/, { asistenteHabilitado: true }],
    [/Ticket\/2\/\*$/, ALL_ORDERS], [/Ticket\/\d+\/unique$/, mine], [/Costumer\/\d+\/\*$/, CUSTOMERS], [/User\/2\/\*$/, PEOPLE],
    [/numbersOfTickets/, { data: {} }], [/Trace\/\d+\/\d+$/, { data: [] }], [/GetJsonTicket$/, []], [/api\/Event$/, { data: [] }], [/Tracking\//, TRACKED]
  ];

  const app = {
    service, notify, http, hub, router, element, fixture,
    pending: TestBed.inject(PendingWork),
    toasts: () => TestBed.inject(ToastService).toasts().map(t => t.title),
    /** Everything that was asked to the server so far ("GET Ticket/2/*"). */
    asked,
    detect: () => fixture.detectChanges(),
    /** Lets what is under way go on, without answering any call. */
    pause: async () => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r)); fixture.detectChanges(); } },
    /** Answers the calls that only read, until there are none. What saves waits for `save`. */
    settle: async (failing?: RegExp) => {
      for (let i = 0; i < 6; i++) {
        http.match(r => READS(r)).forEach(r => {
          asked.push(r.request.method + ' ' + r.request.url.replace('http://app/api/', ''));
          if (failing?.test(r.request.url)) { r.flush({}, { status: 500, statusText: 'error' }); return; }
          // A copy: the screens write on what they receive.
          r.flush(structuredClone(bodies.find(([path]) => path.test(r.request.url))?.[1] ?? []) as any);
        });
        fixture.detectChanges();
        await new Promise(r => setTimeout(r));
        fixture.detectChanges();
      }
    },
    /** Answers a call that saves. The body goes back as the data, in JSON (dates as text), as the server does. */
    save: async (path: string, status = 200) => {
      const request = http.expectOne(r => r.method === 'POST' && r.url.endsWith(path));
      if (status >= 400) { request.flush({ errors: [{ detail: 'El servidor dijo que no' }] }, { status, statusText: 'error' }); }
      else { request.flush({ code: '1', title: 'Guardado', message: 'ok', icon: 'success', data: JSON.parse(request.request.serializeBody() as string) }); }
      await app.settle();
      return request.request.body as any;
    },
    noSave: () => http.expectNone(r => !READS(r)),
    go: async (to: string) => { const gone = router.navigateByUrl(to); await app.settle(); return gone; },
    close: async () => {
      hideOpenModals();
      fixture.destroy();
      element.remove();
      // A window that closes fades first: its timer must not outlive the page of the tests.
      await vi.waitFor(() => { if (document.querySelector('.modal-backdrop')) { throw new Error('a window is still closing'); } }, { timeout: 5000, interval: 20 });
    }
  };
  router.initialNavigation();
  await router.navigateByUrl(url);
  await app.settle();
  return app;
}
export type App = Awaited<ReturnType<typeof openApp>>;

export const orderWindow = (app: App) => app.element.querySelector<HTMLElement>('app-waiting #modal-default');
export const openOrder = (app: App) => orderWindow(app)?.classList.contains('in') ? orderWindow(app)!.querySelector('.hd-dialog-title')!.textContent!.trim().replace(/^(Orden No\.|Nueva orden)/, '') : null;
