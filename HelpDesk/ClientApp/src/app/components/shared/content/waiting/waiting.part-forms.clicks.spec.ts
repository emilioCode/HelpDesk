import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { done, inWindow, openOrders, order, Orders, posted, traces } from '../../../../testing/orders-testing';
import { escape, press, reply, shownDialog, typeIn, USERS } from '../../../../testing/screen-testing';
import { hideOpenModals, installPageBehaviors, isModalOpen, showModal } from '../../../../ui/page-behaviors';

// The parts of an order are added and edited in their own section, one form at a time.
const screenPart = { id: 7, cantidad: 2, noSerial: 'LCD-1', descripcion: 'Pantalla' };
const cable = { id: 8, cantidad: 1, noSerial: 'CB-2', descripcion: 'Cable' };
const ADD = inWindow + ' .parts-new';
const EDIT = inWindow + ' .parts-editing';
const names = ['cantidad', 'noSerial', 'descripcion'];
const q = <T extends HTMLElement = HTMLElement>(s: Orders, selector: string) => s.element.querySelector<T>(selector)!;
const later = () => new Promise(resolve => setTimeout(resolve));
const field = (s: Orders, form: string, name: string) => q<HTMLInputElement>(s, form + ` [formcontrolname=${name}]`);
const note = (s: Orders) => q(s, inWindow + ' .ord-unsaved').textContent!.trim();
const editButton = (s: Orders, part = screenPart) => q<HTMLButtonElement>(s, inWindow + ` [aria-label="Editar parte ${part.descripcion}"]`);
const startEdit = (s: Orders, part = screenPart) => { editButton(s, part).focus(); editButton(s, part).click(); s.detect(); };
const startAdd = (s: Orders) => { q(s, inWindow + ' .parts-add').click(); s.detect(); };
const save = (s: Orders) => q<HTMLButtonElement>(s, EDIT + ' .parts-main');
const cards = (s: Orders) => Array.from(s.element.querySelectorAll<HTMLElement>(inWindow + ' .parts-card')).map(c => c.textContent!.replace(/\s+/g, ' ').trim());
const message = (s: Orders, name: string) => field(s, EDIT, name).closest('.form-group')!.querySelector('.field-error')?.textContent ?? '';

function opened(over: any = {}, user: any = USERS.admin, mode = 'all', parts: any[] = [screenPart, cable]) {
  const s = openOrders({ mode }, user);
  s.component.tickets = [order(over)];
  s.detect();
  press(s, '#example2 tbody tr a.btn-link');
  s.settle({ 'Trace/1/1': { data: traces }, 'Part/1/1': parts });
  s.detect();
  press(s, inWindow + ' #li_settings');
  return s;
}

