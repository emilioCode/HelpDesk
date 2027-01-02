import { Component, DoCheck, ElementRef, EventEmitter, inject, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api.service';
import { MirroredForm } from './mirrored-form';
import { FieldHintsDirective } from '../../field-hints.directive';
import { NgFor, NgIf, NgTemplateOutlet } from '@angular/common';

// The parts used in a ticket, with the row to add one and, when the screen allows it, the buttons to edit (in the card itself) or remove one.
@Component({
    selector: 'app-ticket-parts',
    templateUrl: './ticket-parts.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./ticket-parts.component.css'],
    imports: [FormsModule, ReactiveFormsModule, FieldHintsDirective, NgFor, NgIf, NgTemplateOutlet]
})
export class TicketPartsComponent implements DoCheck {
  @Input() ticket: any = {};
  @Input() parts: any = [];
  // The part being written in the adding row.
  @Input() part: any = {};
  @Input() option: string;
  @Input() addPart = false;
  // False on the screens where the parts can only be read (no edit or remove buttons).
  @Input() actions = true;
  // False on the screen that never adds parts, whatever the state of the order.
  @Input() canAdd = true;
  // A copy of the part being edited in its card; null when none is.
  @Input() editing: any = null;
  @Output() startAdd = new EventEmitter<void>();
  @Output() save = new EventEmitter<any>();
  @Output() cancel = new EventEmitter<void>();
  // The person chose a part to remove.
  @Output() choose = new EventEmitter<any>();
  @Output() startEdit = new EventEmitter<any>();
  @Output() saveEdit = new EventEmitter<any>();
  @Output() cancelEdit = new EventEmitter<void>();

  // The adding row and the card being edited: quantity, serial (up to 50, as the server) and description, each kept equal to the
  // part the screen gives.
  form: MirroredForm;
  editForm: MirroredForm;
  private wasAdding = false;
  private wasEditing: any = null;

  private host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor(public service: ApiService, formBuilder: FormBuilder) {
    const part = () => formBuilder.group({
      cantidad: [null, [Validators.required, Validators.min(1)]],
      noSerial: [null, [Validators.required, Validators.maxLength(50)]],
      descripcion: [null, Validators.required]
    });
    this.form = new MirroredForm(part(), () => this.part);
    this.editForm = new MirroredForm(part(), () => this.editing);
  }

  ngDoCheck() {
    this.form.sync();
    this.editForm.sync();
    this.moveFocus();
  }

  // A form that opens takes the focus to its first field. When it closes, the focus goes back to the button that opens it, unless
  // the person is already somewhere else.
  private moveFocus() {
    const added = this.addPart && !this.wasAdding;
    const opened = !!this.editing && this.editing !== this.wasEditing;
    const closedEdit = !this.editing && this.wasEditing;
    const closedAdd = !this.addPart && this.wasAdding;
    this.wasAdding = this.addPart;
    this.wasEditing = this.editing;
    if (added) { this.focusSoon('.parts-new input'); return; }
    if (opened) { this.focusSoon('.parts-editing input'); return; }
    // "Somewhere else" is not the window or the page around this section, where a press on a button can leave the focus.
    const active = document.activeElement;
    const host = this.host.nativeElement;
    if (!(closedEdit || closedAdd) || (active && !host.contains(active) && !active.contains(host))) { return; }
    this.focusSoon(closedEdit ? `[data-part="${closedEdit.id}"] .parts-edit` : '.parts-add:not([hidden])');
  }

  isEditing(part: any): boolean {
    return !!this.editing && part.id === this.editing.id;
  }

  get editingUnlisted(): boolean {
    return !!this.editing && !(this.parts || []).some(part => this.isEditing(part));
  }

  // Leaving a field shows its message, which moves the list: a button pressed with the pointer would move away before the click.
  // The field keeps the focus during that press.
  holdField(event: MouseEvent) {
    const field = document.activeElement;
    if (field?.tagName === 'INPUT' && this.host.nativeElement.contains(field) && (event.target as HTMLElement).closest('button')) {
      event.preventDefault();
    }
  }

  // A refresh of the order brings new objects for the same parts: their rows, and what is typed in one, stay.
  readonly partId = (_: number, part: any) => part.id;

  private focusSoon(selector: string) {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }

  // The screen checks what is required; a serial that is too long is stopped here, before asking the server.
  onSave() {
    this.form.group.markAllAsTouched();
    if (this.form.group.get('noSerial').hasError('maxlength')) {
      this.service.notify(this.service.messages.titleRequiredFields, this.service.messages.partSerialTooLong, 'warning');
      return;
    }
    this.save.emit(this.part);
  }
}
