import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from './services/api.service';
import { openOrders, opened } from './testing/orders-testing';
import { openScreen, press, Screen, shownDialog, typeIn, USERS } from './testing/screen-testing';
import { CostumerComponent } from './components/shared/content/costumer/costumer.component';
import { EmpresaComponent } from './components/shared/content/empresa/empresa.component';
import { ProfileComponent } from './components/shared/content/profile/profile.component';
import { ReportComponent } from './components/shared/content/report/report.component';
import { UserComponent } from './components/shared/content/user/user.component';
import { HeaderComponent } from './components/shared/header/header.component';
import { LoginComponent } from './components/shared/login/login.component';
import { HomeComponent } from './home/home.component';
import { routes } from './app.routes';

// These read what the person reads: the dialogs and the notices that are really shown.
const service = new ApiService(null as any, null as any, 'http://app/', null as any);
const texts = (s: Screen<any>, selector: string) => Array.from(s.element.querySelectorAll(selector)).map(e => e.textContent!.trim());

describe('The texts people read are in Spanish and well written', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('signing out asks with "¿", and with buttons in Spanish', () => {
    const s = openScreen(HeaderComponent); s.detect();
    press(s, '.hd-avatar'); press(s, 'Cerrar sesión');
    expect(shownDialog()).toEqual({ title: '¿Cerrar Sesión?', text: 'No se guardarán cambios que no han sido guardados previamente.', buttons: ['Cancelar', 'Cerrar sesión'] });
  });

  it('a wrong password is explained', () => {
    const s = openScreen(LoginComponent, null); s.detect();
    typeIn(s, '[formcontrolname=user]', 'admin'); typeIn(s, '[formcontrolname=pwd]', 'x');
    press(s, 'button[type=submit]');
    s.answer('api/Login', null);
    expect(s.toasts()).toEqual(['Acceso Denegado: Verifique el usuario o la contraseña, o sino comuníquese con soporte.']);
  });

  it('a person disabled while on the start page is told with "comuníquese"', () => {
    const alertSpy = vi.fn(); vi.stubGlobal('alert', alertSpy);
    const s = openScreen(HomeComponent); s.detect();
    s.hub.emit('refresh', 'session', 1, 2, 0);
    expect(alertSpy).toHaveBeenCalledWith('Su usuario ha sido deshabilitado, comuníquese con el administrador');
  });

  it('the role of a technician has its accent in the header', () => {
    const s = openScreen(HeaderComponent, USERS.technician); s.detect();
    expect(s.element.querySelector('.hd-user-role')!.textContent).toBe('Técnico · Demo Company');
  });

  it.each<[string, () => Screen<any>]>([
    ['orders', () => openOrders({ mode: 'all' })], ['customers', () => openScreen(CostumerComponent)],
    ['users', () => openScreen(UserComponent)], ['reports', () => openScreen(ReportComponent)]
  ])('the search box of the %s says "Buscar"', (_name, open) => {
    const s = open(); s.detect();
    expect(s.element.querySelector<HTMLInputElement>('input[name=table_search]')!.placeholder).toBe('Buscar');
  });

  it('the data of a customer have their accents, in the list and in both windows', () => {
    const list = openScreen(CostumerComponent); list.detect();
    expect(texts(list, 'thead th')).toEqual(expect.arrayContaining(['Teléfono', 'Extensión']));
    expect(texts(list, '#modal-default label')).toEqual(expect.arrayContaining(['Teléfono', 'Extensión', 'Correo Electrónico']));
    expect(list.element.querySelector<HTMLInputElement>('[formcontrolname=telefono]')!.placeholder).toBe('Teléfono');
    expect(list.element.querySelector<HTMLInputElement>('[formcontrolname=extension]')!.placeholder).toBe('Extensión');

    const orders = openOrders({ mode: 'all' });
    expect(texts(orders, '#modalclient th')).toEqual(expect.arrayContaining(['Teléfono', 'Extensión']));
    expect(texts(orders, '#modalclient2 label')).toEqual(expect.arrayContaining(['Teléfono', 'Extensión', 'Correo Electrónico']));
  });

  it('the list of companies says "Teléfono"', () => {
    const s = openScreen(EmpresaComponent, USERS.root); s.detect();
    expect(texts(s, 'thead th')).toContain('Teléfono');
  });

  it('the search of the customers in a new order says "Buscar"', () => {
    const s = openOrders({ mode: 'all' });
    expect(s.element.querySelector<HTMLInputElement>('#modalclient input[name=table_search]')!.placeholder).toBe('Buscar');
  });

  it('the profile says "Nombre" and "Correo electrónico"', () => {
    const s = openScreen(ProfileComponent); s.detect();
    expect(s.element.querySelector<HTMLInputElement>('#inputName')!.placeholder).toBe('Nombre');
    expect(s.element.querySelector<HTMLInputElement>('#inputEmail')!.placeholder).toBe('Correo electrónico');
    expect(texts(s, 'label')).toContain('Correo electrónico');
  });

  it('"Órdenes" has its accent on the start page and in the titles of the lists', () => {
    const s = openScreen(HomeComponent); s.detect();
    const cards = texts(s, '.home-figure-label, .home-actions a, .home a.home-link');
    expect(cards.filter(t => /rdenes|rden\b/.test(t)).length).toBe(3);
    const titles = routes.map(r => r.data?.['title'] as string).filter(t => /rdenes/.test(t ?? ''));
    expect(titles.length).toBe(5);
    [...cards, ...titles].forEach(text => expect(text).not.toMatch(/^Ordenes/));
  });

  it('completing an order asks "¿Utilizó partes o repuestos?", with "Sí"', () => {
    const s = opened({ estado: 'en Proceso' });
    typeIn(s, '#modal-default [formcontrolname=estado]', 'Completado');
    expect(shownDialog()).toMatchObject({ title: '¿Utilizó partes o repuestos?', buttons: ['Cancelar', 'No, ya está completo', 'Sí'] });
  });

  it('the questions of the orders open with "¿"', () => {
    const { confirmReopenTicket, confirmCompleteTicket, confirmAssignTicket } = service.messages;
    [confirmReopenTicket, confirmCompleteTicket, confirmAssignTicket].forEach(text => expect(text).toMatch(/^¿Seguro que desea .+\?$/));
  });

  it.each<[string, () => Screen<any>]>([
    ['orders', () => openOrders({ mode: 'all' })], ['customers', () => openScreen(CostumerComponent)],
    ['users', () => openScreen(UserComponent)], ['companies', () => openScreen(EmpresaComponent, USERS.root)]
  ])('the windows of the %s ask with "¿", and their crosses are called "Cerrar"', (_name, open) => {
    const s = open(); s.detect();
    texts(s, '.modal-title, .hd-dialog-title').filter(t => /(Seguro que|Desea eliminar)/.test(t)).forEach(t => expect(t).toMatch(/^¿/));
    const crosses = Array.from(s.element.querySelectorAll('.modal-header button.close, button.hd-dialog-cross'));
    expect(crosses.length).toBeGreaterThan(0);
    crosses.forEach(cross => expect(cross.getAttribute('aria-label')).toBe('Cerrar'));
  });
});
