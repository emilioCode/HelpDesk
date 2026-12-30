import { ToastService } from '../ui/toast.service';
import { EnvironmentProviders, Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import * as signalR from '@microsoft/signalr';
import { MockInstance, vi } from 'vitest';
import { ApiService } from '../services/api.service';
import { SessionStore } from '../services/session-store.service';
import { openDialogs } from '../ui/native-dialog';

// What the tests of the screens share: a signed-in person, a fake of the server and of the real-time connection, and the dialogs that are open.

export const USERS = {
  admin: { id: 2, nombre: 'Ana Pérez', acceso: 'ADMINISTRADOR', idEmpresa: 1, empresa: 'Demo Company', token: 'tok', cuentaUsuario: 'admin', correo: 'ana@demo.test', image: null },
  root: { id: 1, nombre: 'Root', acceso: 'ROOT', idEmpresa: 1, empresa: 'Demo Company', token: 'tok', cuentaUsuario: 'root', correo: null, image: null },
  moderator: { id: 3, nombre: 'Luis Gómez', acceso: 'MODERADOR', idEmpresa: 1, empresa: 'Demo Company', token: 'tok', cuentaUsuario: 'mod', correo: 'luis@demo.test', image: null },
  technician: { id: 4, nombre: 'Carlos Ramírez', acceso: 'TECNICO', idEmpresa: 1, empresa: 'Demo Company', token: 'tok', cuentaUsuario: 'tecnico1', correo: 'carlos@demo.test', image: null }
};

export interface FakeHub {
  on: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  invoke: ReturnType<typeof vi.fn>;
  handlers: Record<string, (...args: any[]) => void>;
  onreconnected: ReturnType<typeof vi.fn>;
  onclose: ReturnType<typeof vi.fn>;
  /** What the connection would do by itself: come back after a cut, or close for good. */
  reconnect: () => void;
  drop: () => void;
  /** What the server would send: calls the handler the screen registered for the event. */
  emit: (event: string, ...args: any[]) => void;
}

/** Replaces the real-time connection that every screen opens with one the test can drive. */
export function fakeHub(): FakeHub {
  const handlers: Record<string, (...args: any[]) => void> = {};
  let reconnected: () => void = () => { };
  let closed: () => void = () => { };
  const hub: FakeHub = {
    handlers,
    onreconnected: vi.fn((fn: () => void) => { reconnected = fn; }),
    onclose: vi.fn((fn: () => void) => { closed = fn; }),
    reconnect: () => reconnected(),
    drop: () => closed(),
    on: vi.fn((event: string, fn: (...args: any[]) => void) => { handlers[event] = fn; }),
    start: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    off: vi.fn((event: string) => { delete handlers[event]; }),
    invoke: vi.fn(() => Promise.resolve()),
    emit: (event, ...args) => handlers[event]?.(...args)
  };
  vi.spyOn(signalR.HubConnectionBuilder.prototype, 'build').mockReturnValue(hub as any);
  return hub;
}

export interface Screen<T> {
  component: T;
  fixture: any;
  element: HTMLElement;
  service: ApiService;
  hub: FakeHub;
  http: HttpTestingController;
  /** What the screen told without stopping the work: notify(title, message, icon). */
  notify: MockInstance<ApiService['notify']>;
  /** The toasts on show, as "title" or "title: message". */
  toasts: () => string[];
  /** Answers the next call whose URL ends with the path (after "api/"). */
  answer: (path: string | RegExp, body: unknown, options?: { status?: number }) => TestRequest;
  /** Answers every pending call with an empty list, so a screen that loads several things settles. */
  settle: (bodies?: Record<string, unknown>) => void;
  detect: () => void;
}

// A server answers with new objects every time. The screens change what they receive, and the test files that run in the same worker share their data.
const copy = (body: unknown) => structuredClone(body);

/** Builds a screen as the application does, signed in as `user`. The calls it makes while building wait for `answer` or `settle`. */
export function openScreen<T>(type: Type<T>, user: any = USERS.admin, extra: (Provider | EnvironmentProviders)[] = []): Screen<T> {
  TestBed.resetTestingModule();
  sessionStorage.clear();
  const hub = fakeHub();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: 'BASE_URL', useValue: 'http://app/' },
      ApiService, SessionStore,
      ...extra
    ]
  });
  if (user) new SessionStore().store('user', user);
  const service = TestBed.inject(ApiService);
  const notify = vi.spyOn(service, 'notify');
  vi.spyOn(console, 'log').mockImplementation(() => { });
  vi.spyOn(console, 'error').mockImplementation(() => { });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(type);
  const screen: Screen<T> = {
    component: fixture.componentInstance, fixture, element: fixture.nativeElement, service, hub, http, notify,
    answer: (path, body, options) => {
      const req = http.expectOne(r => typeof path === 'string' ? r.url.endsWith(path) : path.test(r.url));
      req.flush(copy(body) as any, options?.status && options.status >= 400 ? { status: options.status, statusText: 'error' } : {});
      return req;
    },
    settle: (bodies = {}) => {
      http.match(() => true).forEach(r => {
        const key = Object.keys(bodies).find(k => r.request.url.endsWith(k));
        r.flush(key ? copy(bodies[key]) as any : []);
      });
    },
    toasts: () => TestBed.inject(ToastService).toasts().map(t => t.message ? t.title + ': ' + t.message : t.title),
    detect: () => fixture.detectChanges()
  };
  return screen;
}

