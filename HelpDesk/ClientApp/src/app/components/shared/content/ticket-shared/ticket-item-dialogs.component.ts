import { Component, DoCheck, EventEmitter, inject, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { FormBuilder, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api.service';
import { MirroredForm, notBlank } from './mirrored-form';
import { DialogService } from '../../../../ui/dialog.service';
import { askToDiscard } from '../../../../services/leave-question.service';
import { FieldHintsDirective } from '../../field-hints.directive';

// The dialogs of a ticket to add, edit or remove a device, and to edit or remove a part used. They are opened from the buttons of the
// lists (data-toggle and the id), work on the part or device the screen gives them and tell the screen what was decided.
@Component({
    selector: 'app-ticket-item-dialogs',
    templateUrl: './ticket-item-dialogs.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    // A field is positioned so the hidden word of a required field stays inside the scrolling body: outside it, a jump to a field shifts the whole window.
    styles: [':host { display: block; } .hd-field { position: relative; }'],
    imports: [HdDialogComponent, HdLoadingComponent, FormsModule, ReactiveFormsModule, FieldHintsDirective]
})
export class TicketItemDialogsComponent implements DoCheck {
  @Input() parToEdit: any = {};
  @Input() deviceToEdit: any = {};
  // The window of a device is the one to add it: the device the screen gives is a new, empty one.
  @Input() addingDevice = false;
  @Output() editPart = new EventEmitter<any>();
  @Output() deletePart = new EventEmitter<any>();
  @Output() closeParts = new EventEmitter<void>();
  @Output() addDevice = new EventEmitter<any>();
  @Output() editDevice = new EventEmitter<any>();
  @Output() deleteDevice = new EventEmitter<any>();
  @Output() closeDevices = new EventEmitter<void>();

  // Each dialog to edit has its own form over the part or device the screen gives, which takes what is typed. Limits are the ones
  // of the server (PieceValidator, DeviceValidator). The dialogs to remove only say what is going to be removed.
  partEdit: MirroredForm;
  deviceEdit: MirroredForm;

  private dialogs = inject(DialogService);
  private readonly deviceFields = ['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial'];
  // The device as the window of it received it, to know whether something was changed.
  private given: any = {};
  private givenFrom: any;

  // Asked by "Cancelar", the cross, Escape and the back gesture. The screen closes the window itself, without asking, once it has saved.
  readonly canCloseDevice = () => !this.deviceChanged || askToDiscard(this.dialogs, 'el equipo', this);

  constructor(public service: ApiService, private formBuilder: FormBuilder) {
    const part = () => this.formBuilder.group({
      cantidad: [null, [Validators.required, Validators.min(1)]],
      noSerial: [null, [Validators.required, Validators.maxLength(50)]],
      descripcion: [null, Validators.required]
    });
    const device = () => this.formBuilder.group({
      descripcion: [null, notBlank],
      fallaReportada: [null, [notBlank, Validators.maxLength(80)]],
      marca: [null, [notBlank, Validators.maxLength(50)]],
      modelo: [null, [notBlank, Validators.maxLength(50)]],
      noSerial: [null, [notBlank, Validators.maxLength(50)]]
    });
    this.partEdit = new MirroredForm(part(), () => this.parToEdit);
    this.deviceEdit = new MirroredForm(device(), () => this.deviceToEdit);
  }

  ngDoCheck() {
    if (this.deviceToEdit !== this.givenFrom) {
      this.givenFrom = this.deviceToEdit;
      this.given = { ...this.deviceToEdit };
    }
    [this.partEdit, this.deviceEdit].forEach(f => f.sync());
  }

  get deviceChanged(): boolean {
    return this.deviceFields.some(name => String(this.deviceToEdit?.[name] ?? '') !== String(this.given[name] ?? ''));
  }

  saveDevice() {
    (this.addingDevice ? this.addDevice : this.editDevice).emit(this.deviceToEdit);
  }

  // The question about the window of a device is taken back: the screen is going to ask its own, or goes away.
  withdraw() {
    this.dialogs.withdraw(this);
  }

  // What identifies the thing that is going to be removed.
  summary(...parts: unknown[]): string {
    const known = parts.filter(x => x).join(' · ');
    return (known ? known + '. ' : '') + 'Esta acción no se puede deshacer.';
  }
}
