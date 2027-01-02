import { afterEach, describe, expect, it, vi } from 'vitest';
import { openScreen, press, shownDialog, USERS } from '../../../../../testing/screen-testing';
import { hideOpenModals } from '../../../../../ui/page-behaviors';
import { CalendarDetailComponent } from './calendar-detail.component';

const ticket = (over: any = {}) => ({ id: 1, estado: 'en Proceso', tipoSolicitud: 'Servicio Taller', aprobadoPor: null, noSecuencia: 5, idEmpresa: 1, idUsuario: 4, descripcion: 'Laptop dañada', ...over });
const event = (over: any = {}, ticketOver: any = {}): any => ({
  title: 'x', start: '2027-01-11T09:30:00', end: '2027-01-12T10:00:00', user: { id: 4, nombre: 'Carlos Ramírez', acceso: 'TECNICO' },
  customer: { id: 3, nombre: 'Clínica Norte' }, devices: [{ id: 1, descripcion: 'Laptop', marca: 'Dell', modelo: 'E14', noSerial: 'SN1' }],
  ticket: ticket(ticketOver), ...over
});
const approved = { estado: 'Completado', aprobadoPor: 9 };
const onSite = { tipoSolicitud: 'Servicio a Domicilio' };
const text = (e: Element | null) => e?.textContent!.replace(/\s+/g, ' ').trim() ?? '';

function open(e: any, user: any = USERS.admin, phone = false) {
  const s = openScreen(CalendarDetailComponent, user);
  document.body.appendChild(s.element);
  Object.assign(s.component, { event: e, today: new Date(2027, 0, 12), phone });
  s.component.open();
  return s;
}
type Detail = ReturnType<typeof open>;
const row = (s: Detail, name: string) => text(Array.from(s.element.querySelectorAll('.hd-cd-data > div')).find(d => text(d.querySelector('dt')) === name) ?? null).slice(name.length).trim();
const buttons = () => shownDialog()!.buttons;
const frame = (s: Detail) => s.element.querySelector('iframe');
const preview = (s: Detail) => { press(s, 'Imprimir', '#exampleModal'); return frame(s)!; };
/** What the browser does when the page of the iframe has arrived, with what the server answered. */
function arrives(s: Detail, responseStatus?: number) {
  const print = vi.fn();
  const page = { print, focus: vi.fn(), performance: { getEntriesByType: () => [{ responseStatus }] } };
  Object.defineProperty(frame(s)!, 'contentWindow', { configurable: true, value: page });
  frame(s)!.dispatchEvent(new Event('load'));
  s.detect();
  return print;
}
const printButton = (s: Detail) => s.element.querySelector<HTMLButtonElement>('#orderPreview .hd-btn-primary')!;