/** Presses a button or a link of the screen, found by its text (a string or a pattern) or by a selector, as a person would. Returns it. */
export function press(s: { element: HTMLElement; detect: () => void }, what: string | RegExp, within?: string): HTMLElement {
  const scope: ParentNode = within ? s.element.querySelector(within)! : s.element;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>('button, a, [role="button"], li[role="option"]'));
  const found = typeof what === 'string' && !/^[a-z]*[.#\[]/i.test(what) && !what.startsWith('.') && !what.startsWith('#') && !what.startsWith('[')
    ? candidates.find(e => e.textContent!.trim() === what || e.textContent!.trim().includes(what))
    : typeof what === 'string' ? scope.querySelector<HTMLElement>(what) : candidates.find(e => what.test(e.textContent!));
  if (!found) { throw new Error('No button or link for ' + what); }
  found.click();
  s.detect();
  return found;
}

/** Types in a field of the screen the way a person does (the form hears it) and returns the field. */
export function typeIn(s: { element: HTMLElement; detect: () => void }, selector: string, value: string): HTMLInputElement {
  const field = s.element.querySelector<HTMLInputElement>(selector);
  if (!field) { throw new Error('No field for ' + selector); }
  field.value = value;
  if (field.tagName !== 'SELECT') { field.dispatchEvent(new Event('input', { bubbles: true })); }
  field.dispatchEvent(new Event('change', { bubbles: true }));
  s.detect();
  return field;
}

/** The dialog on top, as a person reads it; null when there is none. */
export function shownDialog() {
  const dialog = openDialogs().at(-1);
  if (!dialog) { return null; }
  return {
    title: dialog.querySelector('.hd-dialog-title')!.textContent!.trim(),
    text: dialog.querySelector('.hd-dialog-text')?.textContent!.trim() ?? '',
    buttons: Array.from(dialog.querySelectorAll('.hd-dialog-foot button')).map(b => b.textContent!.trim())
  };
}

/** Presses a button of the dialog on top and lets what was waiting for the answer go on. */
export async function reply(button: string): Promise<void> {
  const dialog = openDialogs().at(-1);
  if (!dialog) { throw new Error('No dialog is open to press ' + button); }
  press({ element: dialog, detect: () => TestBed.tick() }, button);
  await new Promise(resolve => setTimeout(resolve));
}

/** Presses Escape on the dialog on top. */
export async function escape(): Promise<void> {
  openDialogs().at(-1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  TestBed.tick();
  await new Promise(resolve => setTimeout(resolve));
}

/** The whole page, for press(): the dialogs of the application hang from the body. */
export const page = () => ({ element: document.body, detect: () => TestBed.tick() });
