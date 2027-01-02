import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseType, customers, done, inWindow, openOrders, opened, order, Orders, part, device, posted, traces } from '../../../../testing/orders-testing';
import { press, typeIn, USERS, shownDialog } from '../../../../testing/screen-testing';
import { showModal } from '../../../../ui/page-behaviors';

// The redesigned window of an order: its head and actions, its sections, its fields and what it says is not saved.
const q = <T extends HTMLElement = HTMLElement>(s: Orders, selector: string) => s.element.querySelector<T>(inWindow + ' ' + selector)!;
const all = (s: Orders, selector: string) => Array.from(s.element.querySelectorAll<HTMLElement>(inWindow + ' ' + selector));
const text = (s: Orders, selector: string) => q(s, selector).textContent!.replace(/\s+/g, ' ').trim();
const later = () => new Promise(resolve => setTimeout(resolve));
const key = (target: HTMLElement, name: string) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
// The label of a field as it is read: its name, and the star and the word of a required one.
const label = (s: Orders, control: string) => {
  const field = q(s, control).closest('.form-group')!;
  return field.querySelector(':scope > label, :scope > legend')!.textContent!.replace(/\s+/g, ' ').trim();
};
const errorOf = (s: Orders, control: string) => q(s, control).closest('.form-group')!.querySelector('.field-error')?.textContent ?? '';
const creating = () => {
  const s = openOrders({ mode: 'all' });
  press(s, 'Crear orden'); s.settle({ 'Costumer/2/*': customers }); s.detect();
  return s;
};

