import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, inject, Input, Output, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ApiService } from '../../../../../services/api.service';
import { HdAlertComponent } from '../../../../../ui/hd-alert.component';
import { HdButtonDirective } from '../../../../../ui/hd-button.directive';
import { HdDialogComponent } from '../../../../../ui/hd-dialog.component';
import { HdLoadingComponent } from '../../../../../ui/hd-loading.component';
import { STATUSES, TYPES } from '../calendar-filters';
import { MONTHS, orderModeOf, OrderReport, reportOf, spanOf, startOfDay, statusKeyOf, typeKeyOf } from '../calendar-helpers';
import { CalendarDevice, CalendarEvent } from '../calendar-view.model';

const shortDate = (date: Date) => date.getDate() + ' ' + MONTHS[date.getMonth()].slice(0, 3) + ' ' + date.getFullYear();

// The detail of an order of the calendar and, over it, the preview of its printable document. Both fill the screen on the phone.
@Component({
  selector: 'app-calendar-detail',
  templateUrl: './calendar-detail.component.html',
  styleUrl: './calendar-detail.component.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [HdAlertComponent, HdButtonDirective, HdDialogComponent, HdLoadingComponent]
})
export class CalendarDetailComponent {
  @Input() event: CalendarEvent | null = null;
  /** The reading of the clock of the screen: unfinished orders count up to it. */
  @Input() today: Date = startOfDay(new Date());
  @Input() phone = false;

  /** "Abrir orden" was pressed; the detail has closed. */
  @Output() orderOpened = new EventEmitter<CalendarEvent>();

  report: OrderReport | null = null;
  reportUrl: SafeResourceUrl | null = null;
  reportState: 'loading' | 'ready' | 'failed' = 'loading';

  private service = inject(ApiService);
  private sanitizer = inject(DomSanitizer);
  private changes = inject(ChangeDetectorRef);
  private detail = viewChild.required<HdDialogComponent>('detail');
  private preview = viewChild.required<HdDialogComponent>('preview');
  private frame = viewChild<ElementRef<HTMLIFrameElement>>('frame');

  open() {
    // The dialog is drawn with its order before it opens: the focus starts on one of its buttons.
    this.changes.detectChanges();
    this.detail().open();
  }

  close() {
    this.preview().close();
    this.detail().close();
  }

  get ticket(): any { return this.event!.ticket; }
  get title(): string { return this.event ? 'Orden No.' + this.ticket.noSecuencia : ''; }
  get status(): string { return statusKeyOf(this.event!, this.service); }
  get statusLabel(): string { return STATUSES.find(s => s.key === this.status)!.label; }
  get typeLabel(): string { return TYPES.find(t => t.key === typeKeyOf(this.event!, this.service))!.label; }
  get technician(): string { return (this.event!.user as any)?.nombre ?? 'Sin asignar'; }

  get dates(): string {
    const { start, end } = this.event!;
    if (!start && !end) return 'Sin fecha de inicio';
    const from = start ? shortDate(new Date(start)) : 'Sin fecha de inicio';
    if (end) return from + ' → ' + shortDate(new Date(end));
    const { first, days } = spanOf(this.event!, this.today);
    // One that has not started yet has no days to count.
    return from + ' → sin terminar' + (first > this.today ? '' : days === 1 ? ' (1 día)' : ' (' + days + ' días)');
  }

  deviceData(device: CalendarDevice): string {
    return [device.marca, device.modelo, device.noSerial && 'Serial ' + device.noSerial].filter(Boolean).join(' · ');
  }

  get canOpen(): boolean { return orderModeOf(this.event!, this.service) !== null; }

  /** A technician only reads and prints an approved order. */
  get onlyReading(): boolean {
    return !this.canOpen && this.status === 'approved' && this.service.getUser()?.acceso === this.service.roles.technician;
  }

  openOrder() {
    const event = this.event!;
    this.detail().close();
    this.orderOpened.emit(event);
  }

  openPreview() {
    this.report = reportOf(this.event!, this.service);
    // A page of this application, with the number and the company of the order.
    this.reportUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.report.url);
    this.reportState = 'loading';
    this.changes.detectChanges();
    this.preview().open();
  }

  closePreview() {
    this.preview().close();
  }

  // The document goes away with its window, so the next one never shows the one before.
  previewClosed() {
    this.report = null;
    this.reportUrl = null;
  }

  reportLoaded() {
    const frame = this.frame()?.nativeElement;
    // The empty page a browser loads before it is given the address.
    if (!frame?.getAttribute('src')) return;
    this.reportState = this.refused(frame) ? 'failed' : 'ready';
  }

  // The page of an error also "loads"; what the server answered tells them apart. A browser that does not say it counts as good.
  private refused(frame: HTMLIFrameElement): boolean {
    try {
      const [entry] = frame.contentWindow!.performance.getEntriesByType('navigation') as any[];
      return entry?.responseStatus >= 400;
    } catch { return false; }
  }

  print() {
    const page = this.frame()?.nativeElement.contentWindow;
    page?.focus();
    page?.print();
  }
}
