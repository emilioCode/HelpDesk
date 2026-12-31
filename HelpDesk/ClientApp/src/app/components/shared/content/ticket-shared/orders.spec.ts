import { describe, expect, it } from 'vitest';
import { orderStage } from './orders';
import { ApiService } from '../../../../services/api.service';

const service = { ticketStatuses: { open: 'Abierto', inProgress: 'en Proceso', completed: 'Completado' } } as ApiService;

describe('orderStage', () => {
  it.each<[string, any, string | null]>([
    ['completed, not approved', { estado: 'Completado', idUsuario: 4, aprobadoPor: null }, 'toApprove'],
    ['completed with no technician, not approved', { estado: 'Completado', idUsuario: 0 }, 'toApprove'],
    ['completed and approved', { estado: 'Completado', idUsuario: 4, aprobadoPor: 2 }, null],
    ['open with no technician', { estado: 'Abierto', idUsuario: 0, aprobadoPor: null }, 'unassigned'],
    ['in progress with no technician', { estado: 'en Proceso', idUsuario: null }, 'unassigned'],
    ['open with a technician', { estado: 'Abierto', idUsuario: 4 }, 'open'],
    ['in progress with a technician', { estado: 'en Proceso', idUsuario: 4 }, 'inProgress']
  ])('%s', (_name, order, stage) => {
    expect(orderStage(order, service)).toBe(stage);
  });
});
