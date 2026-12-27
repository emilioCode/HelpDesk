import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { listedOrders } from '../components/shared/content/ticket-shared/orders';
import { FilterPipe } from '../pipes/filter.pipe';
import { ApiService } from '../services/api.service';
import { AuthGuard } from '../services/auth.guard';
import { digits, fold } from '../services/text';

// Finds orders and customers with the calls the screens already make, with the permissions of the session, and the filter of their search box.
@Injectable({ providedIn: 'root' })
export class AssistantLookup {
  private service = inject(ApiService);
  private guard = inject(AuthGuard);
  private filter = new FilterPipe();

  /** The list of orders the role has: all of them, or the inbox of the person. */
  get ordersPath(): string { return this.guard.canOpen('/ticket') ? '/ticket' : '/inbox'; }

  async orders(): Promise<any[]> {
    const all = this.ordersPath === '/ticket';
    const sent: any = await firstValueFrom(this.service.get('Ticket/' + this.service.getUser().id + '/' + (all ? '*' : 'unique')));
    return listedOrders(sent, all ? 'all' : 'inbox', this.service);
  }

  async customers(): Promise<any[]> {
    return await firstValueFrom(this.service.get('Costumer/' + this.service.getUser().id + '/*')) as any;
  }

  byName(customers: any[], name: string): any[] { return customers.filter(c => fold(c.nombre).includes(fold(name))); }

  byDigits(customers: any[], number: string): any[] {
    return customers.filter(c => {
      const telephone = digits(c.telefono);
      // With or without the area or the country code.
      return digits(c.rnc) === number || (telephone.length >= 7 && (telephone.endsWith(number) || number.endsWith(telephone)));
    });
  }

  /** How many rows the screen will show for those words. */
  shown(list: any[], words: string): number { return this.filter.transform(list, words).length; }

  /** The words that leave only that customer on the screen: the name, or the RNC when others have the name too. */
  wordsFor(customer: any, customers: any[]): string {
    return [customer.nombre, customer.rnc].find(words => words && this.shown(customers, words) === 1) ?? customer.nombre;
  }
}
