import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Type } from '@angular/core';
import { CostumerComponent } from './costumer/costumer.component';
import { EmpresaComponent } from './empresa/empresa.component';
import { UserComponent } from './user/user.component';
import { hideOpenModals, showModal } from '../../../ui/page-behaviors';
import { openScreen, reply, Screen, shownDialog, USERS } from '../../../testing/screen-testing';

// The "Enabled" switch inside the windows of a customer, a user and a company.

const customer = { id: 7, nombre: 'Farmacia San Rafael', rnc: '130000011', contacto: '', telefono: '', extension: '', correo: '', departamento: '', direccion: '', idEmpresa: 1, habilitado: true as boolean | null };
const person = { id: 9, nombre: 'Carlos Ramírez', numDocumento: '001-3', cuentaUsuario: 'tecnico1', correo: 'carlos@demo.test', acceso: 'TECNICO', idEmpresa: 1, image: null, habilitado: true as boolean | null };
const company = { id: 5, razonSocial: 'Taller Central', rnc: '101', sectorComercial: '', telefono: '', noAutorizacion: '', correo: '', contrasena: null, secuenciaticket: '13', url: '', host: '', port: null, direccion: '', condicionesTaller: '', condicionesDomicilio: '', image: null, habilitado: true as boolean | null };

const ok = { code: '1', title: 'Listo', message: 'ok', icon: 'success' };

function open<T>(type: Type<T>, user: any): Screen<any> {
  const s = openScreen<any>(type, user);
  s.settle();
  s.detect();
  return s;
}

function show(s: Screen<any>, option: 'add' | 'edit' | 'delete', record: object) {
  s.component.fillModal(option, option === 'add' ? {} : { ...record });
  s.settle();
  s.detect();
  showModal(s.element.querySelector<HTMLElement>('#modal-default'));
}

const toggle = (s: Screen<any>) => s.element.querySelector<HTMLInputElement>('#modal-default input[role=switch][formcontrolname=habilitado]');
const press = (s: Screen<any>) => { toggle(s)!.click(); s.detect(); };
const warning = (s: Screen<any>) => s.element.querySelector('#modal-default .hd-alert-warn[role=alert]')?.textContent!.trim() ?? null;

function saved(s: Screen<any>, save: () => unknown, path: string): any {
  save();
  const request = s.http.expectOne(r => r.method === 'POST' && r.url.endsWith(path));
  request.flush(ok);
  return request.request.body;
}