describe('CalendarDetailComponent', () => {
  afterEach(() => {
    hideOpenModals();
    document.querySelectorAll('[id^=root]').forEach(e => e.remove());
    vi.restoreAllMocks();
  });

  describe('what it shows', () => {
    it('says the state, the customer, the technician, the dates, the devices and the description', () => {
      const s = open(event());
      expect(shownDialog()!.title).toBe('Orden No.5');
      expect(text(s.element.querySelector('.hd-cd-state'))).toBe('En proceso · Taller');
      expect(s.element.querySelector('.hd-cd-state .hd-ev-progress .hd-dot')).not.toBeNull();
      expect(row(s, 'Cliente')).toBe('Clínica Norte');
      expect(row(s, 'Técnico')).toBe('Carlos Ramírez');
      expect(row(s, 'Fechas')).toBe('11 ene 2027 → 12 ene 2027');
      expect(row(s, 'Equipos')).toBe('LaptopDell · E14 · Serial SN1');
      expect(row(s, 'Descripción')).toBe('Laptop dañada');
    });

    it('says what an order does not have', () => {
      const s = open(event({ user: null, customer: null, devices: undefined }, { descripcion: null }));
      expect(row(s, 'Cliente')).toBe('');
      expect(row(s, 'Técnico')).toBe('Sin asignar');
      expect(row(s, 'Equipos')).toBe('Sin equipos.');
      expect(row(s, 'Descripción')).toBe('Sin descripción.');
    });

    it('lists every device, also with data missing', () => {
      const s = open(event({ devices: [{ id: 1, descripcion: 'Laptop' }, { id: 2, descripcion: 'Router', marca: 'TP-Link' }] }));
      expect(Array.from(s.element.querySelectorAll('.hd-cd-data dd'), text)).toEqual(expect.arrayContaining(['Laptop', 'RouterTP-Link']));
    });

    it.each([
      ['no dates', null, null, 'Sin fecha de inicio'],
      ['only an end', null, '2027-01-12T10:00:00', 'Sin fecha de inicio → 12 ene 2027'],
      ['no end', '2027-01-10T10:00:00', null, '10 ene 2027 → sin terminar (3 días)'],
      ['no end, from today', '2027-01-12T10:00:00', null, '12 ene 2027 → sin terminar (1 día)'],
      ['no end, not started yet', '2027-01-20T10:00:00', null, '20 ene 2027 → sin terminar']
    ])('writes the dates of an order with %s', (_, start, end, expected) => {
      expect(row(open(event({ start, end })), 'Fechas')).toBe(expected);
    });
  });

  describe('who can open the order', () => {
    const states = { Abierta: { estado: 'Abierto' }, 'En proceso': {}, Completada: { estado: 'Completado' }, Aprobada: approved };

    it.each((['moderator', 'admin', 'root'] as const).flatMap(role => Object.keys(states).map(state => [role, state] as const)))(
      '%s, %s: prints and opens', (role, state) => {
        const s = open(event({}, states[state]), USERS[role]);
        expect(buttons()).toEqual(['Imprimir', 'Abrir orden']);
        expect(s.element.querySelector('.hd-cd-note')).toBeNull();
      });

    it.each(['Abierta', 'En proceso', 'Completada'])('a technician, own order, %s: prints and opens', state => {
      open(event({}, states[state]), USERS.technician);
      expect(buttons()).toEqual(['Imprimir', 'Abrir orden']);
    });

    it('a technician only reads and prints an approved order', () => {
      const s = open(event({}, approved), USERS.technician);
      expect(buttons()).toEqual(['Imprimir']);
      expect(text(s.element.querySelector('.hd-cd-note'))).toBe('Orden aprobada: solo consulta e impresión.');
    });

    it('nobody else: an order of another technician, or an unknown role', () => {
      open(event({}, { idUsuario: 7 }), USERS.technician);
      expect(buttons()).toEqual(['Imprimir']);
      hideOpenModals();
      open(event(), { ...USERS.admin, acceso: 'OTRO' });
      expect(buttons()).toEqual(['Imprimir']);
    });

    it('closes and asks for the window', () => {
      const s = open(event());
      const asked = vi.fn();
      s.component.orderOpened.subscribe(asked);
      press(s, 'Abrir orden');
      expect(shownDialog()).toBeNull();
      expect(asked).toHaveBeenCalledWith(s.component.event);
    });
  });

  describe('the preview of the document', () => {
    it.each([
      ['an order on site', onSite, 'OrderReport', 'Orden de servicio'],
      ['an approved order on site', { ...onSite, ...approved }, 'OrderReport', 'Orden de servicio'],
      ['a workshop order not approved', { estado: 'Completado' }, 'OrderReport1', 'Ingreso de equipos a taller'],
      ['an approved workshop order', approved, 'OrderReportF', 'Servicio de taller (cierre)']
    ])('of %s', (_, over, page, kind) => {
      const s = open(event({}, over));
      expect(preview(s).getAttribute('src')).toBe('http://app/' + page + '?value=5-1&preview=1');
      expect(shownDialog()!.title).toBe(kind);
      expect(shownDialog()!.text).not.toBe('');
    });

    it('is printed from its button, once it has arrived', () => {
      const s = open(event());
      preview(s);
      expect(printButton(s).disabled).toBe(true);
      expect(s.element.querySelector<HTMLElement>('.hd-cd-paper .hd-loading')!.hidden).toBe(false);
      const print = arrives(s, 200);
      expect(s.element.querySelector<HTMLElement>('.hd-cd-paper .hd-loading')!.hidden).toBe(true);
      expect(print).not.toHaveBeenCalled();
      printButton(s).click();
      expect(print).toHaveBeenCalledTimes(1);
    });

    it('works in a browser that does not say what the server answered', () => {
      const s = open(event());
      preview(s);
      arrives(s);
      expect(printButton(s).disabled).toBe(false);
    });

    it('does not take the empty page of the start for the document', () => {
      const s = open(event());
      preview(s).removeAttribute('src');
      arrives(s, 200);
      expect(printButton(s).disabled).toBe(true);
    });

    it('says so when the server refuses it, and prints nothing', () => {
      const s = open(event());
      preview(s);
      arrives(s, 403);
      expect(text(s.element.querySelector('[role=alert]'))).toContain('No se pudo cargar el documento');
      expect(frame(s)!.hidden).toBe(true);
      expect(printButton(s).disabled).toBe(true);
    });

    it('goes back to the detail', () => {
      const s = open(event());
      preview(s);
      press(s, 'Volver', '#orderPreview .hd-dialog-foot');
      expect(shownDialog()!.title).toBe('Orden No.5');
      expect(frame(s)).toBeNull();
    });
  });
});
