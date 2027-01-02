import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { WaitingComponent } from '../components/shared/content/waiting/waiting.component';
import { openScreen, USERS } from './screen-testing';

// What the tests of the orders screen share: an order, a list of orders and a way to open the screen as a person.
export const order = (over: any = {}) => ({
  id: 1, noSecuencia: 5, idEmpresa: 1, tipoSolicitud: 'Servicio Taller', tipoServicio: 'Contrato', estado: 'en Proceso', idUsuario: 4, idCliente: 2,
  cliente: 'Bufete Almonte', descripcion: 'Laptop con pantalla dañada', aprobadoPor: null,
  fechaCreacion: '2026-10-04T00:00:00', fechaInicio: '2026-10-05T00:00:00', horaInicio: '09:30:00', fechaTermino: null, horaTermino: null, ...over
});

export const orders = [
  order(),
  order({ id: 2, noSecuencia: 9, tipoSolicitud: 'Servicio a Domicilio', tipoServicio: 'Renta', estado: 'Abierto', idUsuario: 0, cliente: 'Ferretería', fechaInicio: null, horaInicio: null }),
  order({ id: 3, noSecuencia: 3, estado: 'Completado', idUsuario: 4, aprobadoPor: 9, cliente: 'Clínica', fechaTermino: '2026-10-06T00:00:00', horaTermino: '17:00:00' }),
  order({ id: 4, noSecuencia: 4, estado: 'Completado', idUsuario: 4, aprobadoPor: null, cliente: 'Colegio' })
];

/** The route of a screen opened with the data of its path and nothing else in the address. */
export const routeWith = (data: any) => ({ provide: ActivatedRoute, useValue: { snapshot: { data }, queryParamMap: of(convertToParamMap({})) } });

export function openOrders(data: any, user: any = USERS.admin, answers: Record<string, unknown> = {}) {
  const s = openScreen(WaitingComponent, user, [routeWith(data)]);
  const id = user.id;
  s.detect();
  s.answer(new RegExp('api/Ticket/' + id + '/(\\*|unique)$'), answers['tickets'] ?? orders);
  s.detect();
  return s;
}

export type Orders = ReturnType<typeof openOrders>;
export const traces = [{ id: 11, texto: 'Pantalla pedida', favorito: false, etiquetado: false, visibleAlCliente: false, userName: 'Carlos', hora: '10:40:00', fecha: '2026-10-06T00:00:00', instantUtc: '2026-10-06T14:40:00Z' }];
export const customers = [
  { id: 2, nombre: 'Bufete Almonte', rnc: '130000011', contacto: 'Ana', telefono: '809-555-0101', extension: '1', correo: 'b@x.test', departamento: 'Ventas', direccion: 'Calle 1', habilitado: true, idEmpresa: 1 },
  { id: 3, nombre: 'Colegio Horizonte', rnc: '130000022', contacto: 'Marta', telefono: '809-555-0122', extension: '210', correo: 'c@x.test', departamento: 'Informática', direccion: 'Av. 45', habilitado: true, idEmpresa: 1 }
];
export const part = { id: 7, cantidad: 2, noSerial: 'LCD-1', descripcion: 'Pantalla' };
export const device = { id: 5, idSolicitud: 1, descripcion: 'Laptop', fallaReportada: 'No enciende', marca: 'Lenovo', modelo: 'E14', noSerial: 'SN1' };
export const done = { code: '1', title: 'Listo', message: 'ok', icon: 'success' };
export const inWindow = '#modal-default';
export const posted = (s: Orders, end: string) => s.http.expectOne(r => r.method === 'POST' && r.url.endsWith(end));

/** Presses the option of the type of request, found by its text: they are radios, and Angular keeps their values to itself. */
export function chooseType(s: { element: HTMLElement; detect: () => void }, type: string, within = inWindow) {
  const option = Array.from(s.element.querySelectorAll<HTMLElement>(within + ' .hd-option')).find(o => o.textContent!.trim() === type);
  if (!option) { throw new Error('No type of request ' + type); }
  option.querySelector('input')!.click();
  s.detect();
}

/** Opens the list and presses the pencil of the row of the order, as a person does. */
export function opened(over: any = {}, user: any = USERS.admin, mode = 'all', answers: Record<string, unknown> = {}): Orders {
  const s = openOrders({ mode }, user);
  s.component.tickets = [order(over)];
  s.detect();
  s.element.querySelector<HTMLElement>('#example2 tbody tr a.btn-link')!.click(); s.detect();
  s.settle({ 'Trace/1/1': { data: traces }, ...answers });
  s.detect();
  return s;
}

/** Whether a person can see the element: neither it nor anything around it is hidden. */
export const shown = (element: Element | null) => !!element && !element.closest('[hidden]');