describe('WaitingComponent, the forms of the parts', () => {
  beforeAll(() => installPageBehaviors());
  beforeEach(() => { vi.stubGlobal('alert', vi.fn()); });
  afterEach(() => { hideOpenModals(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  describe('editing in the card', () => {
    it('turns the card of that part into the form, filled in, with the quantity focused', async () => {
      const s = opened();
      startEdit(s); await later();
      expect(s.element.querySelector('#modalclient3')).toBeNull();
      expect(shownDialog()).toBeNull();
      expect(names.map(name => field(s, EDIT, name).value)).toEqual(['2', 'LCD-1', 'Pantalla']);
      expect(field(s, EDIT, 'cantidad').type).toBe('number');
      expect(field(s, EDIT, 'cantidad').min).toBe('1');
      expect(document.activeElement).toBe(field(s, EDIT, 'cantidad'));
      expect(names.map(name => field(s, EDIT, name).closest('.form-group')!.querySelector('label')!.textContent!.replace(/\s+/g, ' ').trim()))
        .toEqual(['Cantidad * obligatorio', 'Serial No. * obligatorio', 'Descripción * obligatorio']);
      expect(Array.from(s.element.querySelectorAll(EDIT + ' button')).map(b => b.textContent!.trim())).toEqual(['Cancelar', 'Guardar parte']);
      expect(cards(s)).toEqual([expect.stringContaining('Cable')]);
    });

    it('does not change the stored part while typing, and "Cancelar" gives the focus back to "Editar"', async () => {
      const s = opened();
      startEdit(s); await later();
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Pantalla nueva');
      expect(s.component.parts[0].descripcion).toBe('Pantalla');
      expect(note(s)).toBe('Cambios sin guardar: 1');
      press(s, 'Cancelar', EDIT);
      await later();
      expect(shownDialog()).toBeNull();
      expect(note(s)).toBe('');
      expect(document.activeElement).toBe(editButton(s));
      expect(cards(s)[0]).toContain('Pantalla');
      s.http.expectNone(r => r.method === 'POST');
    });

    it('sends what was typed and closes the form when the server takes it', async () => {
      const s = opened();
      startEdit(s); await later();
      typeIn(s, EDIT + ' [formcontrolname=cantidad]', '4');
      typeIn(s, EDIT + ' [formcontrolname=noSerial]', 'SSD-9');
      save(s).focus(); save(s).click(); s.detect();
      save(s).click(); s.detect();
      const req = posted(s, 'Part/Put');
      expect(req.request.body).toMatchObject({ id: 7, cantidad: 4, noSerial: 'SSD-9', descripcion: 'Pantalla' });
      expect(s.component.parts[0].cantidad).toBe(2);
      req.flush(done);
      s.detect(); await later();
      expect(q(s, EDIT)).toBeNull();
      expect(cards(s)[0]).toContain('SSD-9');
      expect(document.activeElement).toBe(editButton(s));
    });

    it.each([
      ['refuses it', (req: any) => req.flush({ code: '0', title: 'No', message: 'Falló', icon: 'warning' })],
      ['fails', (req: any) => req.flush({}, { status: 500, statusText: 'Error' })]
    ])('when the server %s the form stays with what was typed', (_, answer) => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra');
      save(s).click(); s.detect();
      answer(posted(s, 'Part/Put'));
      s.settle({ 'Part/1/1': [screenPart, cable] });
      s.detect();
      expect(field(s, EDIT, 'descripcion').value).toBe('Otra');
    });

    it.each(names)('cannot be saved while %s is empty', name => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ` [formcontrolname=${name}]`, '');
      expect(message(s, name)).toBe('Este campo es obligatorio');
      expect(field(s, EDIT, name).getAttribute('aria-invalid')).toBe('true');
      expect(save(s).disabled).toBe(true);
    });

    it('a quantity of 0 says it must be at least 1, and a serial over 50 says so', () => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=cantidad]', '0');
      expect(message(s, 'cantidad')).toBe('Debe ser al menos 1');
      expect(save(s).disabled).toBe(true);
      typeIn(s, EDIT + ' [formcontrolname=cantidad]', '1');
      typeIn(s, EDIT + ' [formcontrolname=noSerial]', 'x'.repeat(51));
      expect(message(s, 'noSerial')).toBe('Máximo 50 caracteres (lleva 51)');
      expect(save(s).disabled).toBe(true);
    });

    it('a live refresh of the order does not wipe what is being typed, nor the field', () => {
      const s = opened();
      startEdit(s);
      const input = typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'A medias');
      s.hub.emit('refresh', 'ticket', 1, 4, 1);
      s.settle({ 'Ticket/2/*': [order()] });
      s.settle({ 'Trace/1/1': { data: traces }, 'Part/1/1': [screenPart, cable] });
      s.detect();
      expect(field(s, EDIT, 'descripcion')).toBe(input);
      expect(input.value).toBe('A medias');
    });

    it('keeps what was typed on the screen when somebody else removed the part', () => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'A medias');
      s.component.parts = [cable]; s.detect();
      expect(field(s, EDIT, 'descripcion').value).toBe('A medias');
    });
  });

  describe('one form at a time', () => {
    const switches: [string, (s: Orders) => void, (s: Orders) => void, (s: Orders) => void][] = [
      ['from a card to another card', s => startEdit(s), s => { typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra'); }, s => startEdit(s, cable)],
      ['from a card to the adding row', s => startEdit(s), s => { typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra'); }, s => startAdd(s)],
      ['from the adding row to a card', s => startAdd(s), s => { typeIn(s, ADD + ' [formcontrolname=descripcion]', 'Otra'); }, s => startEdit(s, cable)]
    ];
    const forms = (s: Orders) => [q(s, ADD).hidden ? 0 : 1, s.element.querySelectorAll(EDIT).length].reduce((a, b) => a + b);

    it.each(switches)('%s with nothing typed just switches', (_, start, __, next) => {
      const s = opened();
      start(s);
      next(s);
      expect(shownDialog()).toBeNull();
      expect(forms(s)).toBe(1);
    });

    it.each(switches)('%s with unsaved text asks first: "Quedarme" keeps it', async (_, start, type, next) => {
      const s = opened();
      start(s); type(s);
      const typed = s.element.querySelector<HTMLInputElement>((q(s, EDIT) ? EDIT : ADD) + ' [formcontrolname=descripcion]')!;
      next(s); await later();
      expect(shownDialog()).toMatchObject({ title: 'Cambios sin guardar', buttons: ['Quedarme', 'Seguir sin guardar'] });
      await reply('Quedarme'); s.detect();
      expect(typed.isConnected).toBe(true);
      expect(typed.value).toBe('Otra');
      expect(forms(s)).toBe(1);
    });

    it.each(switches)('%s with unsaved text, "Seguir sin guardar" switches', async (_, start, type, next) => {
      const s = opened();
      start(s); type(s);
      next(s); await later();
      await reply('Seguir sin guardar'); s.detect(); await later();
      expect(forms(s)).toBe(1);
      expect(note(s)).toBe('');
      expect(s.component.parts[0].descripcion).toBe('Pantalla');
      const form = q(s, EDIT) ?? q(s, ADD);
      expect(form.contains(document.activeElement)).toBe(true);
    });
  });

  describe('a press on a button of the parts', () => {
    const press_ = (button: HTMLElement) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      button.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it('does not take the focus from a field being written, so that its message cannot move the button away', async () => {
      const s = opened();
      startAdd(s); await later();
      expect(press_(editButton(s))).toBe(true);
    });

    it('takes the focus as usual when no field has it', () => {
      const s = opened();
      editButton(s).focus();
      expect(press_(editButton(s, cable))).toBe(false);
    });
  });

  describe('what is not saved', () => {
    it('a card being edited is asked about by the cross of the window, and discarding leaves the part as it was', async () => {
      const s = opened();
      showModal(q(s, inWindow));
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra');
      q(s, inWindow + ' .hd-dialog-cross').click(); s.detect(); await later();
      expect(shownDialog()!.title).toBe('Cambios sin guardar');
      await reply('Seguir sin guardar'); s.detect();
      expect(isModalOpen(q(s, inWindow))).toBe(false);
      expect(s.component.partEditing).toBeNull();
      expect(s.component.parts[0].descripcion).toBe('Pantalla');
    });

    it('Escape on the question about switching keeps the form', async () => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra');
      startAdd(s); await later();
      await escape(); s.detect();
      expect(field(s, EDIT, 'descripcion').value).toBe('Otra');
    });

    it('removing another part does not wipe what is being typed', () => {
      const s = opened();
      startEdit(s);
      typeIn(s, EDIT + ' [formcontrolname=descripcion]', 'Otra');
      s.component.deletePartUsed(cable);
      posted(s, 'Part/Delete/8').flush(done);
      s.detect();
      expect(field(s, EDIT, 'descripcion').value).toBe('Otra');
    });
  });

  describe('by role', () => {
    it('a technician can add a part but has no button to edit or remove one', () => {
      const s = opened({}, USERS.technician, 'inbox');
      expect(q(s, inWindow + ' .parts-add')).not.toBeNull();
      expect(s.element.querySelectorAll(inWindow + ' .parts-card button').length).toBe(0);
      startAdd(s);
      expect(q(s, ADD).hidden).toBe(false);
    });

    it('Completadas shows no button for a part', () => {
      const s = opened({ estado: 'Completado' }, USERS.admin, 'finished');
      expect(s.element.querySelectorAll(inWindow + ' .parts-card button').length).toBe(0);
      expect(q(s, inWindow + ' .parts-add').closest('[hidden]')).not.toBeNull();
    });

    it.each([['pending', USERS.admin], ['inbox', USERS.moderator]])('in %s a person who manages orders edits in the card', (mode, user) => {
      const s = opened({}, user, mode);
      q<HTMLButtonElement>(s, inWindow + ' [aria-label="Editar parte Pantalla"]').click(); s.detect();
      expect(q(s, EDIT)).not.toBeNull();
    });
  });
});
