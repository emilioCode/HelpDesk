import { afterEach, describe, expect, it, vi } from 'vitest';
import { openOrders } from '../../../testing/orders-testing';
import { openScreen, press, Screen, typeIn, USERS } from '../../../testing/screen-testing';
import { chooseType } from '../../../testing/orders-testing';
import { CostumerComponent } from './costumer/costumer.component';
import { EmpresaComponent } from './empresa/empresa.component';
import { UserComponent } from './user/user.component';

// The texts are written here in full on purpose, not read from service.messages: going back to English must fail.
const NOT_COMPLETED = 'No se pudo completar la solicitud. Verifique su conexión e intente de nuevo.';

const customer = { id: 1, nombre: 'Farmacia San Rafael', rnc: '130000011', habilitado: true, idEmpresa: 1 };
const company = { id: 1, razonSocial: 'Demo Company', secuenciaticket: '13', habilitado: true, image: null };
const person = { id: 4, nombre: 'Carlos Ramírez', numDocumento: '001-3', cuentaUsuario: 'tecnico1', correo: 'carlos@demo.test', acceso: 'TECNICO', idEmpresa: 1, habilitado: true, image: null };

const screens: { name: string, open: () => Screen<any>, put: string, save?: string, foot?: string }[] = [
  { name: 'customers', put: 'Costumer/Put/2', open: () => { const s = openScreen(CostumerComponent); s.answer('Costumer/2/*', [customer]); return s; } },
  { name: 'companies', put: 'Business/Put/1', save: 'Guardar cambios', foot: '.hd-dialog-foot', open: () => { const s = openScreen(EmpresaComponent, USERS.root); s.answer('Business/1', [company]); return s; } },
  { name: 'users', put: 'User/Put/2', open: () => { const s = openScreen(UserComponent); s.answer('User/2/*', [person]); return s; } }
];

/** Opens the list and presses the pencil (0) or the switch (1) of its only row. */
function pressRow(open: () => Screen<any>, button: number): Screen<any> {
  const s = open(); s.detect();
  s.element.querySelectorAll<HTMLElement>('tbody tr a.btn-link')[button].click(); s.detect();
  return s;
}

describe('The notices are in Spanish', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe.each(screens)('$name', ({ open, put, save = 'Guardar', foot = '.modal-footer, .hd-dialog-foot' }) => {
    it('"Guardar" without an answer from the server says it was not completed', () => {
      const s = pressRow(open, 0); s.settle(); s.detect();
      press(s, save, foot);
      s.http.expectOne(r => r.url.endsWith(put)).error(new ProgressEvent('error'));
      expect(s.notify).toHaveBeenCalledWith('Aviso', NOT_COMPLETED, 'warning');
    });

    it('"Guardar" with wrong data shows the title and the explanation of the server', () => {
      const s = pressRow(open, 0); s.settle(); s.detect();
      press(s, save, foot);
      s.http.expectOne(r => r.url.endsWith(put))
        .flush({ title: 'Datos no válidos', errors: { Nombre: ["'Nombre' no debería estar vacío."] } }, { status: 400, statusText: 'Bad Request' });
      expect(s.notify).toHaveBeenCalledWith('Datos no válidos', "'Nombre' no debería estar vacío.", 'warning');
    });
  });

  it('the switch of a customer without an answer from the server says it was not completed', () => {
    const s = pressRow(screens[0].open, 1);
    s.http.expectOne(r => r.url.endsWith('Costumer/Put/2')).error(new ProgressEvent('error'));
    expect(s.notify).toHaveBeenCalledWith('Aviso', NOT_COMPLETED, 'warning');
  });

  it('"Crear empresa" without an answer from the server says it was not completed', () => {
    const s = screens[1].open(); s.detect();
    press(s, 'Crear entidad');
    typeIn(s, '[formcontrolname=razonSocial]', 'Nueva SRL');
    typeIn(s, '[formcontrolname=secuenciaticket]', '1');
    press(s, 'Crear empresa', '.hd-dialog-foot');
    s.http.expectOne(r => r.url.endsWith('api/Business/1') && r.method === 'POST').error(new ProgressEvent('error'));
    expect(s.notify).toHaveBeenCalledWith('Aviso', NOT_COMPLETED, 'warning');
  });

  describe('the name of an account', () => {
    function check(free: boolean): string {
      const s = openScreen(UserComponent); s.answer('User/2/*', [person]); s.detect();
      press(s, 'Crear usuario'); s.answer('Business/2', []); s.detect();
      typeIn(s, '[formcontrolname=cuentaUsuario]', 'nuevo1');
      s.answer('Login/1/nuevo1', free); s.detect();
      return s.element.querySelector(free ? 'small.text-success' : 'small.text-warning')!.textContent!.trim();
    }

    it('says under the field that it is free', () => { expect(check(true)).toBe('La cuenta está disponible.'); });
    it('says under the field that it is taken', () => { expect(check(false)).toBe('Ya existe otra cuenta con este nombre.'); });
  });

  describe('the orders', () => {
    function filled(type: string) {
      const s = openOrders({ mode: 'all' });
      press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': [{ ...customer, id: 2 }] }); s.detect();
      typeIn(s, '#modal-default [formcontrolname=idCliente]', '2');
      chooseType(s, type);
      typeIn(s, '#modal-default [formcontrolname=tipoServicio]', 'Renta');
      return s;
    }

    it('"Crear" shows what the server said and the number of the order', () => {
      const s = filled('Servicio a Domicilio');
      typeIn(s, '#modal-default [placeholder="Falla Reportada"]', 'No enciende');
      press(s, 'Crear orden', '#modal-default .hd-dialog-foot');
      // The same answer that SpanishMessagesTests (back end) expects from the API.
      s.http.expectOne(r => r.method === 'POST' && r.url.endsWith('api/Ticket'))
        .flush({ code: '1', title: 'Guardado', message: 'Se creó correctamente.', icon: 'success', data: { id: 50, noSecuencia: 13 } });
      expect(s.toasts()).toEqual(['Guardado: Se creó correctamente.', 'No:13']);
    });

    it('a workshop order without a device asks for one', () => {
      const s = filled('Servicio Taller');
      // "Crear" is disabled until there is a device, so the check behind it is called directly.
      s.component.add();
      expect(s.notify).toHaveBeenCalledWith('Debe tener al menos un dispositivo', '', 'warning');
      s.http.expectNone(r => r.method === 'POST' && r.url.endsWith('api/Ticket'));
    });

    it('an unknown change asks to choose an option', () => {
      const s = openOrders({ mode: 'all' });
      s.component.putTicket('otra');
      expect(s.notify).toHaveBeenCalledWith('Debe elegir una opción', '', 'error');
    });
  });

  it('a refusal without a text says access was denied', () => {
    const s = openScreen(CostumerComponent); s.detect();
    s.answer('Costumer/2/*', null, { status: 403 });
    expect(s.notify).toHaveBeenCalledWith('Acceso denegado', 'No tiene permisos para acceder', 'warning');
  });
});