describe('WaitingComponent, the window of an order', () => {
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe('its head', () => {
    it('an order that exists shows its number, state, type, customer and progress', () => {
      const s = opened({}, USERS.admin, 'all', { 'Costumer/2/*': customers, 'Part/1/1': [part] });
      expect(text(s, '.hd-dialog-title')).toBe('Orden No.5');
      expect(text(s, '.ord-sub')).toContain('En proceso');
      expect(text(s, '.ord-sub')).toContain('Servicio Taller · Bufete Almonte');
      expect(text(s, '.ord-progress')).toContain('50 %');
      expect(all(s, '[role=tab]').map(t => t.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['General', 'Actividades 1', 'Partes utilizadas 1']);
      expect(text(s, '.ord-created')).toBe('Creada el 04/10/2026');
    });

    it.each([
      [{ estado: 'Abierto' }, 25],
      [{ estado: 'en Proceso' }, 50],
      [{ estado: 'Completado', aprobadoPor: null }, 75],
      [{ estado: 'Completado', aprobadoPor: 2 }, 100]
    ])('the progress of %o is %i %%', (over, expected) => {
      const s = opened(over);
      expect(text(s, '.ord-progress strong')).toBe(expected + ' %');
    });

    it('a new order has its own title, only the first section, no actions and no progress', () => {
      const s = creating();
      expect(text(s, '.hd-dialog-title')).toBe('Nueva orden');
      expect(q(s, '.ord-sub')).toBeNull();
      expect(q(s, '.ord-actions')).toBeNull();
      expect(q(s, '.ord-progress')).toBeNull();
      expect(all(s, '[role=tab]').map(t => t.textContent!.trim())).toEqual(['General']);
      expect(text(s, '.hd-dialog-foot .hd-btn-primary')).toBe('Crear orden');
    });

    it.each([
      [{ tipoSolicitud: 'Servicio a Domicilio' }, '/OrderReport?value=5-1'],
      [{ tipoSolicitud: 'Servicio Taller', aprobadoPor: null }, '/OrderReport1?value=5-1'],
      [{ tipoSolicitud: 'Servicio Taller', estado: 'Completado', aprobadoPor: 2 }, '/OrderReportF?value=5-1']
    ])('"Imprimir" of %o goes to %s', (over, href) => {
      const s = opened(over);
      expect(all(s, '.ord-menu a').map(a => a.getAttribute('href'))).toEqual([href]);
    });
  });

  describe('the menu of actions of the phone', () => {
    const more = (s: Orders) => q<HTMLButtonElement>(s, '.ord-more');
    const menu = (s: Orders) => q(s, '.ord-menu');
    const isOpen = (s: Orders) => menu(s).classList.contains('open');

    it('opens with the focus on its first action and closes with the same button', async () => {
      const s = opened();
      more(s).click(); s.detect();
      expect(more(s).getAttribute('aria-expanded')).toBe('true');
      expect(isOpen(s)).toBe(true);
      await later();
      expect(document.activeElement).toBe(menu(s).firstElementChild);
      more(s).click(); s.detect();
      expect(isOpen(s)).toBe(false);
    });

    it('Escape closes the menu and not the window', async () => {
      const s = opened();
      showModal(s.element.querySelector(inWindow));
      more(s).click(); s.detect();
      const escape = key(menu(s).firstElementChild as HTMLElement, 'Escape'); s.detect();
      expect(escape.defaultPrevented).toBe(true);
      expect(isOpen(s)).toBe(false);
      expect(q(s, '.hd-dialog-title')).not.toBeNull();
      expect(s.element.querySelector(inWindow)!.classList.contains('in')).toBe(true);
      await later();
      expect(document.activeElement).toBe(more(s));
    });

    it('choosing an action closes it; so do a press elsewhere and leaving it with the keyboard', () => {
      const s = opened();
      more(s).click(); s.detect();
      press(s, /Enviar al cliente/);
      posted(s, 'Tracking/Email/1').flush(done);
      expect(isOpen(s)).toBe(false);

      more(s).click(); s.detect();
      q(s, '.hd-dialog-title').click(); s.detect();
      expect(isOpen(s)).toBe(false);

      more(s).click(); s.detect();
      (menu(s).firstElementChild as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: q(s, '#li_activity') }));
      s.detect();
      expect(isOpen(s)).toBe(false);
    });

    it('stays open while the focus goes from one of its actions to another', () => {
      const s = opened();
      more(s).click(); s.detect();
      const [first, second] = Array.from(menu(s).children) as HTMLElement[];
      first.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: second })); s.detect();
      key(first, 'Enter'); s.detect();
      expect(isOpen(s)).toBe(true);
    });
  });

  describe('the sections', () => {
    const selected = (s: Orders) => all(s, '[role=tab]').filter(t => t.getAttribute('aria-selected') === 'true').map(t => t.id);
    const visible = (s: Orders) => all(s, '[role=tabpanel]').filter(p => !p.hidden).map(p => p.id);

    it('a press shows one, and only its tab can be reached with Tab', () => {
      const s = opened();
      q(s, '#li_settings').click(); s.detect();
      expect(selected(s)).toEqual(['li_settings']);
      expect(visible(s)).toEqual(['settings']);
      expect(all(s, '[role=tab]').map(t => t.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    });

    it('the arrows, Home and End move between them, with the focus', async () => {
      const s = opened();
      for (const [name, id] of [['ArrowRight', 'li_timeline'], ['ArrowDown', 'li_settings'], ['ArrowRight', 'li_activity'], ['ArrowLeft', 'li_settings'],
        ['ArrowUp', 'li_timeline'], ['Home', 'li_activity'], ['End', 'li_settings']]) {
        expect(key(q(s, '[role=tab][aria-selected=true]'), name).defaultPrevented, name).toBe(true);
        s.detect();
        await later();
        expect(selected(s), name).toEqual([id]);
        expect(document.activeElement!.id, name).toBe(id);
      }
      expect(key(q(s, '#li_settings'), 'a').defaultPrevented).toBe(false);
    });

    it('a new order does not leave the first one', () => {
      const s = creating();
      key(q(s, '#li_activity'), 'ArrowRight'); s.detect();
      expect(s.component.section).toBe('activity');
    });

    // What scrolls is shared by the sections. Where a focused control ends up needs a real layout: that is checked in a browser.
    it.each([
      ['a press', (s: Orders) => q(s, '#li_timeline').click()],
      ['ArrowRight', (s: Orders) => key(q(s, '#li_activity'), 'ArrowRight')],
      ['End', (s: Orders) => key(q(s, '#li_activity'), 'End')]
    ])('another one chosen with %s starts at its top', (_, choose) => {
      const s = opened();
      const body = q(s, '.hd-dialog-body');
      Object.defineProperty(body, 'scrollTop', { value: 200, writable: true, configurable: true });
      choose(s); s.detect();
      expect(s.component.section).not.toBe('activity');
      expect(body.scrollTop).toBe(0);
    });

    it('Home starts the first one at its top, and pressing the one on show leaves it where it is', () => {
      const s = opened();
      const body = q(s, '.hd-dialog-body');
      q(s, '#li_settings').click(); s.detect();
      Object.defineProperty(body, 'scrollTop', { value: 200, writable: true, configurable: true });
      q(s, '#li_settings').click(); s.detect();
      expect(body.scrollTop).toBe(200);
      key(q(s, '#li_settings'), 'Home'); s.detect();
      expect(body.scrollTop).toBe(0);
    });

    it('a control reached with Tab is brought whole into sight; a press or another key moves nothing', () => {
      const s = opened();
      const field = q(s, 'textarea[formcontrolname=descripcion]');
      const bring = vi.fn();
      field.scrollIntoView = bring;
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
      field.click();
      expect(bring).not.toHaveBeenCalled();
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }));
      expect(bring).toHaveBeenCalledWith({ block: 'nearest' });
    });

    it('opening an order starts on the first one again', () => {
      const s = opened();
      q(s, '#li_timeline').click(); s.detect();
      s.component.fillModal('edit', order()); s.settle({ 'Trace/1/1': { data: traces } }); s.detect();
      expect(selected(s)).toEqual(['li_activity']);
    });
  });

  describe('the required fields', () => {
    it('carry the star and the word "obligatorio"; the others do not', () => {
      const s = creating();
      for (const control of ['[formcontrolname=idCliente]', '[formcontrolname=tipoSolicitud]', '[formcontrolname=tipoServicio]']) {
        expect(label(s, control), control).toMatch(/\* obligatorio$/);
      }
      expect(label(s, 'textarea[formcontrolname=descripcion]')).toBe('Falla reportada por el cliente');
      expect(label(s, '.ord-column [formcontrolname=idUsuario]')).toBe('Técnico asignado');
    });

    it('the description is a text area, named by the type of request', () => {
      const s = creating();
      const area = () => q<HTMLTextAreaElement>(s, 'textarea[formcontrolname=descripcion]');
      expect(area().placeholder).toBe('Falla Reportada');
      chooseType(s, 'Servicio Taller');
      expect(area().placeholder).toBe('Observaciones');
      expect(label(s, 'textarea[formcontrolname=descripcion]')).toBe('Observaciones');
    });

    it('creating with fields missing says it under each one', () => {
      const s = creating();
      s.component.add(); s.detect();
      expect(errorOf(s, '[formcontrolname=idCliente]')).toBe('Este campo es obligatorio');
      expect(errorOf(s, '[formcontrolname=tipoServicio]')).toBe('Este campo es obligatorio');
      expect(q(s, '[formcontrolname=idCliente]').getAttribute('aria-invalid')).toBe('true');
      s.http.expectNone(r => r.method === 'POST');
    });
  });

  describe('the row to add a device', () => {
    const row = '.ord-new ';
    const startAdding = (mode = 'all') => {
      const s = opened({ tipoSolicitud: 'Servicio a Domicilio' }, USERS.admin, mode);
      q(s, '.hd-devices th button.ord-add').click(); s.detect();
      return s;
    };

    it('starts with the focus on its first field, and each field has its name and the star', async () => {
      const s = startAdding();
      await later();
      expect(document.activeElement).toBe(q(s, row + '[formcontrolname=descripcion]'));
      expect(['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial'].map(n => label(s, row + `[formcontrolname=${n}]`))).toEqual([
        'Descripción * obligatorio', 'Falla reportada * obligatorio', 'Marca * obligatorio', 'Modelo * obligatorio', 'Serial No. * obligatorio'
      ]);
    });

    it('counts the characters of the reported fault and says when there are too many', () => {
      const s = startAdding();
      const count = () => text(s, row + '.hd-help');
      expect(count()).toBe('0 de 80 caracteres');
      typeIn(s, inWindow + ' ' + row + '[formcontrolname=fallaReportada]', 'No imprime');
      expect(count()).toBe('10 de 80 caracteres');
      typeIn(s, inWindow + ' ' + row + '[formcontrolname=fallaReportada]', 'x'.repeat(81));
      expect(count()).toBe('81 de 80 caracteres');
      expect(errorOf(s, row + '[formcontrolname=fallaReportada]')).toBe('Máximo 80 caracteres (lleva 81)');
    });

    it('adding it empty says which fields are missing and sends nothing', () => {
      const s = startAdding();
      press(s, 'Agregar', inWindow + ' .ord-new');
      for (const name of ['fallaReportada', 'marca', 'modelo', 'noSerial']) {
        expect(errorOf(s, row + `[formcontrolname=${name}]`), name).toBe('Este campo es obligatorio');
      }
      expect(s.component.addDevice).toBe(true);
      s.http.expectNone(r => r.method === 'POST');
    });

    it('a text too long is said under its field and sends nothing', () => {
      const s = startAdding();
      const values = { descripcion: 'Laptop', fallaReportada: 'No enciende', marca: 'M'.repeat(51), modelo: 'E14', noSerial: 'SN1' };
      Object.entries(values).forEach(([name, value]) => typeIn(s, inWindow + ' ' + row + `[formcontrolname=${name}]`, value));
      press(s, 'Agregar', inWindow + ' .ord-new');
      expect(errorOf(s, row + '[formcontrolname=marca]')).toBe('Máximo 50 caracteres (lleva 51)');
      s.http.expectNone(r => r.method === 'POST');
    });

    it('"Cancelar" closes it and the focus goes back to where devices are added', async () => {
      const s = startAdding();
      press(s, 'Cancelar', inWindow + ' .ord-new');
      expect(s.component.addDevice).toBe(false);
      await later();
      expect(document.activeElement).toBe(q(s, '.hd-devices th button.ord-add'));
    });

    it('with no button left to add, the focus goes to the section', async () => {
      const s = startAdding();
      s.component.ticket.estado = 'Completado';
      press(s, 'Cancelar', inWindow + ' .ord-new');
      await later();
      expect(document.activeElement).toBe(q(s, '#li_activity'));
    });
  });

  describe('the row to add a part', () => {
    const startAdding = () => {
      const s = opened();
      q(s, '#li_settings').click(); s.detect();
      q(s, '.parts-add').click(); s.detect();
      return s;
    };

    it('starts with the focus on the quantity, and its fields are required', async () => {
      const s = startAdding();
      await later();
      expect(document.activeElement).toBe(q(s, '.parts-new [formcontrolname=cantidad]'));
      expect(['cantidad', 'noSerial', 'descripcion'].map(n => label(s, `.parts-new [formcontrolname=${n}]`))).toEqual([
        'Cantidad * obligatorio', 'Serial No. * obligatorio', 'Descripción * obligatorio'
      ]);
    });

    it('adding it empty says which fields are missing and sends nothing', () => {
      const s = startAdding();
      press(s, 'Agregar', inWindow + ' .parts-new');
      for (const name of ['cantidad', 'noSerial', 'descripcion']) {
        expect(errorOf(s, `.parts-new [formcontrolname=${name}]`), name).toBe('Este campo es obligatorio');
      }
      s.http.expectNone(r => r.method === 'POST');
    });

    it('"Cancelar" closes it and the focus goes back to "Agregar parte"', async () => {
      const s = startAdding();
      press(s, 'Cancelar', inWindow + ' .parts-new');
      expect(s.component.addPart).toBe(false);
      await later();
      expect(document.activeElement).toBe(q(s, '.parts-add'));
    });

    it('a part and a device are named in their buttons', () => {
      const s = opened({}, USERS.admin, 'all', { 'Part/1/1': [part], 'Device/1': [device] });
      expect(q(s, '.parts-card button[title=editar]').getAttribute('aria-label')).toBe('Editar parte Pantalla');
      expect(q(s, '.ord-card button[title=eliminar]').getAttribute('aria-label')).toBe('Eliminar equipo Laptop');
    });
  });

  describe('what is not saved', () => {
    const note = (s: Orders) => text(s, '.ord-unsaved');

    it('is counted at the foot of the window', () => {
      const s = opened();
      expect(note(s)).toBe('');
      q(s, '#li_timeline').click(); s.detect();
      typeIn(s, inWindow + ' input[placeholder^="Escribe una actividad"]', 'a medias');
      expect(note(s)).toBe('Cambios sin guardar: 1');
    });

    it('of a new order counts what was chosen', () => {
      const s = creating();
      expect(note(s)).toBe('');
      typeIn(s, inWindow + ' [formcontrolname=idCliente]', '2');
      typeIn(s, inWindow + ' [formcontrolname=tipoServicio]', 'Renta');
      expect(note(s)).toBe('Cambios sin guardar: 2');
    });

    it('the cross asks before closing, and "Cerrar" does not', async () => {
      const s = opened();
      const window_ = s.element.querySelector<HTMLElement>(inWindow)!;
      showModal(window_);
      typeIn(s, inWindow + ' input[placeholder^="Escribe una actividad"]', 'a medias');
      q(s, '.hd-dialog-cross').click(); s.detect();
      await later();
      expect(shownDialog()).not.toBeNull();
      expect(window_.classList.contains('in')).toBe(true);
      press({ element: document.body, detect: s.detect }, 'Cerrar', inWindow + ' .hd-dialog-foot');
      expect(window_.classList.contains('in')).toBe(false);
    });

    it('the cross closes at once a window with nothing to lose', () => {
      const s = opened();
      showModal(s.element.querySelector(inWindow));
      q(s, '.hd-dialog-cross').click(); s.detect();
      expect(s.element.querySelector(inWindow)!.classList.contains('in')).toBe(false);
    });
  });

  describe('who can edit or remove a saved device', () => {
    it.each([
      ['pending', 'edit', USERS.admin, true],
      ['inbox', 'edit', USERS.admin, true],
      ['inbox', 'edit', USERS.technician, false],
      ['all', 'edit', USERS.admin, true],
      ['all', 'add', USERS.admin, false],
      ['finished', 'edit', USERS.admin, false]
    ])('in %s (%s) by %o: %s', (mode, option, user, expected) => {
      const s = openOrders({ mode }, user);
      s.component.option = option;
      expect(s.component.deviceActions).toBe(expected);
    });
  });
});
