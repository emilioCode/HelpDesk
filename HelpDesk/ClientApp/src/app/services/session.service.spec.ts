import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as signalR from '@microsoft/signalr';
import { SessionService } from './session.service';
import { fakeHub, FakeHub } from '../testing/screen-testing';

const HOUR = 3600_000;

describe('SessionService', () => {
  let hub: FakeHub;
  let user: any;
  let api: any;
  let session: SessionService;
  let dialogs: any;
  let assistant: { ask: ReturnType<typeof vi.fn> };
  const zone: any = { runOutsideAngular: (fn: () => void) => fn(), run: (fn: () => any) => fn() };

  beforeEach(() => {
    vi.useFakeTimers();
    hub = fakeHub();
    user = { id: 2, idEmpresa: 1, token: 'tok', expiresAt: new Date(Date.now() + HOUR).toISOString(), tokenLifetimeMs: HOUR };
    api = {
      baseUrl: 'http://app/',
      messages: { titleSessionExpired: 'Sesión expirada', userDisabled: 'Deshabilitado', accessChanged: 'Cambió', titleSessionExpiring: 'Por expirar', sessionExpiring: 'Continuar?', continueSession: 'Continuar' },
      getUser: () => user,
      getToken: () => user && user.token,
      getTokenExpiry: () => user && user.expiresAt ? new Date(user.expiresAt) : null,
      expireSession: vi.fn(),
      closeSession: vi.fn(() => { user = null; }),
      sessionEnded: vi.fn(),
      post: vi.fn(() => ({ subscribe: (ok: (r: any) => void) => ok({ token: 'new', expiresAt: new Date(Date.now() + HOUR).toISOString() }) })),
      setToken: vi.fn()
    };
    dialogs = { alert: vi.fn(() => Promise.resolve(true)) };
    assistant = { ask: vi.fn() };
    session = new SessionService(api, zone, dialogs, assistant as any);
    vi.spyOn(console, 'error').mockImplementation(() => { });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  describe('the life of the token', () => {
    const expiresIn = (ms: number, lifetime = HOUR) => { user.expiresAt = new Date(Date.now() + ms).toISOString(); user.tokenLifetimeMs = lifetime; };

    it('does nothing when nobody is signed in', () => {
      user = null;
      session.check();
      expect(dialogs.alert).not.toHaveBeenCalled();
      expect(api.post).not.toHaveBeenCalled();
    });

    it('ends the session when the token has expired', () => {
      expiresIn(-1000);
      session.check();
      expect(api.expireSession).toHaveBeenCalled();
    });

    it('leaves a token with most of its life alone', () => {
      session.check();
      expect(api.post).not.toHaveBeenCalled();
      expect(dialogs.alert).not.toHaveBeenCalled();
    });

    it('asks for a new token when less than half is left and the person is active', () => {
      expiresIn(HOUR / 3);
      session.check();
      expect(api.post).toHaveBeenCalledWith('Login/Refresh', {});
      expect(api.setToken).toHaveBeenCalledWith('new', expect.any(String));
    });

    it('warns once when the person is idle and the token is about to end', () => {
      session.start();
      vi.advanceTimersByTime(HOUR - 5 * 60_000);       // the person did nothing for most of the hour
      user.expiresAt = new Date(Date.now() + 5000).toISOString();
      session.check(); session.check();
      expect(dialogs.alert).toHaveBeenCalledTimes(1);
      expect(dialogs.alert.mock.calls[0][0]).toMatchObject({ title: 'Por expirar', button: 'Continuar', passing: true });
    });

    it('renews the token when the person chooses to continue', async () => {
      session.start();
      vi.advanceTimersByTime(HOUR - 5 * 60_000);
      user.expiresAt = new Date(Date.now() + 5000).toISOString();
      session.check();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.post).toHaveBeenCalledWith('Login/Refresh', {});
    });

    it('lets the token end when the warning is closed without continuing', async () => {
      dialogs.alert = vi.fn(() => Promise.resolve(null));
      session.start();
      vi.advanceTimersByTime(HOUR - 5 * 60_000);
      user.expiresAt = new Date(Date.now() + 5000).toISOString();
      session.check();
      await vi.advanceTimersByTimeAsync(0);
      expect(api.post).not.toHaveBeenCalled();
    });

    it('does not ask for two tokens at once', () => {
      api.post = vi.fn(() => ({ subscribe: () => { } }));       // an answer that has not come yet
      expiresIn(HOUR / 3);
      session.check(); session.check();
      expect(api.post).toHaveBeenCalledTimes(1);
    });

    it('can ask again after a failed renewal', () => {
      api.post = vi.fn(() => ({ subscribe: (_: unknown, fail: () => void) => fail() }));
      expiresIn(HOUR / 3);
      session.check(); session.check();
      expect(api.post).toHaveBeenCalledTimes(2);
    });
  });

  describe('start', () => {
    it('checks the token every 15 seconds, and the notices every 2', () => {
      const check = vi.spyOn(session, 'check');
      session.start();
      vi.advanceTimersByTime(15_000);
      expect(check).toHaveBeenCalled();
    });

    it('counts clicks and keys as activity, so an active person is renewed', () => {
      session.start();
      vi.advanceTimersByTime(HOUR / 2 + 60_000);
      document.dispatchEvent(new Event('click'));
      user.expiresAt = new Date(Date.now() + HOUR / 3).toISOString();
      session.check();
      expect(api.post).toHaveBeenCalled();
    });

    it('checks again when the tab becomes visible', () => {
      const check = vi.spyOn(session, 'check');
      session.start();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(check).toHaveBeenCalled();
    });
  });

  describe('notices of the server', () => {
    it('opens one connection while somebody is signed in', () => {
      session.start();
      expect(hub.start).toHaveBeenCalledTimes(1);
      session.check();
      expect(hub.start).toHaveBeenCalledTimes(1);
    });

    it('closes the connection after signing out', () => {
      session.start();
      user = null;
      session.check();
      expect(hub.stop).toHaveBeenCalled();
    });

    it('ends the session a second after the person was disabled', () => {
      session.start();
      hub.emit('refresh', 'session', 1, 2, 0);
      expect(api.closeSession).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(api.closeSession).toHaveBeenCalled();
      expect(api.sessionEnded).toHaveBeenCalledWith('Deshabilitado');
    });

    it('ends the session at once when the role or the company changed', () => {
      session.start();
      hub.emit('refresh', 'session', 1, 2, 2);
      expect(api.sessionEnded).toHaveBeenCalledWith('Cambió');
    });

    it('ignores the notices about other people and other kinds', () => {
      session.start();
      hub.emit('refresh', 'session', 1, 9, 0);
      hub.emit('refresh', 'ticket', 1, 2, 0);
      hub.emit('refresh', 'session', 2, 2, 0);
      vi.advanceTimersByTime(2000);
      expect(api.closeSession).not.toHaveBeenCalled();
    });

    it('survives a connection that does not start', async () => {
      hub.start.mockReturnValueOnce(Promise.reject(new Error('no')));
      session.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe('the notice that the assistant was switched on or off', () => {
    const connected = async () => { session.start(); await vi.advanceTimersByTimeAsync(0); assistant.ask.mockClear(); };
    const failing = () => hub.start.mockImplementation(() => Promise.reject(new Error('no server')));
    const starts = () => hub.start.mock.calls.length;

    it('asks again once connected, on the notice and after a reconnection', async () => {
      session.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(assistant.ask).toHaveBeenCalledTimes(1);
      hub.emit('assistantChanged');
      hub.reconnect();
      expect(assistant.ask).toHaveBeenCalledTimes(3);
    });

    it('does not connect while nobody is signed in', async () => {
      user = null;
      session.start();
      await vi.advanceTimersByTimeAsync(120_000);
      expect(starts()).toBe(0);
      expect(assistant.ask).not.toHaveBeenCalled();
    });

    it('keeps trying to reconnect, never more often than once a minute after the first tries', () => {
      const policy = vi.spyOn(signalR.HubConnectionBuilder.prototype, 'withAutomaticReconnect');
      session.start();
      const next = (previousRetryCount: number) =>
        (policy.mock.calls[0][0] as signalR.IRetryPolicy).nextRetryDelayInMilliseconds({ previousRetryCount } as signalR.RetryContext);
      expect([0, 1, 2, 3, 4, 50].map(next)).toEqual([0, 2000, 10000, 30000, 60000, 60000]);
    });

    it('tries a failed first connection again, waiting longer each time', async () => {
      failing();
      session.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(starts()).toBe(1);
      for (const [wait, count] of [[2000, 2], [10000, 3], [30000, 4], [60000, 5], [60000, 6]]) {
        await vi.advanceTimersByTimeAsync(wait - 1);
        expect(starts()).toBe(count - 1);
        await vi.advanceTimersByTimeAsync(1);
        expect(starts()).toBe(count);
      }
      hub.start.mockImplementation(() => Promise.resolve());
      await vi.advanceTimersByTimeAsync(60_000);
      expect(assistant.ask).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(starts()).toBe(7);
    });

    it('starts again a connection the server closed for good', async () => {
      await connected();
      hub.drop();
      await vi.advanceTimersByTimeAsync(2000);
      expect(starts()).toBe(2);
      expect(assistant.ask).toHaveBeenCalledTimes(1);
    });

    it('closes on signing out, and neither the close nor a pending try opens it again', async () => {
      failing();
      session.start();
      await vi.advanceTimersByTimeAsync(0);
      user = null;
      await vi.advanceTimersByTimeAsync(2000);
      expect(hub.stop).toHaveBeenCalledTimes(1);
      const tried = starts();
      hub.drop();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(starts()).toBe(tried);
    });

    it('asks nothing when the connection opens after signing out', async () => {
      let open: () => void;
      hub.start.mockImplementation(() => new Promise<void>(resolve => open = resolve));
      session.start();
      user = null;
      await vi.advanceTimersByTimeAsync(2000);
      open!();
      await vi.advanceTimersByTimeAsync(0);
      expect(assistant.ask).not.toHaveBeenCalled();
    });
  });
});
