import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_ORDERS, openApp, type App } from '../testing/app-testing';
import { press, typeIn, page } from '../testing/screen-testing';
import { NOTICE_WAIT_MS } from './hub-notices';

// A screen that saves and is left at once: its connection stays until the notice for the others has arrived.

describe('the notice of a screen that is being left', () => {
  let app: App;
  afterEach(async () => { vi.useRealTimers(); await app.close(); vi.restoreAllMocks(); });

  /** "Guardar y seguir" with an activity written, on a server that does not answer the notice yet. */
  async function saveAndGo() {
    app = await openApp('/ticket?orden=' + ALL_ORDERS[0].noSecuencia);
    let arrive!: () => void, fail!: (e: unknown) => void;
    app.hub.invoke.mockImplementation(() => new Promise<void>((resolve, reject) => { arrive = resolve; fail = reject; }));
    typeIn(app, 'app-waiting #modal-default input[placeholder^="Escribe una actividad"]', 'a medias');
    press(app, 'Clientes', '.hd-sidebar');
    await app.pause();
    press(page(), 'Guardar y seguir', 'dialog.hd-leave[open]');
    await app.pause();
    app.hub.stop.mockClear();
    await app.save('api/Trace');
    return { arrive: () => arrive(), fail: () => fail(new Error('Invocation canceled')) };
  }

  it('goes to the other screen at once and closes the connection only after the notice arrived', async () => {
    const notice = await saveAndGo();
    expect(app.router.url).toBe('/costumer');
    expect(app.hub.invoke).toHaveBeenCalledWith('refresh', 'ticket', 1, 4, 1);
    expect(app.hub.stop).not.toHaveBeenCalled();
    notice.arrive();
    await app.pause();
    expect(app.hub.stop).toHaveBeenCalledTimes(1);
  });

  it('closes it too when the notice fails', async () => {
    const notice = await saveAndGo();
    notice.fail();
    await app.pause();
    expect(app.hub.stop).toHaveBeenCalledTimes(1);
  });

  it('does not wait for ever for a server that does not answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await saveAndGo();
    expect(app.hub.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(NOTICE_WAIT_MS);
    expect(app.hub.stop).toHaveBeenCalledTimes(1);
  });
});
