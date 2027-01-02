# Base components (`app/ui`)

Small standalone pieces that carry the look of the design (`design/helpdesk.pen`). Their styles live in `src/styles/ui.css` on the tokens
of `tokens.css`, so they follow the light and dark themes. Import the ones you use in the `imports` of your component.

| Piece | Use | Notes |
|---|---|---|
| `HdBadgeComponent` `hd-badge` | `<hd-badge tone="prog">En proceso</hd-badge>` | tones `open`, `prog`, `done`, `appr`; `[small]="true"` for a smaller pill |
| `HdProgressComponent` `hd-progress` | `<hd-progress [value]="50" label="Progreso de la orden">` | `tone="done"` paints the bar green; has `role="progressbar"` |
| `HdSpinnerComponent` `hd-spinner` | `<hd-spinner size="lg" label="Cargando">` | respects "reduce motion" |
| `HdLoadingComponent` `hd-loading` | `<hd-loading [active]="service.isLoading">` | a veil over a `position: relative` parent (`.box`, `.modal-content`) |
| `HdAlertComponent` `hd-alert` | `<hd-alert tone="info">…</hd-alert>` | tones `info`, `warn`, `error`, `success` |
| `HdEmptyComponent` `hd-empty` | `<hd-empty>No hay órdenes que mostrar.</hd-empty>` | |
| `HdButtonDirective` `[hdButton]` | `<button hdButton variant="primary" size="lg" [block]="true">` | on `<button>` or `<a>`; variants `primary`, `secondary`, `ghost`, `danger` |
| `HdPhotoFieldComponent` `hd-photo-field` | see [Photo or logo](#photo-or-logo) | preview or initials, "Cambiar foto", "Quitar" |
| `HdDialogComponent` `hd-dialog` | `<hd-dialog dialogId="terms" title="…">body</hd-dialog>` | a native `<dialog>`, opened by `data-toggle="modal" data-target="#terms"` or `showModal()`; closes with Escape and the ×; buttons marked `hdDialogActions` go in its foot, `closeLabel` adds one that closes; `format` for the [windows of forms](#windows) |
| `DialogService` | `await dialogs.confirm({ title, message, action: 'Reabrir orden' })` | `alert()`, `confirm()`, `choose()`; `destructive: true` is red and starts on "Cancelar"; only a chosen value acts (`null` is Escape, `undefined` is taken back) |
| `ToastService` | `toast.show(…)` / `toast.stay(…)` | a success fades; an error or information stays until closed. Screens use `ApiService.notify` |
| `HdIconComponent` `hd-icon` | `<hd-icon name="mail" [size]="20">` | the Lucide icons listed in `icons.ts` |

Not components, on purpose:

- **Form fields, option buttons and switches.** Native controls with a class: see [Forms](#forms). A wrapper component would stand between
  `formControlName` and the control, and `FieldHintsDirective` already does what a wrapper would.
- **Tables.** The lists are plain `<table>` that turn into cards on the phone through CSS (`.hd-cards`, `.hd-devices`, `.hd-parts`).
- **Order, customer, user and company windows.** They are `.modal` blocks driven by `page-behaviors.ts` and many tests find them by id;
  `hd-dialog` is used for the simple ones (terms, calendar detail, the windows of devices and parts). The forms of the redesign move to
  `hd-dialog` with a `format` and `overPage` (see [Windows](#windows)).

Other helpers in this folder: `page-behaviors.ts` (modals, tabs, collapse without jQuery), `theme.service.ts` (light, dark, system), `shell-state.service.ts` (side menu).

## Forms

Everything here is opt-in: a screen that does not ask for these classes looks and behaves as before.

### Standard field

```html
<div class="form-group hd-field">
  <label for="correo">Correo electrónico</label>
  <input id="correo" type="email" class="form-control" formControlName="correo" autocomplete="email" placeholder="nombre@empresa.com">
  <small class="hd-help">Aquí llegan los avisos.</small>
</div>
```

The order is label, control, help; the message of the validator is added last. Add `FieldHintsDirective` to the `imports`. With
`.hd-field` it ties the label to the control (giving it an id if it has none), adds the `*` and the hidden word "obligatorio" while the
control is required and enabled, points `aria-describedby` at the `.hd-help` / `.hd-error` children and at its message, and sets
`aria-invalid` while the message shows. A message of the screen's own (not a validator) is a `<small class="hd-error">` child.

The same markup serves `<select class="form-control">`, `<textarea class="form-control" rows="3">`, `type="password"`, `type="file"`,
`type="date"`, `type="time"`, disabled and `readonly`. Pick the keyboard with `type="tel"`, `email`, `date`, `time` or `inputmode`; note
that `type="number"` makes the control's value a number, so do not change a text field to it.

### Several fields

```html
<section class="hd-section">
  <h3>Contacto</h3>
  <div class="hd-form-grid">
    <div class="form-group hd-field hd-col-6">…</div>   <!-- one column on the phone -->
    <div class="form-group hd-field hd-col-6">…</div>
  </div>
  <div class="hd-row hd-row-3-1">                       <!-- side by side on the phone too; also .hd-row (halves), .hd-row-1-2 -->
    <div class="form-group hd-field">…Teléfono…</div>
    <div class="form-group hd-field">…Ext.…</div>
  </div>
</section>
```

A `<p class="hd-help">` right after the `<h3>` is the note of the section.

### Option buttons (one of a few)

```html
<fieldset class="form-group hd-field">
  <legend>Tipo de solicitud</legend>
  <div class="hd-options-list">
    <label class="hd-option"><input type="radio" name="tipoSolicitud" formControlName="tipoSolicitud" value="Taller"><span>Taller</span></label>
    <label class="hd-option"><input type="radio" name="tipoSolicitud" formControlName="tipoSolicitud" value="Domicilio"><span>Domicilio</span></label>
  </div>
</fieldset>
```

They are native radios: one Tab stop, the arrows choose, reactive forms disable them. **`name` is needed** (it is what groups them) and the
radios go inside a `<form>`, or two windows with the same name would share the group. `(change)` fires as on a select. With `*ngFor`, use
`[value]`: Angular keeps that value to itself, so a test finds the radio by its text or by an attribute of its own, not by `[value=…]`.

### Switch

```html
<div class="form-group hd-field hd-switch-row">
  <input type="checkbox" role="switch" class="hd-switch" id="asistenteHabilitado" formControlName="asistenteHabilitado">
  <label for="asistenteHabilitado">Asistente</label>
  <small class="hd-help">El chat flotante para los usuarios de esta empresa.</small>
</div>
```

The whole card can be pressed. Without `.hd-field` it stays the smaller switch of before.

### Photo or logo

```html
<hd-photo-field label="Foto" [name]="user.nombre" [src]="service.hasImage(user.image) ? 'data:image/jpeg;base64,' + user.image : null"
  [disabled]="option == 'delete'" (picked)="handleFileInput($event)" (removed)="removePhoto()"></hd-photo-field>
```

`picked` gives the `FileList`; the screen reads it. For a logo: `label="Logo" changeLabel="Cambiar logo"`.

### Index of sections

```html
<div class="hd-with-index">
  <nav class="hd-index" aria-label="Secciones">
    <button type="button" aria-current="true">General</button>
    <button type="button">Actividades <span class="hd-index-count">3</span></button>
  </nav>
  <div>…sections…</div>
</div>
```

A column on the desktop (it stays in place while the window scrolls) and a strip of tabs on top on the phone; `hd-only-desktop` on the
`<nav>` hides it there. It is only the look: the screen sets `aria-current="true"` (a jump to a section) or uses `role="tablist"`, `tab` and
`aria-selected`. Use buttons: a link to `#id` would change the address.

## Windows

| `format` | Phone (up to 767 px) | Desktop | For |
|---|---|---|---|
| `panel` | whole screen, "Volver", actions fixed below | panel at the side, 560 px; `size="lg"` 820 px | Cliente, Usuario, Empresa |
| `wide` | whole screen, "Volver", actions fixed below | large window, up to 1080 px | Orden |
| `sheet` | sheet at the bottom | small dialog, 520 px; `size="lg"` 720 px | Equipo, Parte |

Parts: `[hdWindowSubtitle]` (or the `text` input) under the title, `[hdWindowActions]` in the head, the body, and `[hdDialogActions]` in the
foot (`.hd-btn-primary` is the main one). `(hdhidden)` fires once whenever the window closes; `(dismissed)` when the person closes it with
Escape, ×, "Volver" or a press outside. On a
modal `<dialog>` the browser also reports a close made by a button or by code, so `(dismissed)` fires then too, as it always has.

### Over the page or modal

`[overPage]="true"` draws the window as a `.modal` handled by `page-behaviors.ts` instead of a modal `<dialog>`. A modal dialog makes the
rest of the page inert; the windows of the screens must not: the side menu (next to the order window, from 992 px), the assistant and the
question about unsaved changes on the way out keep working. **Use `overPage` for Cliente, Usuario, Empresa and Orden**, and the plain
dialog for a sheet opened on top of them. An over-page window keeps `data-toggle="modal"`, `data-dismiss="modal"`, `showModal`, `hideModal`,
`isModalOpen` and `(hdhidden)` as a `.modal` has them, and Tab goes round the window, the menu beside it, the assistant and the toasts.
Write windows side by side in the template, not one inside the body of another.

### Asking before closing

```ts
// Asked on every way a person has of closing: ×, "Volver", data-dismiss, Escape, a press outside, the back gesture. Only true closes.
canClose = () => !this.form.dirty || this.dialogs.confirm({ title: 'Cambios sin guardar', action: 'Salir sin guardar', destructive: true, owner: this });
```

```html
<hd-dialog … [canClose]="canClose">
```

`close()`, `hideModal` and a navigation do not ask (leaving the screen is covered by `PendingWork`). So a button that saves does **not** carry
`data-dismiss="modal"` on a window with `canClose` (it would ask), and the button that cancels carries no `(click)` that acts before the
answer: use `(hdhidden)`.

### Full example: panel (a form of a screen)

```html
<hd-dialog dialogId="modal-default" format="panel" [overPage]="true" [title]="option == 'add' ? 'Nuevo cliente' : 'Editar cliente'"
  text="Los campos con * son obligatorios">
  <form [formGroup]="form" novalidate>
    <section class="hd-section">
      <h3>Datos del cliente</h3>
      <div class="form-group hd-field"><label>Nombre completo</label><input class="form-control" formControlName="nombre"></div>
      <div class="hd-form-grid">
        <div class="form-group hd-field hd-col-6"><label>RNC o cédula</label><input class="form-control" formControlName="rnc"></div>
        <div class="form-group hd-field hd-col-6"><label>Departamento</label><input class="form-control" formControlName="departamento"></div>
      </div>
    </section>
  </form>
  <hd-loading hdDialogActions [active]="service.isLoading"></hd-loading>
  <button hdDialogActions type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal">Cancelar</button>
  <button hdDialogActions type="button" class="hd-btn hd-btn-primary" data-dismiss="modal" (click)="add()" [disabled]="form.invalid">Crear cliente</button>
</hd-dialog>
```

`<a hdButton data-toggle="modal" data-target="#modal-default">Crear cliente</a>` opens it. A `<form>` with several sections needs
`style="display: contents"` (or a class that says so) to keep the space between them.

### Full example: wide (the order)

```html
<hd-dialog dialogId="modal-default" format="wide" [overPage]="true" [title]="'Orden No.' + ticket.noSecuencia" (hdhidden)="orderClosed()">
  <hd-badge hdWindowSubtitle [tone]="badge(ticket).tone">{{ badge(ticket).label }}</hd-badge>
  <button hdWindowActions type="button" class="hd-btn hd-btn-secondary">Imprimir</button>
  <div class="hd-with-index">
    <nav class="hd-index" aria-label="Secciones de la orden">…</nav>
    <form [formGroup]="ticketForm" class="hd-form-grid">
      <div class="hd-col-6">…first column…</div>
      <div class="hd-col-6">…second column…</div>
    </form>
  </div>
  <button hdDialogActions type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal">Cerrar</button>
  <button hdDialogActions type="button" class="hd-btn hd-btn-primary" (click)="save()">Guardar cambios</button>
</hd-dialog>
```

### Full example: sheet (a small form on top of a window)

```html
<hd-dialog dialogId="modalclient5" format="sheet" title="Editar equipo" (dismissed)="closeDevices.emit()">
  <form [formGroup]="deviceEdit.group">
    <div class="form-group hd-field"><label>Descripción</label><input class="form-control" formControlName="descripcion"></div>
    <div class="hd-row">
      <div class="form-group hd-field"><label>Marca</label><input class="form-control" formControlName="marca"></div>
      <div class="form-group hd-field"><label>Modelo</label><input class="form-control" formControlName="modelo"></div>
    </div>
  </form>
  <button hdDialogActions type="button" class="hd-btn hd-btn-secondary" data-dismiss="modal" (click)="closeDevices.emit()">Cancelar</button>
  <button hdDialogActions type="button" class="hd-btn hd-btn-primary" data-dismiss="modal" (click)="editDevice.emit(deviceToEdit)"
    [disabled]="deviceEdit.group.invalid">Guardar equipo</button>
</hd-dialog>
```

### Toasts

While a modal dialog is open the toasts move inside the one on top, so they can be read and closed. A test that looks for a button called
"Cerrar" inside a dialog should ask for the exact name: a toast there has "Cerrar aviso".
