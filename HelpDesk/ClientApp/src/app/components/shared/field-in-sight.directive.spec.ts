import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepInSight } from './field-in-sight.directive';

// A window 400 px high (from 100 to 500) with one section: its title and two fields.
function window_(title: number, field: [number, number], scrolled = 300) {
  document.body.innerHTML = `<div class="hd-dialog-body"><section class="hd-section"><h3>Contacto</h3>
    <div class="form-group"><input id="first"></div><div class="form-group"><input id="second"></div></section></div>`;
  const body = document.querySelector<HTMLElement>('.hd-dialog-body')!;
  const place = (element: Element, top: number, bottom: number) =>
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top, bottom, height: bottom - top } as DOMRect);
  place(body, 100, 500);
  place(document.querySelector('h3')!, title, title + 20);
  document.querySelectorAll('.form-group').forEach(group => place(group, field[0], field[1]));
  body.scrollTop = scrolled;
  return (id: string) => { keepInSight(document.getElementById(id)); return body.scrollTop; };
}

describe('keepInSight', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('moves nothing when the field is already whole', () => {
    expect(window_(160, [200, 280])('second')).toBe(300);
  });

  it('brings down a field that starts under the head', () => {
    expect(window_(40, [80, 160])('second')).toBe(276);
  });

  it('shows the title of the section above its first field', () => {
    expect(window_(70, [110, 190])('first')).toBe(266);
    expect(window_(70, [110, 190])('second')).toBe(300);
  });

  it('brings up a field that ends under the foot, without hiding its start', () => {
    expect(window_(420, [450, 580])('second')).toBe(384);
    expect(window_(120, [150, 700])('second')).toBe(346);
  });

  it('leaves the title out when it does not fit with the field', () => {
    expect(window_(20, [80, 420])('first')).toBe(276);
  });

  it('does nothing for what is not a field of a window', () => {
    window_(160, [200, 280]);
    expect(() => { keepInSight(document.body); keepInSight(null); }).not.toThrow();
  });
});
