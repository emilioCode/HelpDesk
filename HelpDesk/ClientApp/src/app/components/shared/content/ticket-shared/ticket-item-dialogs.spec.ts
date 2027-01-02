import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDialog } from '../../../../ui/native-dialog';
import { escape, openScreen, press, reply, shownDialog, typeIn, USERS, Screen } from '../../../../testing/screen-testing';
import { installPageBehaviors } from '../../../../ui/page-behaviors';
import { TicketItemDialogsComponent } from './ticket-item-dialogs.component';

// The four windows of a ticket that edit or remove a part used or a device. Each is opened by the button of a list; here the test opens it
// the same way (openDialog), after giving the focus to that button, as a person's click does.
const part = { id: 7, cantidad: 2, noSerial: 'LCD-1', descripcion: 'Pantalla' };
const device = { id: 5, idSolicitud: 1, descripcion: 'Laptop', fallaReportada: 'No enciende', marca: 'Lenovo', modelo: 'E14', noSerial: 'SN1' };

describe('The windows of parts and devices (ticket-item-dialogs)', () => {
  let s: Screen<TicketItemDialogsComponent>;
  // The label with its "*" and the hidden "obligatorio" that FieldHintsDirective adds.
  const labelText = (l: Element) => l.textContent!.replace(/\s*\*\s*obligatorio$/, '').trim();

  function open(parToEdit: any = part, deviceToEdit: any = device) {
    s = openScreen(TicketItemDialogsComponent, USERS.technician);
    document.body.appendChild(s.element);
    s.component.parToEdit = { ...parToEdit };
    s.component.deviceToEdit = { ...deviceToEdit };
    s.detect();
    return s;
  }

  // Opens one of the windows as the button of the list does: the button keeps the focus and the window gives it back on close.
  function show(id: string, opener = document.createElement('button')) {
    s.element.appendChild(opener);
    opener.focus();
    openDialog(s.element.querySelector<HTMLDialogElement>('#' + id)!);
    s.detect();
    return opener;
  }

  // "Cancelar" closes through data-dismiss, as in the application.
  beforeAll(() => installPageBehaviors());
  afterEach(() => {
    s?.fixture.destroy();
    s?.element.remove();
    vi.restoreAllMocks();
  });

  describe('editing a part used', () => {
    it('is a sheet with the fields and their keyboards, and its buttons say what they do', () => {
      open();
      const window_ = s.element.querySelector('#modalclient3')!;
      expect(window_.classList.contains('hd-win-sheet')).toBe(true);
      expect(window_.querySelector<HTMLInputElement>('[formcontrolname=cantidad]')!.type).toBe('number');
      expect(window_.querySelector<HTMLInputElement>('[formcontrolname=cantidad]')!.min).toBe('1');
      expect(Array.from(window_.querySelectorAll('label')).map(labelText)).toEqual(['Cantidad', 'Serial No.', 'Descripción']);
      expect(window_.querySelectorAll('.hd-dialog-foot button').length).toBe(2);
      expect(shownDialog()).toBeNull();
    });

    it('opens with the quantity focused, and gives the focus back to the button that opened it', () => {
      open();
      const opener = show('modalclient3');
      expect(document.activeElement).toBe(s.element.querySelector('[formcontrolname=cantidad]'));
      expect(shownDialog()!.title).toBe('Editar parte');
      escape();
      expect(document.activeElement).toBe(opener);
    });

    it('sends the typed values on "Guardar parte" and keeps the form in step with the part', () => {
      open();
      const saved = vi.fn();
      s.component.editPart.subscribe(saved);
      show('modalclient3');
      typeIn(s, '#modalclient3 [formcontrolname=cantidad]', '4');
      typeIn(s, '#modalclient3 [formcontrolname=noSerial]', 'SSD-9');
      press(s, 'Guardar parte', '#modalclient3');
      expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 7, cantidad: 4, noSerial: 'SSD-9', descripcion: 'Pantalla' }));
    });

    it('cannot be saved while a required field is empty, and "Cancelar" does not save', () => {
      open();
      const saved = vi.fn();
      const closed = vi.fn();
      s.component.editPart.subscribe(saved);
      s.component.closeParts.subscribe(closed);
      show('modalclient3');
      typeIn(s, '#modalclient3 [formcontrolname=descripcion]', '');
      expect(s.element.querySelector<HTMLButtonElement>('#modalclient3 .hd-btn-primary')!.disabled).toBe(true);
      press(s, 'Cancelar', '#modalclient3');
      expect(saved).not.toHaveBeenCalled();
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('Escape closes it and tells the screen', () => {
      open();
      const closed = vi.fn();
      s.component.closeParts.subscribe(closed);
      show('modalclient3');
      escape();
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('a part with no quantity or serial cannot be saved as it is', () => {
      open({ id: 9, cantidad: null, noSerial: null, descripcion: 'Cable' });
      show('modalclient3');
      expect(s.element.querySelector<HTMLButtonElement>('#modalclient3 .hd-btn-primary')!.disabled).toBe(true);
    });
  });

  describe('removing a part used', () => {
    it('names the part, says the action cannot be undone, and starts on "Cancelar"', () => {
      open();
      show('modalclient4');
      expect(shownDialog()!.title).toBe('¿Eliminar la parte Pantalla?');
      expect(shownDialog()!.text).toBe('Cantidad: 2 · LCD-1. Esta acción no se puede deshacer.');
      expect(shownDialog()!.buttons).toEqual(['Cancelar', 'Eliminar parte']);
      expect(document.activeElement!.textContent).toBe('Cancelar');
    });

    it('"Eliminar parte" tells the screen which part goes', () => {
      open();
      const removed = vi.fn();
      s.component.deletePart.subscribe(removed);
      show('modalclient4');
      press(s, 'Eliminar parte', '#modalclient4');
      expect(removed).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
    });

    it('with nothing to name, the text is only the warning', () => {
      open({});
      show('modalclient4');
      expect(shownDialog()!.title).toBe('¿Eliminar la parte ?');
      expect(shownDialog()!.text).toBe('Esta acción no se puede deshacer.');
    });
  });

  describe('editing a device', () => {
    it('is a sheet with its five fields, and the two of a row are side by side', () => {
      open();
      const window_ = s.element.querySelector('#modalclient5')!;
      expect(window_.classList.contains('hd-win-sheet')).toBe(true);
      expect(Array.from(window_.querySelectorAll('label')).map(labelText)).toEqual(
        ['Descripción', 'Falla reportada', 'Marca', 'Modelo', 'Serial No.']);
      expect(window_.querySelector('.hd-row')).not.toBeNull();
    });

    it('opens with the description focused and shows the device as it is', () => {
      open();
      show('modalclient5');
      expect(shownDialog()!.title).toBe('Editar equipo');
      expect(document.activeElement).toBe(s.element.querySelector('#modalclient5 [formcontrolname=descripcion]'));
      expect(s.element.querySelector<HTMLInputElement>('#modalclient5 [formcontrolname=marca]')!.value).toBe('Lenovo');
    });

    it('"Guardar equipo" sends what was typed', () => {
      open();
      const saved = vi.fn();
      s.component.editDevice.subscribe(saved);
      show('modalclient5');
      typeIn(s, '#modalclient5 [formcontrolname=modelo]', 'E15');
      press(s, 'Guardar equipo', '#modalclient5');
      expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 5, modelo: 'E15' }));
    });

    it('closing it with the cross tells the screen, as it always did', () => {
      open();
      const closed = vi.fn();
      s.component.closeDevices.subscribe(closed);
      show('modalclient5');
      s.element.querySelector<HTMLElement>('#modalclient5 .hd-dialog-cross')!.click();
      s.detect();
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it('cannot be saved while the serial is empty', () => {
      open();
      show('modalclient5');
      typeIn(s, '#modalclient5 [formcontrolname=noSerial]', '');
      expect(s.element.querySelector<HTMLButtonElement>('#modalclient5 .hd-btn-primary')!.disabled).toBe(true);
    });
  });

  describe('adding a device', () => {
    const dialog = '#modalclient5';
    const fields = ['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial'];
    const field = (name: string) => s.element.querySelector<HTMLInputElement>(dialog + ` [formcontrolname=${name}]`)!;
    const fill = (over: Record<string, string> = {}) => fields.forEach(name => typeIn(s, dialog + ` [formcontrolname=${name}]`, over[name] ?? 'ZZ'));
    const main = () => s.element.querySelector<HTMLButtonElement>(dialog + ' .hd-btn-primary')!;
    const message = (name: string) => field(name).closest('.form-group')!.querySelector('.field-error')?.textContent ?? '';
    const later = () => new Promise(resolve => setTimeout(resolve));
    const isOpen = () => s.element.querySelector(dialog)!.hasAttribute('open');

    function adding() {
      open();
      s.component.addingDevice = true;
      s.component.deviceToEdit = {};
      s.detect();
      show('modalclient5');
    }

    it('is the same window, named to add, with its fields empty and the description focused', () => {
      adding();
      expect(shownDialog()!.title).toBe('Agregar equipo');
      expect(shownDialog()!.buttons).toEqual(['Cancelar', 'Agregar equipo']);
      expect(fields.map(name => field(name).value)).toEqual(['', '', '', '', '']);
      expect(document.activeElement).toBe(field('descripcion'));
      expect(main().disabled).toBe(true);
    });

    it('sends the new device with "Agregar equipo", and stays open until the screen closes it', () => {
      adding();
      const added = vi.fn(), edited = vi.fn();
      s.component.addDevice.subscribe(added);
      s.component.editDevice.subscribe(edited);
      fill();
      press(s, 'Agregar equipo', dialog);
      expect(added).toHaveBeenCalledWith(expect.objectContaining({ descripcion: 'ZZ', noSerial: 'ZZ' }));
      expect(edited).not.toHaveBeenCalled();
      expect(isOpen()).toBe(true);
    });

    it.each(['marca', 'modelo', 'noSerial'])('says under %s that it is too long, and cannot add it', name => {
      adding();
      fill({ [name]: 'x'.repeat(51) });
      expect(message(name)).toBe('Máximo 50 caracteres (lleva 51)');
      expect(main().disabled).toBe(true);
    });

    it.each([['adding', true], ['editing', false]])('when %s, every field is required and a value of only spaces is empty', (_, isNew) => {
      isNew ? adding() : (open(), show('modalclient5'));
      for (const name of fields) {
        expect(field(name).closest('.form-group')!.querySelector('label')!.textContent, name).toContain('* obligatorio');
        fill();
        typeIn(s, dialog + ` [formcontrolname=${name}]`, '   ');
        expect(message(name), name).toBe('Este campo es obligatorio');
        expect(field(name).getAttribute('aria-invalid'), name).toBe('true');
        expect(main().disabled, name).toBe(true);
      }
    });

    it.each(['Cancelar', 'cross', 'Escape'])('with nothing typed, %s closes it without asking', async way => {
      adding();
      const closed = vi.fn();
      s.component.closeDevices.subscribe(closed);
      if (way === 'Escape') await escape();
      else if (way === 'cross') press(s, dialog + ' .hd-dialog-cross');
      else press(s, 'Cancelar', dialog);
      expect(isOpen()).toBe(false);
      expect(closed).toHaveBeenCalledTimes(1);
    });

    describe.each([['adding', true], ['editing', false]])('with something changed when %s', (_, isNew) => {
      async function leave(way: string) {
        isNew ? adding() : (open(), show('modalclient5'));
        typeIn(s, dialog + ' [formcontrolname=marca]', 'Otra');
        if (way === 'Escape') await escape();
        else if (way === 'cross') press(s, dialog + ' .hd-dialog-cross');
        else press(s, 'Cancelar', dialog);
        await later(); s.detect();
      }

      it.each(['Cancelar', 'cross', 'Escape'])('%s asks first', async way => {
        await leave(way);
        expect(shownDialog()).toMatchObject({ title: 'Cambios sin guardar', buttons: ['Quedarme', 'Seguir sin guardar'] });
        expect(isOpen()).toBe(true);
        await reply('Quedarme');
        expect(isOpen()).toBe(true);
        expect(field('marca').value).toBe('Otra');
      });

      it('"Seguir sin guardar" closes it', async () => {
        await leave('Cancelar');
        await reply('Seguir sin guardar');
        expect(isOpen()).toBe(false);
        expect(shownDialog()).toBeNull();
      });

      it('Escape on the question keeps the window', async () => {
        await leave('Cancelar');
        await escape();
        expect(isOpen()).toBe(true);
        expect(shownDialog()!.title).not.toBe('Cambios sin guardar');
      });
    });
  });

  describe('the reported fault', () => {
    const selector = '#modalclient5 [formcontrolname=fallaReportada]';
    const field = () => s.element.querySelector<HTMLTextAreaElement>(selector)!;
    const count = () => s.element.querySelector('#modalclient5 textarea ~ .hd-help')!;

    it('is a text area with a live count of its characters, which the screen reader reads with it', () => {
      open();
      show('modalclient5');
      expect(field().tagName).toBe('TEXTAREA');
      expect(count().textContent).toBe('11/80 caracteres');
      typeIn(s, selector, 'Se apaga');
      expect(count().textContent).toBe('8/80 caracteres');
      expect(field().getAttribute('aria-describedby')).toContain(count().id);
    });

    it('over 80 characters says so and cannot be saved', () => {
      open();
      show('modalclient5');
      typeIn(s, selector, 'x'.repeat(81));
      expect(count().textContent).toBe('81/80 caracteres');
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(s.element.querySelector<HTMLButtonElement>('#modalclient5 .hd-btn-primary')!.disabled).toBe(true);
    });
  });

  describe('removing a device', () => {
    it('names the device with its brand, model and serial, and starts on "Cancelar"', () => {
      open();
      show('modalclient6');
      expect(shownDialog()!.title).toBe('¿Eliminar el equipo Laptop?');
      expect(shownDialog()!.text).toBe('Lenovo · E14 · SN1. Esta acción no se puede deshacer.');
      expect(document.activeElement!.textContent).toBe('Cancelar');
    });

    it('"Eliminar equipo" tells the screen which device goes', () => {
      open();
      const removed = vi.fn();
      s.component.deleteDevice.subscribe(removed);
      show('modalclient6');
      press(s, 'Eliminar equipo', '#modalclient6');
      expect(removed).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
    });

    it('with no brand, model or serial, the text is only the warning', () => {
      open({}, {});
      show('modalclient6');
      expect(shownDialog()!.text).toBe('Esta acción no se puede deshacer.');
    });
  });
});
