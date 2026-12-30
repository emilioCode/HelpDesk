import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AppComponent } from '../app.component';
import { AuthInterceptor } from '../services/auth.interceptor';
import { SessionService } from '../services/session.service';
import { ToastService } from '../ui/toast.service';
import { installPageBehaviors } from '../ui/page-behaviors';
import { App, openApp, openOrder } from '../testing/app-testing';
import { openScreen, press, shownDialog, typeIn, USERS } from '../testing/screen-testing';

// Switching the assistant of a company on or off reaches its people without a reload.

const OFF = 'El asistente fue desactivado por el administrador';
const ACTIVITY = 'app-waiting #modal-default input[placeholder^="Escribe una actividad"]';
const flag = (on: boolean) => ({ asistenteHabilitado: on });

describe('the assistant switched while the application is open', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  // With the interceptor of the application, which is what ends the session on a 401.
  const providers = [SessionService, { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
    provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()];

  async function load(user: any = USERS.admin) {
    const s = openScreen(AppComponent, user, providers);
    const settle = async () => { await Promise.resolve(); await Promise.resolve(); s.detect(); };
    const questions = () => s.http.match(r => r.url.endsWith('Business/Assistant'));
    const reply = (request: ReturnType<typeof questions>[number], on: boolean) => { request.flush(flag(on)); s.detect(); };
    s.detect();
    await settle();
    // One on loading and one once the notice connection is open.
    questions().forEach(r => reply(r, true));
    const notice = () => { s.hub.emit('assistantChanged'); s.detect(); };
    const answer = (on: boolean) => { const asked = questions(); expect(asked.length).toBe(1); reply(asked[0], on); };
    const fab = () => s.element.querySelector<HTMLElement>('.hd-fab');
    const chat = () => s.element.querySelector('.hd-chat');
    const toasts = () => TestBed.inject(ToastService).toasts();
    return { s, questions, reply, notice, answer, fab, chat, toasts };
  }

  it('hides the button of a closed chat without saying anything, and shows it again without opening or moving the focus', async () => {
    const app = await load();
    app.notice(); app.answer(false);
    expect(app.fab()).toBeNull();
    expect(app.toasts()).toEqual([]);

    const focused = document.activeElement;
    app.notice(); app.answer(true);
    expect(app.fab()).not.toBeNull();
    expect(app.fab()!.getAttribute('aria-expanded')).toBe('false');
    expect(app.chat()).toBeNull();
    expect(app.toasts()).toEqual([]);
    expect(document.activeElement).toBe(focused);
  });

  it('closes an open chat and says why, once; switched on again it stays closed', async () => {
    const app = await load();
    press(app.s, '.hd-fab');
    app.notice(); app.answer(false);
    expect(app.chat()).toBeNull();
    expect(app.fab()).toBeNull();
    expect(app.toasts().map(t => [t.title, t.message, t.tone])).toEqual([[OFF, '', 'info']]);

    app.notice(); app.answer(false);
    app.notice(); app.answer(true);
    expect(app.chat()).toBeNull();
    expect(app.toasts().length).toBe(1);
  });

  it('a chat that was closed by the person is only hidden', async () => {
    const app = await load();
    press(app.s, '.hd-fab');
    press(app.s, '.hd-chat-close');
    app.notice(); app.answer(false);
    expect(app.toasts()).toEqual([]);
  });

  it('is asked again when the connection comes back', async () => {
    const app = await load();
    app.s.hub.reconnect(); app.answer(false);
    expect(app.fab()).toBeNull();
    app.s.hub.reconnect(); app.answer(true);
    expect(app.fab()).not.toBeNull();
  });

  it.each([0, 500, 403])('keeps what is shown when asking again fails (%s), and says nothing', async status => {
    const app = await load();
    press(app.s, '.hd-fab');
    app.notice();
    const [request] = app.questions();
    status ? request.flush({}, { status, statusText: 'error' }) : request.error(new ProgressEvent('error'));
    app.s.detect();
    expect(app.chat()).not.toBeNull();
    expect(app.toasts()).toEqual([]);
    expect(app.s.notify).not.toHaveBeenCalled();
  });

  it('ends the session when the question is refused (401), as any call', async () => {
    const app = await load();
    const expire = vi.spyOn(app.s.service, 'expireSession').mockImplementation(() => { });
    app.notice();
    app.questions()[0].flush({}, { status: 401, statusText: 'error' });
    expect(expire).toHaveBeenCalledTimes(1);
    expect(app.toasts()).toEqual([]);
  });

  it('does not let an older answer replace a newer one', async () => {
    const app = await load();
    app.notice();
    app.notice();
    const [first, second] = app.questions();
    app.reply(second, false);
    app.reply(first, true);
    expect(app.fab()).toBeNull();
  });

  it('takes the older answer when the newer question fails', async () => {
    const app = await load();
    app.notice();
    app.notice();
    const [first, second] = app.questions();
    second.flush({}, { status: 500, statusText: 'error' });
    app.reply(first, false);
    expect(app.fab()).toBeNull();
  });

  it('does nothing with an answer that arrives after signing out, and closes the listener', async () => {
    const app = await load();
    press(app.s, '.hd-fab');
    app.notice();
    const [request] = app.questions();
    app.s.service.closeSession();
    request.flush(flag(false));
    app.s.detect();
    expect(app.toasts()).toEqual([]);

    app.s.hub.stop.mockClear();
    vi.advanceTimersByTime(2000);
    expect(app.s.hub.stop).toHaveBeenCalled();
    app.notice();
    app.s.hub.reconnect();
    expect(app.questions()).toEqual([]);
  });

  it('has no listener on the page of the customer', async () => {
    history.pushState({}, '', '/t/abc');
    const s = openScreen(AppComponent, USERS.admin, [SessionService]);
    s.detect();
    vi.advanceTimersByTime(60_000);
    expect(s.hub.start).not.toHaveBeenCalled();
    s.http.expectNone(r => r.url.endsWith('Business/Assistant'));
    history.pushState({}, '', '/');
  });
});