beforeEach(() => vi.stubGlobal('alert', vi.fn()));
afterEach(() => { hideOpenModals(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const windows = [
  {
    name: 'customer', type: CostumerComponent as Type<any>, record: customer, label: 'Cliente habilitado', allowed: [USERS.admin, USERS.root],
    denied: [USERS.moderator, USERS.technician], editor: USERS.admin, put: (user: any) => 'Costumer/Put/' + user.id,
    save: (s: Screen<any>) => () => s.component.edit(), create: 'api/Costumer',
    text: 'Al guardar, el cliente queda deshabilitado. Sus órdenes se conservan.'
  },
  {
    name: 'user', type: UserComponent as Type<any>, record: person, label: 'Usuario habilitado', allowed: [USERS.admin, USERS.root],
    denied: [], editor: USERS.admin, put: (user: any) => 'User/Put/' + user.id,
    save: (s: Screen<any>) => () => s.component.edit(), create: 'api/User',
    text: 'Al guardar, Carlos Ramírez ya no podrá iniciar sesión.'
  },
  {
    name: 'company', type: EmpresaComponent as Type<any>, record: company, label: 'Empresa habilitada', allowed: [USERS.root],
    denied: [USERS.admin], editor: USERS.root, put: (user: any) => 'Business/Put/' + user.id,
    save: (s: Screen<any>) => () => s.component.edit(), create: 'api/Business/1',
    text: 'Al guardar, nadie de esta empresa podrá iniciar sesión, salvo root.'
  }
];

describe.each(windows)('the enabled switch of the $name window', w => {
  const edit = (record: object = w.record, user: any = w.editor) => {
    const s = open(w.type, user);
    show(s, 'edit', record);
    return s;
  };

  it('is the last section when editing, for who has the switch of the table', () => {
    for (const user of w.allowed) {
      const s = edit(w.record, user);
      const sections = s.element.querySelectorAll('#modal-default section.hd-section');
      const last = sections[sections.length - 1];
      expect(last.querySelector('h3')!.textContent).toContain('Estado');
      expect(last.querySelector('label[for="' + toggle(s)!.id + '"]')!.textContent!.trim()).toBe(w.label);
      expect(toggle(s)!.disabled).toBe(false);
      hideOpenModals();
    }
  });

  it('is not shown to other roles', () => {
    for (const user of w.denied) {
      const s = edit(w.record, user);
      expect(toggle(s)).toBeNull();
      hideOpenModals();
    }
  });

  it('is not shown when creating, and the new record is sent enabled', () => {
    const s = open(w.type, w.editor);
    show(s, 'add', {});
    expect(toggle(s)).toBeNull();
    s.component.add();
    const request = s.http.expectOne(r => r.method === 'POST' && r.url.endsWith(w.create));
    expect(request.request.body.habilitado).toBe(true);
  });

  it('is not shown in the window that asks to disable', () => {
    const s = open(w.type, w.editor);
    show(s, 'delete', w.record);
    expect(toggle(s)).toBeNull();
  });

  it('shows the stored value', () => {
    expect(toggle(edit())!.checked).toBe(true);
    hideOpenModals();
    expect(toggle(edit({ ...w.record, habilitado: false }))!.checked).toBe(false);
    hideOpenModals();
    expect(toggle(edit({ ...w.record, habilitado: null }))!.checked).toBe(false);
  });

  it('sends it switched off, and on again', () => {
    const off = edit();
    press(off);
    expect(saved(off, w.save(off), w.put(w.editor)).habilitado).toBe(false);
    hideOpenModals();
    const on = edit({ ...w.record, habilitado: false });
    press(on);
    expect(saved(on, w.save(on), w.put(w.editor)).habilitado).toBe(true);
  });

  it('leaves a disabled record disabled when something else is edited', () => {
    for (const stored of [false, null]) {
      const s = edit({ ...w.record, habilitado: stored });
      s.component.form.patchValue({ correo: 'otro@demo.test' });
      const body = saved(s, w.save(s), w.put(w.editor));
      expect(body).toHaveProperty('habilitado', stored);
      hideOpenModals();
    }
  });

  it('warns before saving that it is being switched off, and only then', () => {
    const s = edit();
    expect(warning(s)).toBeNull();
    press(s);
    expect(warning(s)).toBe(w.text);
    press(s);
    expect(warning(s)).toBeNull();
    hideOpenModals();
    const already = edit({ ...w.record, habilitado: false });
    expect(warning(already)).toBeNull();
    press(already);
    press(already);
    expect(warning(already)).toBeNull();
  });

  it('counts as a change that is asked about before closing', async () => {
    const s = edit();
    expect(s.component.canClose()).toBe(true);
    press(s);
    const answer = s.component.canClose();
    await new Promise(resolve => setTimeout(resolve));
    expect(shownDialog()!.title).toBe('Cambios sin guardar');
    await reply('Quedarme');
    expect(await answer).toBe(false);
  });
});

describe('the enabled switch, what each window adds', () => {
  it('names the user as typed, as text', () => {
    const s = open(UserComponent, USERS.admin);
    show(s, 'edit', person);
    press(s);
    s.component.form.patchValue({ nombre: '<b>Eva</b>' });
    s.detect();
    expect(warning(s)).toBe('Al guardar, <b>Eva</b> ya no podrá iniciar sesión.');
    expect(s.element.querySelector('#modal-default .hd-alert b')).toBeNull();
  });

  it('takes the window to its end when the notice appears', async () => {
    const s = open(CostumerComponent, USERS.admin);
    show(s, 'edit', customer);
    await new Promise(resolve => setTimeout(resolve));
    const body = s.element.querySelector<HTMLElement>('#modal-default .hd-dialog-body')!;
    Object.defineProperty(body, 'scrollHeight', { value: 900 });
    press(s);
    await new Promise(resolve => setTimeout(resolve));
    expect(body.scrollTop).toBe(900);
  });

  it('is locked on the own user of an administrator, who sends the stored value', () => {
    const s = open(UserComponent, USERS.admin);
    show(s, 'edit', { ...person, id: USERS.admin.id, acceso: 'ADMINISTRADOR' });
    expect(toggle(s)!.disabled).toBe(true);
    expect(s.element.querySelector('#modal-default .hd-switch-row')!.textContent).toContain('No puedes cambiar el estado de tu propio usuario.');
    expect(saved(s, () => s.component.edit(), 'User/Put/2').habilitado).toBe(true);
  });

  it('works for root on its own user', () => {
    const s = open(UserComponent, USERS.root);
    show(s, 'edit', { ...person, id: USERS.root.id, acceso: 'ROOT' });
    expect(toggle(s)!.disabled).toBe(false);
  });

  it('tells the others and the session of the user only when the status changed', () => {
    const untouched = open(UserComponent, USERS.admin);
    show(untouched, 'edit', person);
    saved(untouched, () => untouched.component.edit(), 'User/Put/2');
    expect(untouched.hub.invoke).toHaveBeenCalledWith('refresh', 'users', 1, 9, 0);
    expect(untouched.hub.invoke.mock.calls.filter(call => call[1] === 'session')).toEqual([]);
    for (const [stored, sent] of [[true, 0], [false, 1]] as const) {
      hideOpenModals();
      const s = open(UserComponent, USERS.admin);
      show(s, 'edit', { ...person, habilitado: stored });
      press(s);
      saved(s, () => s.component.edit(), 'User/Put/2');
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'users', 1, 9, 0);
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'session', 1, 9, sent);
    }
  });

  it('tells the others of a customer and of a company as a save always did', () => {
    const c = open(CostumerComponent, USERS.admin);
    show(c, 'edit', customer);
    press(c);
    saved(c, () => c.component.edit(), 'Costumer/Put/2');
    expect(c.hub.invoke).toHaveBeenCalledWith('refresh', 'costumer', 1, 7, 0);
    hideOpenModals();
    const e = open(EmpresaComponent, USERS.root);
    show(e, 'edit', company);
    press(e);
    saved(e, () => e.component.edit(), 'Business/Put/1');
    expect(e.hub.invoke).toHaveBeenCalledWith('refresh', 'empresa', 5, 0, 0);
  });

  it('keeps the value of a company that an administrator saves', () => {
    for (const stored of [true, false, null]) {
      const s = open(EmpresaComponent, USERS.admin);
      show(s, 'edit', { ...company, id: 1, habilitado: stored });
      expect(s.component.sections().map((section: any) => section.id)).not.toContain('estado');
      expect(saved(s, () => s.component.edit(), 'Business/Put/2')).toHaveProperty('habilitado', stored);
      hideOpenModals();
    }
  });

  it('is in the index and folds with the other sections of a company', () => {
    const s = open(EmpresaComponent, USERS.root);
    show(s, 'edit', company);
    const index = Array.from(s.element.querySelectorAll('#modal-default .hd-index button')).map(b => b.textContent!.trim());
    expect(index.at(-1)).toBe('Estado');
    const fold = s.element.querySelector<HTMLButtonElement>('#emp-estado .emp-toggle')!;
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(fold.textContent).toContain('Empresa habilitada');
    fold.click();
    s.detect();
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    press(s);
    expect(fold.textContent).toContain('Empresa deshabilitada');
  });
});
