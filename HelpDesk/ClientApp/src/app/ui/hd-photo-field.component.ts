import { ChangeDetectionStrategy, Component, computed, ElementRef, input, output, viewChild } from '@angular/core';

// The photo or logo of a record: what there is now (or the initials), a button that asks for another and one that takes it away.
// The screen keeps the image; this only says what the person chose.
//   <hd-photo-field label="Foto" [name]="user.nombre" [src]="photo" (picked)="handleFileInput($event)" (removed)="removePhoto()"></hd-photo-field>
@Component({
  selector: 'hd-photo-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hd-photo-field" role="group" [attr.aria-label]="label()">
      @if (src()) {<img class="hd-photo-preview" [src]="src()" [alt]="label()">} @else {<span class="hd-photo-preview" aria-hidden="true">{{ initials() }}</span>}
      <div class="hd-photo-buttons">
        <button #change type="button" class="hd-btn hd-btn-secondary hd-photo-change" [disabled]="disabled()" (click)="choose()">{{ changeLabel() }}</button>
        @if (src() && !disabled()) {<button type="button" class="hd-btn hd-btn-secondary hd-photo-remove" (click)="remove()">{{ removeLabel() }}</button>}
      </div>
      <input #file type="file" hidden [accept]="accept()" [disabled]="disabled()" (change)="pick()">
    </div>`
})
export class HdPhotoFieldComponent {
  src = input<string | null>(null);
  name = input('');
  label = input('Foto');
  changeLabel = input('Cambiar foto');
  removeLabel = input('Quitar');
  accept = input('image/*');
  disabled = input(false);
  picked = output<FileList>();
  removed = output<void>();

  initials = computed(() => (this.name() ?? '').trim().split(/\s+/).slice(0, 2).map(word => word.charAt(0).toUpperCase()).join(''));

  private file = viewChild.required<ElementRef<HTMLInputElement>>('file');
  private change = viewChild.required<ElementRef<HTMLButtonElement>>('change');

  choose(): void {
    // Emptied before asking, so the same file can be chosen again after "Quitar".
    this.file().nativeElement.value = '';
    this.file().nativeElement.click();
  }

  pick(): void {
    const files = this.file().nativeElement.files;
    if (files?.length) this.picked.emit(files);
  }

  remove(): void {
    // "Quitar" goes away with the photo: the focus stays here.
    this.change().nativeElement.focus();
    this.removed.emit();
  }
}
