import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserComponent } from './user.component';
import { openScreen, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { installPageBehaviors, isModalOpen } from '../../../../ui/page-behaviors';

const users = [
  { id: 2, nombre: 'Ana Pérez', numDocumento: '001-1', cuentaUsuario: 'admin', correo: 'ana@demo.test', acceso: 'ADMINISTRADOR', idEmpresa: 1, habilitado: true, image: null },
  { id: 4, nombre: 'Carlos Ramírez', numDocumento: '001-3', cuentaUsuario: 'tecnico1', correo: 'carlos@demo.test', acceso: 'TECNICO', idEmpresa: 1, habilitado: true, image: 'YWJj' }
];

function open(user: any = USERS.admin) {
  const s = openScreen(UserComponent, user);
  s.answer('User/' + user.id + '/*', users);
  s.detect();
  return s;
}
const rowOf = (s: ReturnType<typeof open>, text: string) => Array.from(s.element.querySelectorAll('tbody tr')).find(r => r.textContent!.includes(text))!;

// The buttons of the screen pressed one by one, as a person would, instead of calling the methods.
describe('UserComponent, pressing the buttons', () => {
  installPageBehaviors();
  afterEach(() => vi.restoreAllMocks());

  it('opens at the top: what was scrolled before is undone once the window is on screen', async () => {
    const s = open();
    const window_ = s.element.querySelector<HTMLElement>('#modal-default')!;
    const body = window_.querySelector<HTMLElement>('.hd-dialog-body')!;
    let top = 200;
    Object.defineProperty(body, 'scrollTop', { configurable: true, get: () => top, set: (value: number) => { if (window_.style.display === 'block') top = value; } });
    edit(s, 'Carlos Ramírez');
    await new Promise(resolve => setTimeout(resolve));
    expect(top).toBe(0);
  });

  // Where things end up needs a real layout: that is checked in a browser. Here the places are given.
  it('brings a field reached with Tab, or pressed, whole above the foot', () => {
    const s = open();
    press(s, 'Crear usuario'); s.answer('Business/2', []); s.detect();
    const body = s.element.querySelector<HTMLElement>('#modal-default .hd-dialog-body')!;
    const control = body.querySelector<HTMLElement>('[formcontrolname=correo]')!;
    const place = (element: Element, top: number, bottom: number) =>
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top, bottom, height: bottom - top } as DOMRect);
    place(body, 100, 500);
    place(control.closest('.form-group')!, 450, 580);
    let top = 0;
    Object.defineProperty(body, 'scrollTop', { configurable: true, get: () => top, set: (value: number) => { top = value; } });
    control.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
    expect(top).toBe(0);
    control.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }));
    expect(top).toBe(84);
    top = 0;
    control.click();
    expect(top).toBe(84);
  });

  it('"Crear usuario" opens an empty form, and "Crear" sends what was typed', () => {
    const s = open();
    press(s, 'Crear usuario'); s.answer('Business/2', []); s.detect();
    expect(s.component.option).toBe('add');
    typeIn(s, '[formcontrolname=nombre]', 'Nuevo Usuario');
    typeIn(s, '[formcontrolname=numDocumento]', '9');
    typeIn(s, '[formcontrolname=cuentaUsuario]', 'nuevo1');
    s.answer('Login/1/nuevo1', true);
    press(s, '[data-role=TECNICO]');
    typeIn(s, '[formcontrolname=contrasena]', '123456');
    press(s, 'Crear usuario', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('api/User') && r.method === 'POST');
    expect(req.request.body).toMatchObject({ nombre: 'Nuevo Usuario', cuentaUsuario: 'nuevo1', contrasena: '123456' });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
    expect(s.toasts()).toContain('Listo: ok');
  });

  it('checks the account name when the field changes', () => {
    const s = open();
    press(s, 'Crear usuario'); s.answer('Business/2', []); s.detect();
    typeIn(s, '[formcontrolname=cuentaUsuario]', 'admin');
    s.answer('Login/1/admin', false);
    s.detect();
    expect(s.component.renderHTML1).toContain('has-warning');
  });

  it('the pencil of a row opens that user and "Guardar" sends the change', () => {
    const s = open();
    rowOf(s, 'Carlos Ramírez').querySelector<HTMLElement>('a.btn-link')!.click(); s.detect(); s.answer('Business/2', []); s.detect();
    expect(s.component.option).toBe('edit');
    typeIn(s, '[formcontrolname=nombre]', 'Carlos R.');
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('User/Put/2'));
    expect(req.request.body).toMatchObject({ id: 4, nombre: 'Carlos R.' });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  it('the switch of a row disables the user', () => {
    const s = open();
    rowOf(s, 'Carlos Ramírez').querySelectorAll<HTMLElement>('a.btn-link')[1].click(); s.detect();
    const req = s.http.expectOne(r => r.method === 'POST');
    expect(req.request.url).toContain('User/Put');
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  it('"Quitar" takes the photo off, and choosing a file puts one', async () => {
    const s = open();
    rowOf(s, 'Carlos Ramírez').querySelector<HTMLElement>('a.btn-link')!.click(); s.detect(); s.answer('Business/2', []); s.detect();
    press(s, 'Quitar');
    expect(s.component.user.image).toBeNull();
    const input = s.element.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: { item: () => new File(['abc'], 'a.png', { type: 'image/png' }), length: 1 }, configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(s.component.user.image).toBe('YWJj'));
  });

  const windowOf = (s: ReturnType<typeof open>) => s.element.querySelector<HTMLElement>('#modal-default')!;
  const create = (s: ReturnType<typeof open>) => {
    press(s, 'Crear usuario'); s.answer('Business/2', []); s.detect();
  };
  const edit = (s: ReturnType<typeof open>, name: string) => {
    rowOf(s, name).querySelector<HTMLElement>('a.btn-link')!.click(); s.detect(); s.answer('Business/2', []); s.detect();
  };

  it('"Cancelar" closes an untouched window and reloads the list', () => {
    const s = open(); create(s);
    press(s, 'Cancelar', '.hd-dialog-foot');
    expect(isModalOpen(windowOf(s))).toBe(false);
    s.answer('User/2/*', users);
  });

  it('asks before losing what was typed, and "Quedarme" keeps it', async () => {
    const s = open(); create(s);
    typeIn(s, '[formcontrolname=nombre]', 'A medias');
    press(s, '.hd-dialog-cross');
    expect(shownDialog()!.title).toBe('Cambios sin guardar');
    await reply('Quedarme');
    expect(isModalOpen(windowOf(s))).toBe(true);
    expect(s.component.form.value.nombre).toBe('A medias');
  });

  it('"Guardar y seguir" saves and closes with one reload', async () => {
    const s = open(); edit(s, 'Carlos Ramírez');
    typeIn(s, '[formcontrolname=nombre]', 'Carlos R.');
    press(s, 'Cancelar', '.hd-dialog-foot');
    await reply('Guardar y seguir');
    s.answer('User/Put/2', { code: '1', title: 'Listo', message: 'ok', icon: 'success' });
    await new Promise(resolve => setTimeout(resolve));
    expect(isModalOpen(windowOf(s))).toBe(false);
    s.answer('User/2/*', users);
  });

  it('a save that fails keeps the window and what was typed', () => {
    const s = open(); edit(s, 'Carlos Ramírez');
    typeIn(s, '[formcontrolname=nombre]', 'Carlos R.');
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    s.answer('User/Put/2', {}, { status: 400 });
    expect(isModalOpen(windowOf(s))).toBe(true);
    expect(s.component.form.value.nombre).toBe('Carlos R.');
  });

  it('names the person and the role as saved under the title, and shows the photo', () => {
    const s = open(); edit(s, 'Carlos Ramírez');
    typeIn(s, '[formcontrolname=nombre]', 'Otro');
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toBe('Editar usuario');
    expect(s.element.querySelector('.hd-dialog-text')!.textContent).toBe('Carlos Ramírez · Técnico');
    expect(s.element.querySelector<HTMLImageElement>('img.hd-photo-preview')!.src).toContain('data:image/jpeg;base64,YWJj');
  });

  it('offers the roles as option buttons, and keeps the chosen one by its name', () => {
    const s = open(); edit(s, 'Carlos Ramírez');
    const radios = Array.from(s.element.querySelectorAll<HTMLInputElement>('input[type=radio]'));
    expect(radios.map(r => r.parentElement!.textContent!.trim())).toEqual(['Técnico', 'Moderador', 'Administrador']);
    expect(radios.find(r => r.checked)!.dataset['role']).toBe('TECNICO');
    press(s, '[data-role=MODERADOR]');
    expect(s.component.form.value.acceso).toBe('MODERADOR');
  });

  it('offers root the role of root too, and only shows a window that disables', () => {
    const s = open(USERS.root);
    s.component.fillModal('delete', { ...users[1] }); s.answer('Business/1', []); s.detect();
    expect(s.element.querySelector('[data-role=ROOT] + span')!.textContent).toBe('Root');
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toBe('¿Seguro que desea deshabilitar este Usuario?');
    const foot = Array.from(s.element.querySelectorAll('.hd-dialog-foot button')).map(b => b.textContent!.trim());
    expect(foot).toEqual(['Cerrar']);
    expect(s.element.querySelector<HTMLButtonElement>('.hd-photo-change')!.disabled).toBe(true);
    expect(s.element.querySelector('.hd-photo-remove')).toBeNull();
    s.component.user = undefined;
    expect(s.component.windowText).toBe('');
  });

  it('shows no create button below administrator', () => {
    const s = openScreen(UserComponent, USERS.technician); s.detect();
    expect(s.element.textContent).not.toContain('Crear usuario');
    s.settle();
  });

  describe('the enabled toggle of one\'s own row', () => {
    const why = 'No puedes cambiar el estado de tu propio usuario.';
    const rootRow = { id: 1, nombre: 'Root', numDocumento: '000', cuentaUsuario: 'root', correo: null, acceso: 'ROOT', idEmpresa: 1, habilitado: true, image: null };
    const toggleOf = (s: ReturnType<typeof open>, name: string) => rowOf(s, name).querySelectorAll<HTMLElement>('.btn-link')[1];
    const ok = { code: '1', title: 'Listo', message: 'ok', icon: 'success' };
    const openAsRoot = () => {
      const s = openScreen(UserComponent, USERS.root);
      s.answer('User/1/*', [rootRow, ...users].map(u => ({ ...u })));
      s.detect();
      return s;
    };

    it('does nothing for an administrator: no request, no notice, no change', () => {
      const s = open();
      toggleOf(s, 'Ana Pérez').click(); s.detect();
      s.http.expectNone(r => r.method === 'POST');
      expect(s.hub.invoke).not.toHaveBeenCalled();
      expect(toggleOf(s, 'Ana Pérez').querySelector('.fa-toggle-on')).not.toBeNull();
      expect(toggleOf(s, 'Ana Pérez').querySelector('.fa-toggle-off')).toBeNull();
    });

    it('is a button that keyboard and touch reach, and says whose it is, its state and why it is locked', () => {
      const s = open();
      const toggle = toggleOf(s, 'Ana Pérez') as HTMLButtonElement;
      // Enter and Space press a native button as a click does; not natively disabled, so Tab still reaches it.
      expect(toggle.tagName).toBe('BUTTON');
      expect(toggle.type).toBe('button');
      expect(toggle.disabled).toBe(false);
      expect(toggle.getAttribute('aria-disabled')).toBe('true');
      expect(toggle.getAttribute('role')).toBe('switch');
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      expect(toggle.getAttribute('aria-label')).toBe('Usuario habilitado: Ana Pérez');
      expect(toggle.title).toBe(why);
      expect(s.element.querySelector('#' + toggle.getAttribute('aria-describedby'))!.textContent).toBe(why);
    });

    it('is refused by the code of the toggle too, not only by the button', () => {
      const s = open();
      const me = { ...users[0] };
      s.component.fillModal('delete', me); s.answer('Business/2', []);
      s.component.delete();
      s.http.expectNone(r => r.method === 'POST');
      expect(s.hub.invoke).not.toHaveBeenCalled();
      expect(me.habilitado).toBe(true);
      expect(s.component.service.isLoading).toBe(false);
    });

    it('leaves the other rows as they were: the change is sent and told', () => {
      const s = open();
      expect(toggleOf(s, 'Carlos Ramírez').getAttribute('aria-disabled')).toBeNull();
      toggleOf(s, 'Carlos Ramírez').click(); s.detect();
      const req = s.http.expectOne(r => r.method === 'POST');
      expect(req.request.body).toMatchObject({ id: 4, habilitado: false });
      req.flush(ok);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'users', 1, 4, 0);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'session', 1, 4, 0);
    });

    it('stays open to root on its own row', () => {
      const s = openAsRoot();
      expect(toggleOf(s, 'Root').getAttribute('aria-disabled')).toBeNull();
      toggleOf(s, 'Root').click(); s.detect();
      const req = s.http.expectOne(r => r.method === 'POST');
      expect(req.request.body).toMatchObject({ id: 1, habilitado: false });
      req.flush(ok);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'session', 1, 1, 0);
    });

    it.each([
      ['an administrator', open, ['Ana Pérez', 'Carlos Ramírez'], ['Ana Pérez']],
      ['root', openAsRoot, ['Root', 'Ana Pérez', 'Carlos Ramírez'], []]
    ])('is locked in the table and in the window alike for %s', (_who, start, names, locked) => {
      const s = start();
      const inTable = names.filter(n => toggleOf(s, n).getAttribute('aria-disabled') === 'true');
      const inWindow = names.filter(n => {
        rowOf(s, n).querySelector<HTMLElement>('a.btn-link')!.click(); s.detect(); s.settle({ 'Business/': [] }); s.detect();
        return s.element.querySelector<HTMLInputElement>('#user-enabled')!.disabled;
      });
      expect(inTable).toEqual(locked);
      expect(inWindow).toEqual(locked);
    });
  });
});
