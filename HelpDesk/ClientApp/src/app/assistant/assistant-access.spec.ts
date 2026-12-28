import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppComponent } from '../app.component';
import { SessionService } from '../services/session.service';
import { openScreen, press, typeIn, USERS } from '../testing/screen-testing';

// The floating chat exists only for a company that has the assistant, as the server says on every load of the application.

const load = (user: any) => {
  const s = openScreen(AppComponent, user, [{ provide: SessionService, useValue: { start: () => { } } }]);
  s.detect();
  const answer = (on: boolean) => { s.answer('api/Business/Assistant', { asistenteHabilitado: on }); s.detect(); };
  const chat = () => s.element.querySelector('app-assistant');
  return { s, answer, chat };
};

describe('the assistant of a company', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(Object.entries(USERS))('is there for %s when the company has it', (_, user) => {
    const app = load(user);
    app.answer(true);
    expect(app.chat()).not.toBeNull();
    expect(app.s.element.querySelector('.hd-fab')).not.toBeNull();
  });

  it.each(Object.entries(USERS))('is not there for %s when the company does not have it, root included', (_, user) => {
    const app = load(user);
    app.answer(false);
    expect(app.chat()).toBeNull();
    expect(app.s.element.querySelector('.hd-fab')).toBeNull();
    expect(app.s.element.querySelector('app-menu')).not.toBeNull();
  });

  it('is not there while the answer has not arrived', () => {
    const app = load(USERS.admin);
    expect(app.chat()).toBeNull();
  });

  it('is not there when the question fails, and nothing is said about it', () => {
    const app = load(USERS.admin);
    app.s.answer('api/Business/Assistant', {}, { status: 500 });
    app.s.detect();
    expect(app.chat()).toBeNull();
    expect(app.s.toasts()).toEqual([]);
  });

  it('is read again on a reload: what was answered before is not kept', () => {
    const first = load(USERS.admin);
    first.answer(true);
    expect(first.chat()).not.toBeNull();

    const reloaded = load(USERS.admin);
    expect(reloaded.chat()).toBeNull();
    reloaded.answer(false);
    expect(reloaded.chat()).toBeNull();

    const again = load(USERS.admin);
    again.answer(true);
    expect(again.chat()).not.toBeNull();
  });

  it.each([true, false])('is asked for after signing in (the company has it: %s)', on => {
    const signIn = load(null);
    signIn.s.http.expectNone(r => r.url.endsWith('Business/Assistant'));
    signIn.s.service.reload = vi.fn();
    typeIn(signIn.s, '[formcontrolname=user]', 'admin');
    typeIn(signIn.s, '[formcontrolname=pwd]', 'secreto');
    press(signIn.s, 'Ingresar');
    signIn.s.answer('api/Login', USERS.admin);
    signIn.s.detect();
    // The sign-in loads the application again; until then nothing of it is shown.
    expect(signIn.s.service.reload).toHaveBeenCalled();
    expect(signIn.chat()).toBeNull();

    const app = load(signIn.s.service.getUser());
    app.answer(on);
    expect(app.chat() !== null).toBe(on);
  });

  it('is not asked on the page of the customer', () => {
    history.pushState({}, '', '/t/abc');
    const app = load(USERS.admin);
    app.s.http.expectNone(r => r.url.endsWith('Business/Assistant'));
    history.pushState({}, '', '/');
  });
});
