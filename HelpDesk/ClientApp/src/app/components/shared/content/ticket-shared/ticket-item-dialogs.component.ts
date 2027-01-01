import { Component, DoCheck, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { FormBuilder, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api.service';
import { MirroredForm } from './mirrored-form';
import { FieldHintsDirective } from '../../field-hints.directive';

// The four dialogs of a ticket to edit or remove a part used or a device. They are opened from the buttons of the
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
  @Output() editPart = new EventEmitter<any>();
  @Output() deletePart = new EventEmitter<any>();
  @Output() closeParts = new EventEmitter<void>();
  @Output() editDevice = new EventEmitter<any>();
  @Output() deleteDevice = new EventEmitter<any>();
  @Output() closeDevices = new EventEmitter<void>();

  // Each dialog to edit has its own form over the part or device the screen gives, which takes what is typed. Limits are the ones
  // of the server (PieceValidator, DeviceValidator). The dialogs to remove only say what is going to be removed.
  partEdit: MirroredForm;
  deviceEdit: MirroredForm;

  constructor(public service: ApiService, private formBuilder: FormBuilder) {
    const part = () => this.formBuilder.group({
      cantidad: [null, [Validators.required, Validators.min(1)]],
      noSerial: [null, [Validators.required, Validators.maxLength(50)]],
      descripcion: [null, Validators.required]
    });
    const device = () => this.formBuilder.group({
      descripcion: [null, Validators.required],
      fallaReportada: [null, [Validators.required, Validators.maxLength(80)]],
      marca: [null, [Validators.required, Validators.maxLength(50)]],
      modelo: [null, [Validators.required, Validators.maxLength(50)]],
      noSerial: [null, [Validators.required, Validators.maxLength(50)]]
    });
    this.partEdit = new MirroredForm(part(), () => this.parToEdit);
    this.deviceEdit = new MirroredForm(device(), () => this.deviceToEdit);
  }

  ngDoCheck() {
    [this.partEdit, this.deviceEdit].forEach(f => f.sync());
  }

  // What identifies the thing that is going to be removed.
  summary(...parts: unknown[]): string {
    const known = parts.filter(x => x).join(' · ');
    return (known ? known + '. ' : '') + 'Esta acción no se puede deshacer.';
  }
}
