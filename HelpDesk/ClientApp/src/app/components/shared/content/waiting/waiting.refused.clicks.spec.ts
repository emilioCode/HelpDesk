import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { done, inWindow, opened, openOrders, order, Orders, posted, traces } from '../../../../testing/orders-testing';
import { press, typeIn } from '../../../../testing/screen-testing';

// The server does not save a change of the order: the window goes back to what the server has, and says why.
const field = (s: Orders, name: string) => s.element.querySelector<HTMLSelectElement>(inWindow + ' [formcontrolname=' + name + ']')!;
const pill = (s: Orders) => s.element.querySelector(inWindow + ' hd-badge')!.textContent!.trim();
const progress = (s: Orders) => s.element.querySelector(inWindow + ' [role=progressbar]')!.getAttribute('aria-valuenow');
const technicians = [{ id: 4, nombre: 'Carlos', cuentaUsuario: 'tecnico1' }, { id: 6, nombre: 'Marta', cuentaUsuario: 'tecnico2' }];
const open = (over: any = {}) => opened({ estado: 'Abierto', fechaInicio: null, horaInicio: null, ...over }, undefined, 'all', { 'User/2/*': technicians, 'User/2/JUST NAME': technicians });

const datesRequired = 'Favor completar los campos correspondientes a las fechas y horas';
type Refusal = [string, (s: Orders, option: string) => void, string];
const status = (code: number, detail?: string) => (s: Orders, option: string) =>
  posted(s, 'Ticket/EDIT/' + option).flush(detail ? { errors: [{ detail }] } : {}, { status: code, statusText: 'Error' });
const refusals: Refusal[] = [
  ['a 400 with its reason', status(400, datesRequired), datesRequired],
  ['access denied', status(403, 'No tiene permisos para realizar esta operación.'), 'No tiene permisos para realizar esta operación.'],
  ['an error of the server', status(500), 'unexpectedError'],
  ['no network', (s, option) => posted(s, 'Ticket/EDIT/' + option).error(new ProgressEvent('error')), 'noConnection']
];

describe('An order the server refuses to save', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true)); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  async function complete(s: Orders) {
    s.swal.mockResolvedValue({ dismiss: 'cancel' });   // "No, ya está completo" to the question about the parts
    typeIn(s, inWindow + ' [formcontrolname=estado]', 'Completado');
    await new Promise(resolve => setTimeout(resolve));   // the answer to the question arrives
  }
  const said = (s: Orders, text: string) => {
    const message = (s.service.messages as any)[text] ?? text;
    expect(s.swal.mock.calls.some(call => call[1] === message)).toBe(true);
  };

  describe.each(refusals)('with %s', (_name, refuse, message) => {
    it('completing it leaves the state it had: the selector, the pill and the progress', async () => {
      const s = open();
      await complete(s);
      refuse(s, 'ESTADO');
      s.detect();
      expect(field(s, 'estado').value).toBe('Abierto');
      expect(pill(s)).toBe('Abierto');
      expect(progress(s)).toBe('25');
      expect(s.component.tickets[0].estado).toBe('Abierto');
      expect(s.service.isLoading).toBe(false);
      said(s, message);
    });

    it('assigning it leaves the technician it had', () => {
      const s = open();
      typeIn(s, inWindow + ' [formcontrolname=idUsuario]', '6');
      refuse(s, 'USUARIO');
      s.detect();
      expect(field(s, 'idUsuario').value).toBe('4');
      said(s, message);
    });

    it('changing a date leaves the one it had', () => {
      const s = open({ fechaInicio: '2026-10-05T00:00:00' });
      typeIn(s, inWindow + ' [formcontrolname=fechaInicio]', '2026-10-01');
      refuse(s, 'EDITAR');
      s.detect();
      expect(field(s, 'fechaInicio').value).toBe('2026-10-05');
      said(s, message);
    });

    it('changing the type of service leaves the one it had', () => {
      const s = open();
      typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
      refuse(s, 'EDITAR');
      s.detect();
      expect(field(s, 'tipoServicio').value).toBe('Contrato');
      said(s, message);
    });

    it('approving it leaves it waiting for the approval', () => {
      const s = open({ estado: 'Completado' });
      press(s, 'Aprobar', inWindow);
      refuse(s, 'APROBAR');
      s.detect();
      expect(pill(s)).toBe('Completado');
      expect(progress(s)).toBe('75');
      expect(field(s, 'aprobadoPor')).toBeNull();
      said(s, message);
    });
  });

  it('is completed at the second attempt, after filling in the dates and times', async () => {
    const s = open();
    await complete(s);
    status(400, datesRequired)(s, 'ESTADO');
    s.detect();

    const typed: Record<string, string> = {};
    for (const [name, value] of Object.entries({ fechaInicio: '2026-10-05', horaInicio: '08:30', fechaTermino: '2026-10-06', horaTermino: '16:45' })) {
      typeIn(s, inWindow + ' [formcontrolname=' + name + ']', value);
      typed[name] = value;
      const req = posted(s, 'Ticket/EDIT/EDITAR');
      expect(req.request.body.estado).toBe('Abierto');
      req.flush({ ...done, data: order({ estado: 'Abierto', fechaInicio: null, horaInicio: null, ...typed }) });
      s.settle({ 'Trace/1/1': { data: traces } });
      s.detect();
    }

    await complete(s);
    const second = posted(s, 'Ticket/EDIT/ESTADO');
    expect(second.request.body).toMatchObject({ estado: 'Completado', ...typed });
    second.flush({ ...done, data: order({ estado: 'Completado', ...typed }) });
    s.detect();
    expect(field(s, 'estado').value).toBe('Completado');
    expect(pill(s)).toBe('Completado');
  });

  it('goes back too when the person says no to the question', () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    const s = open();
    typeIn(s, inWindow + ' [formcontrolname=idUsuario]', '6');
    const req = posted(s, 'Ticket/EDIT/NOCHANGEPLEASE');
    // The server answers with what it was sent, without saving it.
    req.flush({ ...done, data: { ...order(), ...req.request.body } });
    s.detect();
    expect(field(s, 'idUsuario').value).toBe('4');
  });

  it('goes back to the order as it was created, right after creating it', () => {
    const s = openOrders({ mode: 'all' });
    press(s, 'Crear orden');
    s.settle();
    Object.assign(s.component.ticket, { idCliente: '2', tipoSolicitud: 'Servicio a Domicilio', tipoServicio: 'Contrato', descripcion: 'No enciende' });
    s.detect();
    s.component.add();
    posted(s, 'api/Ticket').flush({ ...done, data: { id: 51, noSecuencia: 14 } });
    s.detect();
    typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
    status(500)(s, 'EDITAR');
    s.detect();
    expect(s.component.ticket).toMatchObject({ id: 51, tipoServicio: 'Contrato', idCliente: '2' });
  });
});