describe('the assistant switched off while it asks about unsaved work', { timeout: 30000 }, () => {
  let app: App;
  beforeAll(() => installPageBehaviors());
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); vi.stubGlobal('alert', vi.fn()); });
  afterEach(async () => { await app.close(); TestBed.resetTestingModule(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); history.pushState({}, '', '/'); });

  const ask = async (text: string) => {
    typeIn(app, '.hd-chat input', text);
    app.element.querySelector('.hd-chat form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await app.settle();
  };
  const switchOff = async () => {
    app.hub.emit('assistantChanged');
    app.http.expectOne(r => r.url.endsWith('Business/Assistant')).flush(flag(false));
    await app.pause();
  };

  it('takes the question back, goes nowhere, saves nothing and keeps what was typed', async () => {
    app = await openApp('/ticket?orden=5', USERS.admin, [SessionService]);
    typeIn(app, ACTIVITY, 'a medias');
    press(app, '.hd-fab');
    await ask('horizonte');
    press(app, /RNC 130000022/);
    await app.pause();
    expect(shownDialog()).toMatchObject({ title: 'Cambios sin guardar' });

    await switchOff();
    await app.settle();

    expect(shownDialog()).toBeNull();
    expect(app.element.querySelector('app-assistant')).toBeNull();
    expect(app.toasts()).toEqual([OFF]);
    app.noSave();
    expect(app.router.url).toBe('/ticket?orden=5');
    expect(openOrder(app)).toBe('5');
    expect(app.element.querySelector<HTMLInputElement>(ACTIVITY)!.value).toBe('a medias');
    expect(app.pending.atRisk).toBe(true);
  });

  it('asks nothing when it is switched off while it waited for a save that fails', async () => {
    app = await openApp('/ticket?orden=5', USERS.admin, [SessionService]);
    typeIn(app, 'app-waiting #modal-default textarea[formcontrolname=descripcion]', 'Pantalla cambiada');
    press(app, '.hd-fab');
    await ask('por aprobar');
    await switchOff();
    await app.save('Ticket/EDIT/EDITAR', 400);
    expect(shownDialog()).toBeNull();
    expect(app.router.url).toBe('/ticket?orden=5');
  });
});
