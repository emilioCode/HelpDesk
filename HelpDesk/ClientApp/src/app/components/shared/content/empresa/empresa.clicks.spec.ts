import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmpresaComponent } from './empresa.component';
import { installPageBehaviors, isModalOpen } from '../../../../ui/page-behaviors';
import { openScreen, press, typeIn, USERS } from '../../../../testing/screen-testing';

const companies = [
  { id: 1, razonSocial: 'Demo Company', sectorComercial: 'Servicios', rnc: '101', telefono: '809', noAutorizacion: '', correo: 's@demo.test', contrasena: null, secuenciaticket: '13', url: '', host: 'mailpit', port: 1025, direccion: 'Av. 1', condicionesTaller: '', condicionesDomicilio: '', habilitado: true, image: 'YWJj' }
];

function open(user: any = USERS.root) {
  const s = openScreen(EmpresaComponent, user);
  s.answer('Business/' + user.id, companies);
  s.detect();
  return s;
}

// The buttons of the screen pressed one by one, as a person would, instead of calling the methods.
describe('EmpresaComponent, pressing the buttons', () => {
  const alertSpy = vi.fn();
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('"Crear entidad" opens an empty form, and "Crear empresa" sends what was typed', () => {
    vi.stubGlobal('alert', alertSpy);
    const s = open();
    press(s, 'Crear entidad'); s.detect();
    expect(s.component.option).toBe('add');
    typeIn(s, '[formcontrolname=razonSocial]', 'Nueva SRL');
    typeIn(s, '[formcontrolname=secuenciaticket]', '1');
    press(s, 'Crear empresa', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('api/Business/1') && r.method === 'POST');
    expect(req.request.body).toMatchObject({ razonSocial: 'Nueva SRL' });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
    expect(s.toasts()).toContain('Listo: ok');
  });

  it('the pencil opens the company and "Guardar cambios" sends the change', () => {
    const s = open();
    s.element.querySelector<HTMLElement>('tbody tr a.btn-link')!.click(); s.detect();
    expect(s.component.option).toBe('edit');
    typeIn(s, '[formcontrolname=razonSocial]', 'Demo Company SRL');
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    const req = s.http.expectOne(r => r.url.endsWith('Business/Put/1'));
    expect(req.request.body).toMatchObject({ id: 1, razonSocial: 'Demo Company SRL' });
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  it('the switch of the row disables the company', () => {
    const s = open();
    s.element.querySelectorAll<HTMLElement>('tbody tr a.btn-link')[1].click(); s.detect();
    const req = s.http.expectOne(r => r.method === 'POST');
    expect(req.request.url).toContain('Business/Put');
    req.flush({ code: '1', title: 'Listo', message: 'ok', icon: 'success' });
  });

  it('"Quitar" takes the logo off and a chosen file puts one', async () => {
    const s = open();
    s.element.querySelector<HTMLElement>('tbody tr a.btn-link')!.click(); s.detect();
    press(s, 'Quitar');
    expect(s.component.empresa.image).toBeNull();
    const input = s.element.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: { item: () => new File(['abc'], 'l.png', { type: 'image/png' }), length: 1 }, configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(s.component.empresa.image).toBe('YWJj'));
  });

  it('"Cancelar" closes the window and reloads the list', () => {
    installPageBehaviors();
    const s = open();
    press(s, 'Crear entidad'); s.detect();
    press(s, 'Cancelar', '.hd-dialog-foot');
    expect(isModalOpen(s.element.querySelector('#modal-default'))).toBe(false);
    s.answer('Business/1', companies);
  });
});

describe('EmpresaComponent, the assistant switch', () => {
  const toggle = (s: { element: HTMLElement }) => s.element.querySelector<HTMLInputElement>('#asistenteHabilitado');
  const edit = (s: ReturnType<typeof open>) => { s.element.querySelector<HTMLElement>('tbody tr a.btn-link')!.click(); s.detect(); };
  const sent = (s: ReturnType<typeof open>) => s.http.expectOne(r => r.method === 'POST').request.body;
  afterEach(() => vi.restoreAllMocks());

  it('is a labelled switch that root turns off and saves', () => {
    const s = open();
    edit(s);
    const field = toggle(s)!;
    expect(field.type).toBe('checkbox');
    expect(field.getAttribute('role')).toBe('switch');
    expect(field.labels![0].textContent!.trim()).toBe('Asistente');
    expect(document.getElementById('asistenteAyuda') ?? s.element.querySelector('#asistenteAyuda')).not.toBeNull();
    // A company that does not say anything has it on.
    expect(field.checked).toBe(true);
    field.click(); s.detect();
    press(s, 'Guardar cambios', '.hd-dialog-foot');
    expect(sent(s)).toMatchObject({ id: 1, asistenteHabilitado: false });
  });

  it('shows what is stored', () => {
    const s = openScreen(EmpresaComponent, USERS.root);
    s.answer('Business/1', [{ ...companies[0], asistenteHabilitado: false }]);
    s.detect();
    edit(s);
    expect(toggle(s)!.checked).toBe(false);
  });

  it('starts on for a new company, whatever was open before', () => {
    const s = open();
    edit(s);
    toggle(s)!.click(); s.detect();
    press(s, 'Crear entidad');
    expect(toggle(s)!.checked).toBe(true);
    typeIn(s, '[formcontrolname=razonSocial]', 'Nueva SRL');
    typeIn(s, '[formcontrolname=secuenciaticket]', '1');
    press(s, 'Crear empresa', '.hd-dialog-foot');
    expect(sent(s)).toMatchObject({ asistenteHabilitado: true });
  });

  it('is not there for an administrator', () => {
    const s = open(USERS.admin);
    edit(s);
    expect(toggle(s)).toBeNull();
    expect(s.element.textContent).not.toContain('Asistente');
  });
});
