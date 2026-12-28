import { FormGroup } from '@angular/forms';
import { ApiService } from './api.service';
import { OpenWork, PendingWork } from './pending-work.service';

// The work in progress of a screen with one form and a button that saves it (customers, users, company, profile).
export class FormWork implements OpenWork {
  constructor(
    private service: ApiService,
    private pending: PendingWork,
    private options: { name: string, path: string, form: () => FormGroup, open: () => boolean, save: () => unknown }
  ) { }

  name() { return this.options.name; }

  unsaved() { return this.options.open() && this.options.form().dirty; }

  async save() {
    const form = this.options.form();
    if (form.invalid) {
      form.markAllAsTouched();
      this.service.notify(this.service.messages.titleRequiredFields, this.service.messages.fillRequiredFields, 'warning');
      return false;
    }
    const good = await this.pending.sent(this.options.save);
    if (good) { this.drop(); }
    return good;
  }

  drop() { this.options.form().markAsPristine(); }

  keeps(to: string) { return to.split('?')[0] === this.options.path; }
}
