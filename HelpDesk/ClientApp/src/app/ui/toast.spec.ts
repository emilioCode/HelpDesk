import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HdToastsComponent } from './hd-toasts.component';
import { ToastService } from './toast.service';
import { ApiService } from '../services/api.service';
import { SessionStore } from '../services/session-store.service';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

describe('toasts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('show a message and fade by themselves', () => {
    const toast = TestBed.inject(ToastService);
    toast.show('Listo', 'Guardado');
    expect(toast.toasts().length).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(toast.toasts().length).toBe(0);
  });

  it('keep the last three at most', () => {
    const toast = TestBed.inject(ToastService);
    ['a', 'b', 'c', 'd'].forEach(t => toast.show(t));
    expect(toast.toasts().map(t => t.title)).toEqual(['b', 'c', 'd']);
  });

  it('are drawn in a polite live region and can be closed', () => {
    const fixture = TestBed.createComponent(HdToastsComponent);
    TestBed.inject(ToastService).show('Listo', 'Guardado');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull();
    expect(el.textContent).toContain('Guardado');
    (el.querySelector('.hd-toast-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.hd-toast')).toBeNull();
  });

  it('keep an error until the person closes it, and show the same one once', () => {
    const toast = TestBed.inject(ToastService);
    toast.stay('Error', 'Sin conexión');
    toast.stay('Error', 'Sin conexión');
    ['a', 'b', 'c', 'd'].forEach(t => toast.show(t));
    vi.advanceTimersByTime(60_000);
    expect(toast.toasts().map(t => t.title)).toEqual(['Error']);
    toast.stay('1'); toast.stay('2'); toast.stay('3');
    expect(toast.toasts().map(t => t.title)).toEqual(['1', '2', '3']);
    toast.show('Listo');
    toast.clearStaying();
    expect(toast.toasts().map(t => t.title)).toEqual(['Listo']);
  });

  it('are what notify uses: a success fades, an error or an information stays, always as text', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([]), SessionStore, ApiService, { provide: 'BASE_URL', useValue: 'http://app/' }] });
    const service = TestBed.inject(ApiService);
    const fixture = TestBed.createComponent(HdToastsComponent);
    service.notify('Listo', 'ok', 'success');
    service.notify('No', '<img src=x>', 'warning');
    service.notify('Enlace', 'https://x/t/1', 'info');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.hd-toast-error[role=alert]')!.textContent).toContain('<img src=x>');
    expect(el.querySelector('img')).toBeNull();
    vi.advanceTimersByTime(60_000);
    fixture.detectChanges();
    expect(Array.from(el.querySelectorAll('.hd-toast strong')).map(e => e.textContent)).toEqual(['No', 'Enlace']);
    expect(el.querySelector('.hd-toast-info')).not.toBeNull();
  });
});
