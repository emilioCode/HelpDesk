import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmpresaComponent } from './empresa.component';
import { hideOpenModals, installPageBehaviors, isModalOpen, showModal } from '../../../../ui/page-behaviors';
import { openScreen, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';

const companies = [
  { id: 1, razonSocial: 'Demo Company', sectorComercial: 'Servicios', rnc: '101', telefono: '809', noAutorizacion: '', correo: 's@demo.test', contrasena: null, secuenciaticket: '13', url: '', host: 'mailpit', port: 1025, direccion: 'Av. 1', condicionesTaller: '', condicionesDomicilio: '', habilitado: true, image: null }
];

function open(user: any = USERS.admin) {
  const s = openScreen(EmpresaComponent, user);
  if (user.acceso === 'ADMINISTRADOR' || user.acceso === 'ROOT') s.answer('Business/' + user.id, companies);
  s.detect();
  return s;
}

describe('EmpresaComponent', () => {
  const alertSpy = vi.fn();
  beforeEach(() => { alertSpy.mockClear(); vi.stubGlobal('alert', alertSpy); });
  afterEach(() => { hideOpenModals(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('lists the companies', () => {
    const s = open();
    expect(s.element.querySelectorAll('tbody tr').length).toBe(1);
    expect(s.element.textContent).toContain('Demo Company');
  });

  it('keeps out a person below administrator', () => {
    const s = openScreen(EmpresaComponent, USERS.moderator);
    s.detect();
    expect(alertSpy).toHaveBeenCalledWith(s.service.messages.noPermissionToAccess);
    s.http.expectNone(r => r.url.includes('/Business/'));
  });

  it('shows the error when the list cannot be loaded', () => {
    const s = openScreen(EmpresaComponent);
    s.detect();
    s.answer('Business/2', { errors: [{ detail: 'Caído' }] }, { status: 400 });
    expect(s.notify).toHaveBeenCalledWith('Aviso', 'Caído', 'warning');
  });

  describe('the window of a company', () => {
    it('shows the data when editing and asks for the name and the sequence of orders', () => {
      const s = open();
      s.component.fillModal('edit', { ...companies[0] });
      expect(s.component.form.get('razonSocial')!.value).toBe('Demo Company');
      s.component.form.patchValue({ razonSocial: '', secuenciaticket: '' });
      expect(s.component.form.get('razonSocial')!.hasError('required')).toBe(true);
      expect(s.component.form.get('secuenciaticket')!.hasError('required')).toBe(true);
    });

    it('limits the length of the fields and checks the e-mail', () => {
      const s = open();
      s.component.fillModal('edit', { ...companies[0] });
      s.component.form.patchValue({ noAutorizacion: 'x'.repeat(13), correo: 'no', direccion: 'd'.repeat(151) });
      expect(s.component.form.get('noAutorizacion')!.hasError('maxlength')).toBe(true);
      expect(s.component.form.get('correo')!.hasError('email')).toBe(true);
      expect(s.component.form.get('direccion')!.hasError('maxlength')).toBe(true);
    });

    it('disables the form when the window asks to disable', () => {
      const s = open();
      s.component.fillModal('delete', { ...companies[0] });
      expect(s.component.form.disabled).toBe(true);
    });

    it('starts with only the first section unfolded, and a notice leaves an open window as it is', () => {
      const s = open();
      s.component.toggle('correo'); s.component.current.set('correo');
      s.component.fillModal('edit', { ...companies[0] });
      expect(s.component.isOpen('correo')).toBe(false);
      expect(s.component.current()).toBe('datos');
      showModal(s.element.querySelector<HTMLElement>('#modal-default'));
      s.component.toggle('correo');
      s.component.fillModal('edit', { ...companies[0] });
      expect(s.component.isOpen('correo')).toBe(true);
    });
  });

  describe('the logo', () => {
    it('keeps the picture that was chosen, as text of base64', async () => {
      const s = open();
      s.component.fillModal('edit', { ...companies[0] });
      s.component.handleFileInput({ item: () => new File(['abc'], 'l.png', { type: 'image/png' }) } as any);
      await vi.waitFor(() => expect(s.component.empresa.image).toBe('YWJj'));
    });
  });

  describe('saving', () => {
    const ready = (option: 'add' | 'edit' | 'delete') => {
      const s = open();
      s.component.fillModal(option, option === 'add' ? {} : { ...companies[0] });
      s.detect();
      return s;
    };

    it('adds a company, reloads the list and closes the window', () => {
      const s = ready('add');
      s.component.form.patchValue({ razonSocial: 'Nueva', secuenciaticket: '1' });
      const window_ = s.element.querySelector<HTMLElement>('#modal-default')!; showModal(window_);
      s.component.add();
      const req = s.http.expectOne(r => r.url.endsWith('api/Business/2') && r.method === 'POST');
      expect(req.request.body).toMatchObject({ razonSocial: 'Nueva' });
      req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
      // the list is asked again, and closing the window asks for it once more
      expect(s.http.match(r => r.method === 'GET' && r.url.endsWith('Business/2')).length).toBe(2);
      expect(isModalOpen(window_)).toBe(false);
    });

    it('explains why adding failed', () => {
      const s = ready('add');
      s.component.add();
      s.http.expectOne(r => r.method === 'POST').flush({ title: 'Datos no válidos', errors: { razonSocial: ['Falta'] } }, { status: 400, statusText: 'Bad Request' });
      expect(s.notify).toHaveBeenCalledWith('Datos no válidos', 'Falta', 'warning');
    });

    it('edits a company and tells the others', () => {
      const s = ready('edit');
      s.component.form.patchValue({ razonSocial: 'Demo Company SRL' });
      s.component.edit();
      const req = s.http.expectOne(r => r.url.endsWith('Business/Put/2'));
      expect(req.request.body).toMatchObject({ id: 1, razonSocial: 'Demo Company SRL' });
      req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'empresa', 1, 0, 0);
    });

    it('says the request failed when the connection is lost while editing', () => {
      const s = ready('edit');
      s.component.edit();
      s.http.expectOne(r => r.url.endsWith('Business/Put/2')).error(new ProgressEvent('error'));
      expect((s.notify.mock.calls[0] as any[])[1]).toContain('No se pudo completar');
    });

    it('disables a company and tells the others', () => {
      const s = ready('delete');
      s.component.delete();
      const req = s.http.expectOne(r => r.url.endsWith('Business/Put/2'));
      req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
      expect(s.hub.invoke).toHaveBeenCalledWith('refresh', 'empresa', 1, 0, 0);
    });

    it('shows the error when disabling fails', () => {
      const s = ready('delete');
      s.component.delete();
      s.http.expectOne(r => r.url.endsWith('Business/Put/2')).flush({ errors: [{ detail: 'No' }] }, { status: 400, statusText: 'Bad Request' });
      expect(s.notify).toHaveBeenCalledWith('Aviso', 'No', 'warning');
    });
  });

  describe('real-time notices', () => {
    it('reloads the companies and shows the one of the person when it changes', () => {
      const s = open();
      s.hub.emit('refresh', 'empresa', 1, 0, 0);
      s.answer('Business/2', [{ ...companies[0], razonSocial: 'Cambiada' }]);
      expect(s.component.form.get('razonSocial')!.value).toBe('Cambiada');
    });

    it('ends the session when the company was disabled', () => {
      const s = open();
      s.hub.emit('refresh', 'empresa', 1, 0, 0);
      s.answer('Business/2', [{ ...companies[0], habilitado: false }]);
      s.http.expectOne(r => r.url.endsWith('Login/Logout'));
    });

    it('ends the session when the person was disabled', () => {
      const s = open();
      s.hub.emit('refresh', 'session', 1, 2, 0);
      expect(alertSpy).toHaveBeenCalledWith(s.service.messages.userDisabled);
      s.http.expectOne(r => r.url.endsWith('Login/Logout'));
    });

    it('ignores the notices of other companies', () => {
      const s = open();
      s.hub.emit('refresh', 'empresa', 9, 0, 0);
      s.http.expectNone(r => r.url.includes('/Business/'));
    });

    it('shows the error when the reload fails', () => {
      const s = open();
      s.hub.emit('refresh', 'empresa', 1, 0, 0);
      s.answer('Business/2', { errors: [{ detail: 'Caído' }] }, { status: 400 });
      expect(s.notify).toHaveBeenCalled();
    });
  });

  it('closes the real-time connection with the screen', () => {
    const s = open();
    s.fixture.destroy();
    expect(s.hub.stop).toHaveBeenCalled();
  });
});

describe('EmpresaComponent, the window', () => {
  beforeEach(() => installPageBehaviors());
  afterEach(() => { hideOpenModals(); vi.restoreAllMocks(); });

  const edit = (user: any = USERS.root, extra: object = {}) => {
    const s = openScreen(EmpresaComponent, user);
    s.answer('Business/' + user.id, [{ ...companies[0], ...extra }]);
    s.detect();
    s.element.querySelector<HTMLElement>('tbody tr a.btn-link')!.click(); s.detect();
    return s;
  };
  type S = ReturnType<typeof edit>;
  const win = (s: S) => s.element.querySelector<HTMLElement>('#modal-default')!;
  const toggle = (s: S, id: string) => s.element.querySelector<HTMLButtonElement>('#emp-' + id + ' .emp-toggle')!;
  const index = (s: S) => Array.from(s.element.querySelectorAll<HTMLButtonElement>('.hd-index button'));
  const field = (s: S, name: string) => s.element.querySelector<HTMLElement>('[formcontrolname=' + name + ']')!;
  const escape = (s: S) => { win(s).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); s.detect(); };
  const tick = () => new Promise(resolve => setTimeout(resolve));

  it('is titled after what it does, with the company under it', () => {
    const s = edit();
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toContain('Editar empresa');
    expect(s.element.querySelector('.hd-dialog-text')!.textContent).toContain('Demo Company');
    press(s, 'Crear entidad');
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toContain('Nueva empresa');
    expect(s.element.querySelector('.hd-dialog-text')!.textContent).toContain('obligatorios');
  });

  it('asks nothing and offers only "Cerrar" when a company is switched off', () => {
    const s = edit();
    s.element.querySelectorAll<HTMLElement>('tbody tr a.btn-link')[1].click(); s.detect();
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toContain('deshabilitar esta empresa');
    expect(Array.from(s.element.querySelectorAll('.hd-dialog-foot button')).map(b => b.textContent!.trim())).toEqual(['Cerrar']);
    s.component.toggle('ordenes'); s.detect();
    expect(s.component.state(s.component.sections()[2])).toBe('');
  });

  it('counts the characters of the address while it is typed', () => {
    const s = edit();
    const count = () => s.element.querySelector('.emp-count')!.textContent!.trim();
    expect(count()).toBe('5 de 150 caracteres');
    typeIn(s, '[formcontrolname=direccion]', 'a'.repeat(151));
    expect(count()).toBe('151 de 150 caracteres');
    expect(field(s, 'direccion').getAttribute('aria-describedby')).toContain(s.element.querySelector('.emp-count')!.id);
    typeIn(s, '[formcontrolname=direccion]', '');
    expect(count()).toBe('0 de 150 caracteres');
  });

  it('does not read the list again when the window closes without a session', () => {
    const s = edit();
    s.component.service.getUser = () => null;
    s.component.closed();
    s.http.expectNone(r => r.method === 'GET');
  });

  it('folds each section with a button that says so', () => {
    const s = edit();
    expect(toggle(s, 'datos').getAttribute('aria-expanded')).toBe('true');
    const mail = toggle(s, 'correo');
    expect(mail.getAttribute('aria-expanded')).toBe('false');
    expect(s.element.querySelector('#' + mail.getAttribute('aria-controls'))).not.toBeNull();
    press(s, '#emp-correo .emp-toggle');
    expect(mail.getAttribute('aria-expanded')).toBe('true');
    press(s, '#emp-correo .emp-toggle');
    expect(mail.getAttribute('aria-expanded')).toBe('false');
  });

  it('says in words what each section holds and what is wrong in a folded one', () => {
    const s = edit(USERS.root, { image: 'YWJj' });
    expect(toggle(s, 'funciones').textContent).toContain('Asistente: activado');
    (field(s, 'asistenteHabilitado') as HTMLInputElement).click(); s.detect();
    expect(toggle(s, 'funciones').textContent).toContain('Asistente: desactivado');
    expect(toggle(s, 'logo').textContent).toContain('Con logo');
    press(s, 'Quitar');
    expect(toggle(s, 'logo').textContent).toContain('Sin logo');
    const state = (id: string) => toggle(s, id).querySelector('.emp-state')?.textContent ?? '';
    expect(state('ordenes')).toBe('');
    typeIn(s, '[formcontrolname=secuenciaticket]', '');
    expect(state('ordenes')).toBe('Faltan datos obligatorios');
    typeIn(s, '[formcontrolname=correo]', 'no');
    expect(state('correo')).toBe('Hay valores no válidos');
    typeIn(s, '[formcontrolname=razonSocial]', '');
    typeIn(s, '[formcontrolname=telefono]', '1'.repeat(51));
    expect(state('datos')).toBe('');
    press(s, '#emp-datos .emp-toggle');
    expect(state('datos')).toBe('Faltan datos obligatorios y hay valores no válidos');
  });

  it('opens the folded section with the first wrong field and puts the focus on it, sending nothing', () => {
    const s = edit();
    typeIn(s, '[formcontrolname=secuenciaticket]', '');
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    expect(s.component.isOpen('ordenes')).toBe(true);
    expect(s.component.current()).toBe('ordenes');
    expect(document.activeElement).toBe(field(s, 'secuenciaticket'));
    // Already open: it stays open.
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    expect(s.component.isOpen('ordenes')).toBe(true);
    s.http.expectNone(r => r.method === 'POST');
  });

  it('has an index that jumps to a section and marks it', () => {
    const s = edit();
    expect(index(s).map(b => b.textContent!.trim())).toEqual(['Datos de la empresa', 'Correo de salida', 'Órdenes', 'Funciones', 'Logo', 'Estado']);
    expect(index(s)[0].getAttribute('aria-current')).toBe('true');
    index(s)[2].click(); s.detect();
    expect(index(s)[2].getAttribute('aria-current')).toBe('true');
    expect(index(s)[0].hasAttribute('aria-current')).toBe(false);
    expect(document.activeElement).toBe(s.element.querySelector('#emp-ordenes > h3'));
  });

  it('marks in the index the section that the scroll reaches', () => {
    const s = edit();
    const body = s.element.querySelector<HTMLElement>('.hd-dialog-body')!;
    let scrolled = 0;
    const box = (top: number) => ({ top, bottom: top + 100 }) as DOMRect;
    body.getBoundingClientRect = () => ({ top: 0, bottom: 500 }) as DOMRect;
    ['datos', 'correo', 'ordenes', 'funciones', 'logo', 'estado'].forEach((id, i) =>
      s.element.querySelector<HTMLElement>('#emp-' + id)!.getBoundingClientRect = () => box(i * 300 - scrolled));
    Object.defineProperties(body, { clientHeight: { value: 500 }, scrollHeight: { value: 1600 }, scrollTop: { get: () => scrolled, set: v => scrolled = v, configurable: true } });
    const scroll = (to: number) => { scrolled = to; body.dispatchEvent(new Event('scroll')); return s.component.current(); };
    expect(scroll(320)).toBe('correo');
    expect(scroll(1100)).toBe('estado');
    s.component.current.set('logo');
    expect(scroll(1100)).toBe('logo');
    // Out of sight it is not kept, and before the first one the first is marked.
    s.component.current.set('datos');
    expect(scroll(1100)).toBe('estado');
    expect(scroll(-200)).toBe('datos');
  });

  it('has no trace of the assistant for an administrator', () => {
    const s = edit(USERS.admin);
    expect(index(s).map(b => b.textContent!.trim())).not.toContain('Funciones');
    expect(s.element.querySelector('#emp-funciones')).toBeNull();
    expect(win(s).textContent).not.toContain('Asistente');
  });

  it('closes with Escape without asking when nothing was typed', () => {
    const s = edit();
    escape(s);
    expect(isModalOpen(win(s))).toBe(false);
    expect(shownDialog()).toBeNull();
    s.answer('Business/1', companies);
  });

  it('asks before losing what was typed, and stays when told to', async () => {
    const s = edit();
    typeIn(s, '[formcontrolname=razonSocial]', 'Otra');
    press(s, 'Cancelar', '.hd-dialog-foot');
    expect(shownDialog()!.title).toBe('Cambios sin guardar');
    await reply('Quedarme');
    expect(isModalOpen(win(s))).toBe(true);
    press(s, 'Cancelar', '.hd-dialog-foot');
    await reply('Seguir sin guardar');
    await tick();
    expect(isModalOpen(win(s))).toBe(false);
    s.http.expectNone(r => r.method === 'POST');
  });

  it('saves from that question and closes', async () => {
    const s = edit();
    typeIn(s, '[formcontrolname=razonSocial]', 'Otra');
    escape(s);
    await reply('Guardar y seguir');
    s.answer('Business/Put/1', { code: '1', title: 'Listo', message: 'ok', icon: 'success' });
    await tick(); await tick();
    expect(isModalOpen(win(s))).toBe(false);
  });

  it('keeps the window and shows the wrong field when that save cannot be done', async () => {
    const s = edit();
    typeIn(s, '[formcontrolname=secuenciaticket]', '');
    escape(s);
    await reply('Guardar y seguir');
    await tick();
    expect(isModalOpen(win(s))).toBe(true);
    expect(s.component.isOpen('ordenes')).toBe(true);
    s.http.expectNone(r => r.method === 'POST');
  });
});
