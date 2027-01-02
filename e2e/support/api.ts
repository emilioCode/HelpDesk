import { APIRequestContext, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readSettings } from './settings.mjs';

const settings = readSettings();

export const COMPANY = 'Taller Ficticio E2E';
export const CUSTOMER_EMAIL = 'cliente@cliente-e2e.example';

export type Role = 'root' | 'admin' | 'technician';

export const accounts = {
  root: { user: 'e2e.root', password: settings.E2E_ROOT_PASSWORD! },
  admin: { user: 'e2e.admin', password: settings.E2E_ADMIN_PASSWORD! },
  technician: { user: 'e2e.tecnico', password: settings.E2E_TECH_PASSWORD! }
};

export interface Order { id: number; number: string; companyId: number; assigneeId: number; created: string; }

// Different in every run, so nothing found on a screen can be left from another test.
export const unique = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;

// A day counted from the creation of the order, as the date fields write it (yyyy-mm-dd).
export function dayOf(order: Order, plus = 0): string {
  const day = new Date(order.created.slice(0, 10) + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + plus);
  return day.toISOString().slice(0, 10);
}

// Prepares through the API what a test needs before it starts. What the test is about is always done on the screen.
export class Api {
  private constructor(private request: APIRequestContext, private token: string, readonly user: { id: number; idEmpresa: number }) { }

  static async signIn(request: APIRequestContext, role: Role): Promise<Api> {
    const { user, password } = accounts[role];
    const response = await request.post('/api/Login', { data: { cuentaUsuario: user, contrasena: password } });
    expect(response.ok(), `sign in of ${user}`).toBe(true);
    const body = await response.text();
    expect(body, `${user} is refused: does the database match .env.e2e?`).not.toBe('');
    const identity = JSON.parse(body);
    return new Api(request, identity.token, identity);
  }

  private async call(method: 'get' | 'post', path: string, data?: unknown): Promise<any> {
    const response = await this.request[method]('/api/' + path, { data, headers: { Authorization: 'Bearer ' + this.token } });
    expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true);
    return response.json();
  }

  // As root: leaves the assistant of the company of the tests on or off, whatever a test did.
  async setAssistant(on: boolean): Promise<void> {
    const companies = await this.call('get', `Business/${this.user.id}`);
    const company = companies.find((c: any) => c.razonSocial === COMPANY);
    await this.call('post', `Business/Put/${this.user.id}`, { ...company, asistenteHabilitado: on });
  }

  // An on-site order: the type a technician can add devices to. Without an assignee it waits for one.
  async createOrder(assignee?: Api): Promise<Order> {
    // The one of the seed, by its address: the list puts the newest first, and a test may add its own.
    const customers = await this.call('get', `Costumer/${this.user.id}/*`);
    const customer = customers.find((c: any) => c.correo === CUSTOMER_EMAIL);
    const { data } = await this.call('post', 'Ticket', {
      idCliente: customer.id, idUsuario: assignee?.user.id ?? 0, idEmpresa: this.user.idEmpresa, estado: 'Abierto',
      tipoSolicitud: 'Servicio a Domicilio', tipoServicio: 'Contrato', descripcion: unique('Falla ficticia')
    });
    return { id: data.id, number: data.noSecuencia, companyId: data.idEmpresa, assigneeId: data.idUsuario, created: data.fechaCreacion };
  }

  /** The order as the server has it now. */
  async read(order: Order): Promise<any> {
    const orders = await this.call('get', `Ticket/${this.user.id}/*`);
    return orders.find((o: any) => o.id === order.id);
  }

  async assign(order: Order, assignee: Api): Promise<void> {
    await this.call('post', 'Ticket/EDIT/USUARIO', { ...await this.read(order), idUsuario: assignee.user.id });
  }

  async setDates(order: Order): Promise<void> {
    await this.call('post', 'Ticket/EDIT/EDITAR', {
      ...await this.read(order), fechaInicio: dayOf(order), horaInicio: '09:00:00', fechaTermino: dayOf(order, 1), horaTermino: '10:00:00'
    });
  }

  async complete(order: Order): Promise<void> {
    await this.setDates(order);
    await this.call('post', 'Ticket/EDIT/ESTADO', { ...await this.read(order), estado: 'Completado' });
  }

  async approve(order: Order): Promise<void> {
    await this.call('post', 'Ticket/EDIT/APROBAR', await this.read(order));
  }

  async addDevice(order: Order, serial: string): Promise<void> {
    await this.call('post', 'Device/PostOne', {
      idSolicitud: order.id, idEmpresa: order.companyId, descripcion: 'Equipo inventado', fallaReportada: 'No enciende',
      marca: 'MarcaFicticia', modelo: 'Modelo-0', noSerial: serial
    });
  }

  async addPart(order: Order, serial: string): Promise<void> {
    await this.call('post', 'Part', { idSolicitud: order.id, idEmpresa: order.companyId, cantidad: 2, noSerial: serial, descripcion: 'Pieza inventada' });
  }

  async addActivity(order: Order, text: string): Promise<void> {
    await this.call('post', 'Trace', { idSolicitud: order.id, idEmpresa: order.companyId, idUsuario: this.user.id, texto: text });
  }
}
