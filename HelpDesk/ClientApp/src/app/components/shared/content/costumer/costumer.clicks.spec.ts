import { afterEach, describe, expect, it, vi } from 'vitest';
import { CostumerComponent } from './costumer.component';
import { openScreen, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { installPageBehaviors, isModalOpen } from '../../../../ui/page-behaviors';

const customers = [
  { id: 1, nombre: 'Farmacia San Rafael', rnc: '130000011', contacto: 'Ana', telefono: '809-555-0101', extension: '1', correo: 'f@x.test', departamento: 'Ventas', direccion: 'Calle 1', habilitado: true, idEmpresa: 1 },
  { id: 2, nombre: 'Colegio Horizonte', rnc: '130000022', contacto: 'Marta', telefono: '809-555-0122', extension: '210', correo: 'c@x.test', departamento: 'Informática', direccion: 'Av. 45', habilitado: false, idEmpresa: 1 }
];

function open(user = USERS.admin) {
  const s = openScreen(CostumerComponent, user);
  s.answer('Costumer/' + user.id + '/*', customers);
  s.detect();
  return s;
}

const rowOf = (s: ReturnType<typeof open>, text: string) => Array.from(s.element.querySelectorAll('tbody tr')).find(r => r.textContent!.includes(text))!;

// The buttons of the screen pressed one by one, as a person would, instead of calling the methods.
describe('CostumerComponent, pressing the buttons', () => {
  installPageBehaviors();
  afterEach(() => vi.restoreAllMocks());

  it('opens at the top: what was scrolled before is undone once the window is on screen', async () => {
    const s = open();
    const window_ = s.element.querySelector<HTMLElement>('#modal-default')!;
    const body = window_.querySelector<HTMLElement>('.hd-dialog-body')!;
    let top = 200;
    Object.defineProperty(body, 'scrollTop', { configurable: true, get: () => top, set: (value: number) => { if (window_.style.display === 'block') top = value; } });
    rowOf(s, 'Farmacia San Rafael').querySelector<HTMLElement>('a.btn-link')!.click(); s.detect(); s.answer('Business/2', []);
    await new Promise(resolve => setTimeout(resolve));
    expect(top).toBe(0);
  });

  // Where things end up needs a real layout: that is checked in a browser. Here the places are given.
  it('brings a field reached with Tab, or pressed, whole above the foot', () => {
    const s = open();
    press(s, 'Crear cliente'); s.answer('Business/2', []); s.detect();
    const body = s.element.querySelector<HTMLElement>('#modal-default .hd-dialog-body')!;
    const control = body.querySelector<HTMLElement>('[formcontrolname=departamento]')!;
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

  it('names the address by the title of its section, without writing it twice', () => {
    const s = open();
    press(s, 'Crear cliente'); s.answer('Business/2', []); s.detect();
    const address = s.element.querySelector<HTMLTextAreaElement>('#modal-default [formcontrolname=direccion]')!;
    const title = document.getElementById(address.getAttribute('aria-labelledby')!)!;
    expect(title.tagName).toBe('H3');
    expect(title.textContent).toBe('Dirección');
    expect(address.id).toBe('customer-address');
    expect(address.closest('section')!.querySelector('label')).toBeNull();
  });

  it('"Crear cliente" opens an empty form and "Crear" sends what was typed', () => {
    const s = open();
    press(s, 'Crear cliente'); s.answer('Business/2', []); s.detect();
    expect(s.component.option).toBe('add');
    typeIn(s, '[formcontrolname=nombre]', 'Cliente nuevo');
    typeIn(s, '[formcontrolname=rnc]', '999');
    press(s, 'Crear cliente', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('api/Costumer') && r.method === 'POST');
    expect(req.request.body).toMatchObject({ nombre: 'Cliente nuevo', rnc: '999', idEmpresa: 1 });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
    expect(s.toasts()).toContain('Listo: ok');
  });

  it('keeps "Crear" disabled until the form is valid', () => {
    const s = open();
    press(s, 'Crear cliente'); s.answer('Business/2', []); s.detect();
    const create = s.element.querySelector<HTMLButtonElement>('.hd-dialog-foot .hd-btn-primary')!;
    expect(create.disabled).toBe(true);
    typeIn(s, '[formcontrolname=nombre]', 'Cliente nuevo');
    typeIn(s, '[formcontrolname=rnc]', '999');
    expect(create.disabled).toBe(false);
  });

  it('the pencil of a row opens the customer and "Guardar" sends the change', () => {
    const s = open();
    rowOf(s, 'Farmacia San Rafael').querySelector<HTMLElement>('a.btn-link')!.click(); s.detect();
    s.answer('Business/2', []); s.detect();
    expect(s.component.option).toBe('edit');
    expect((s.element.querySelector('[formcontrolname=nombre]') as HTMLInputElement).value).toBe('Farmacia San Rafael');
    typeIn(s, '[formcontrolname=nombre]', 'Farmacia Norte');
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('Costumer/Put/2'));
    expect(req.request.body).toMatchObject({ id: 1, nombre: 'Farmacia Norte' });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  it('the switch of a row enables or disables the customer', () => {
    const s = open();
    rowOf(s, 'Colegio Horizonte').querySelectorAll<HTMLElement>('a.btn-link')[1].click(); s.detect();
    const req = s.http.expectOne(r => r.method === 'POST');
    expect(req.request.url).toContain('Costumer');
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  const windowOf = (s: ReturnType<typeof open>) => s.element.querySelector<HTMLElement>('#modal-default')!;
  const create = (s: ReturnType<typeof open>) => {
    press(s, 'Crear cliente'); s.answer('Business/2', []); s.detect();
  };

  it.each(['.hd-dialog-foot .hd-btn-secondary', '.hd-win-back', '.hd-dialog-cross'])('"%s" closes an untouched window and reloads the list', selector => {
    const s = open(); create(s);
    press(s, selector);
    expect(isModalOpen(windowOf(s))).toBe(false);
    s.answer('Costumer/2/*', customers);
  });

  it('"Crear cliente" closes the window as it is pressed, without asking', () => {
    const s = open(); create(s);
    typeIn(s, '[formcontrolname=nombre]', 'Cliente nuevo');
    typeIn(s, '[formcontrolname=rnc]', '999');
    press(s, 'Crear cliente', '.hd-dialog-foot');
    expect(isModalOpen(windowOf(s))).toBe(false);
    expect(shownDialog()).toBeNull();
    s.http.expectOne(r => r.method === 'POST');
  });

  it('asks before losing what was typed, and "Seguir sin guardar" closes and reloads', async () => {
    const s = open(); create(s);
    typeIn(s, '[formcontrolname=nombre]', 'A medias');
    press(s, 'Cancelar', '.hd-dialog-foot');
    expect(shownDialog()!.title).toBe('Cambios sin guardar');
    expect(isModalOpen(windowOf(s))).toBe(true);
    await reply('Seguir sin guardar');
    expect(isModalOpen(windowOf(s))).toBe(false);
    s.answer('Costumer/2/*', customers);
  });

  it('only lets a technician read and close', () => {
    const s = open(USERS.technician);
    rowOf(s, 'Farmacia San Rafael').querySelector<HTMLElement>('a.btn-link')!.click(); s.detect();
    s.answer('Business/4', []); s.detect();
    const foot = Array.from(s.element.querySelectorAll('.hd-dialog-foot button')).map(b => b.textContent!.trim());
    expect(foot).toEqual(['Cerrar']);
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toBe('Cliente');
    expect(s.element.querySelector('.hd-dialog-text')!.textContent).toBe('Farmacia San Rafael');
    press(s, 'Cerrar', '.hd-dialog-foot');
    s.answer('Costumer/4/*', customers);
  });

  it('names the window for what it does and lets root choose the company', () => {
    const s = open(USERS.root);
    s.component.fillModal('add', {}); s.answer('Business/1', [{ id: 1, razonSocial: 'Demo Company' }]); s.detect();
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toBe('Nuevo cliente');
    expect(s.element.querySelector('select[formcontrolname=idEmpresa]')).not.toBeNull();
    s.component.fillModal('delete', { ...customers[0] }); s.answer('Business/1', []); s.detect();
    expect(s.element.querySelector('.hd-dialog-title')!.textContent).toBe('¿Seguro que desea deshabilitar este Cliente?');
    s.component.costumer = undefined;
    expect(s.component.windowText).toBe('');
  });

  it('shows no create button to a technician', () => {
    const s = open(USERS.technician);
    expect(s.element.textContent).not.toContain('Crear cliente');
  });
});
