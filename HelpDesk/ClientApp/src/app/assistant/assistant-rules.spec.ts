import { describe, expect, it } from 'vitest';
import { understand } from './assistant-rules';

const today = new Date(2026, 11, 27);
const goes = (question: string, now = today) => (understand(question, now) as any).links;

describe('what the assistant understands', () => {
  it('help', () => {
    for (const q of ['ayuda', 'AYUDA', ' Ayuda ', '?']) { expect(understand(q)).toEqual({ kind: 'help' }); }
  });

  it('an order by its number, written in any way', () => {
    for (const q of ['orden 5', 'Orden 5', '#5', '5', 'orden #5', 'orden no. 5', 'no. 5', 'orden 005']) { expect(understand(q), q).toEqual({ kind: 'order', number: '5' }); }
    expect(understand('123456')).toEqual({ kind: 'order', number: '123456' });
  });

  it('a customer by telephone or RNC', () => {
    for (const q of ['809-555-0122', '(809) 555-0122', '8095550122', 'cliente 809 555 0122', 'teléfono 809.555.0122']) { expect(understand(q), q).toEqual({ kind: 'customer', digits: '8095550122' }); }
    expect(understand('RNC 130000022')).toEqual({ kind: 'customer', digits: '130000022' });
  });

  it('a customer by name', () => {
    expect(understand('horizonte')).toEqual({ kind: 'customer', text: 'horizonte' });
    expect(understand('Cliente  Clínica   Dental')).toEqual({ kind: 'customer', text: 'Clínica Dental' });
  });

  it('the inbox', () => {
    for (const q of ['mis pendientes', 'Buzón', 'buzon', 'mi buzón', 'mis órdenes']) { expect(goes(q), q).toEqual(['/inbox']); }
  });

  it('what is not assigned, with the lists of each type', () => {
    expect(goes('sin asignar')).toEqual(['/waiting']);
    expect(goes('Sin asignar TALLER')).toEqual(['/waiting2']);
    expect(goes('sin asignar a domicilio')).toEqual(['/waiting3']);
  });

  it('what waits for approval', () => {
    expect(goes('por aprobar')).toEqual(['/finished']);
    expect(goes('completadas')).toEqual(['/finished']);
  });

  it('the orders in a state, in the list the role has', () => {
    expect(goes('abiertas')).toEqual(['/ticket?q=Abierto', '/inbox?q=Abierto']);
    expect(goes('En Proceso')).toEqual(['/ticket?q=en%20Proceso', '/inbox?q=en%20Proceso']);
    expect(goes('órdenes abiertas')).toEqual(goes('abiertas'));
  });

  it('a user, keeping what was written', () => {
    expect(goes('usuario ana')).toEqual(['/user?q=ana']);
    expect(goes('Usuarios Ana Pérez')).toEqual(['/user?q=Ana%20P%C3%A9rez']);
    expect(goes('usuarios')).toEqual(['/user']);
    expect(goes('usuario a&b=c')).toEqual(['/user?q=a%26b%3Dc']);
  });

  describe('a report', () => {
    it('of the last such month there has been', () => {
      expect(goes('informe de diciembre')).toEqual(['/report?desde=2026-12-01&hasta=2026-12-31']);
      expect(goes('Informe de MAYO')).toEqual(['/report?desde=2026-05-01&hasta=2026-05-31']);
      const march = new Date(2028, 2, 10);
      expect(goes('informe de marzo', march)).toEqual(['/report?desde=2028-03-01&hasta=2028-03-31']);
      expect(goes('informe de abril', march)).toEqual(['/report?desde=2027-04-01&hasta=2027-04-30']);
      expect(goes('informe de febrero', march)).toEqual(['/report?desde=2028-02-01&hasta=2028-02-29']);
    });

    it('of a type, or of a given year', () => {
      expect(goes('informe de diciembre taller')).toEqual(['/report?tipo=taller&desde=2026-12-01&hasta=2026-12-31']);
      expect(goes('informe de diciembre 2025 domicilio')).toEqual(['/report?tipo=domicilio&desde=2025-12-01&hasta=2025-12-31']);
    });

    it('asks for the month when it is missing', () => {
      expect(understand('informe')).toMatchObject({ kind: 'say', text: expect.stringContaining('Dígame el mes') });
    });
  });

  it('nothing else', () => {
    for (const q of ['ab', '¿¡!', '...', '---']) { expect(understand(q), q).toEqual({ kind: 'unknown' }); }
  });
});
