import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { navGroups } from '../components/shared/menu/nav-items';
import { ApiService } from '../services/api.service';
import { LeaveVoice, PendingWork } from '../services/pending-work.service';
import { hideOpenModals } from '../ui/page-behaviors';

export interface Place { link: string; name: string; }
export type Arrival =
  | { result: 'stayed' }
  | { result: 'here' }
  | { result: 'arrived' | 'incomplete', from: Place, to: Place }
  | { result: 'failed' };

const tick = () => new Promise<void>(resolve => setTimeout(resolve));

// Takes the person to a screen by its link, and knows when it has really arrived and loaded.
@Injectable({ providedIn: 'root' })
export class AssistantTravel {
  private router = inject(Router);
  private service = inject(ApiService);
  private pending = inject(PendingWork);

  readonly loading = signal(false);

  /** The names of the menu; the two lists it does not have are part of "Sin asignar". */
  place(link: string): Place {
    const url = this.router.parseUrl(link);
    const path = link.split('?')[0];
    const order = url.queryParamMap.get('orden');
    const items = navGroups(Number.MAX_SAFE_INTEGER).flatMap(group => group.items);
    const names = { '/waiting2': 'Sin asignar de taller', '/waiting3': 'Sin asignar a domicilio' };
    const name = order ? 'la orden No. ' + order : names[path] ?? items.find(item => item.route === path)?.label ?? 'la pantalla';
    return { link: this.router.serializeUrl(url), name };
  }

  /** Where the person is: the order in the window counts, even if it was opened by hand. */
  get here(): Place { return this.place(this.pending.work?.address?.() ?? this.router.url); }

  async go(link: string, voice: LeaveVoice, leaving: (to: Place) => void): Promise<Arrival> {
    const from = this.here;
    const to = this.place(link);
    if (to.link.includes('orden=') && this.sameOrder(from.link, to.link)) { return { result: 'here' }; }
    if (!await this.pending.leave(voice)) { return { result: 'stayed' }; }

    leaving(to);
    this.loading.set(true);
    const calls = this.service.calls.follow();
    try {
      // Whatever is open would cover the screen it goes to, when it is the same one with other words.
      hideOpenModals();
      await this.router.navigateByUrl(to.link);
      // The screen asks for its data as it appears; the last tick is for an order that was not found, which leaves the address.
      await tick();
      const loaded = await calls.settled();
      await tick();
      if (this.router.url !== to.link) { return { result: 'failed' }; }
      return { result: loaded ? 'arrived' : 'incomplete', from, to };
    } catch (error) {
      console.error(error);
      return { result: 'failed' };
    } finally {
      this.service.calls.leave(calls);
      this.loading.set(false);
    }
  }

  private sameOrder(a: string, b: string): boolean {
    const order = (link: string) => link.split('?')[0] + ' ' + this.router.parseUrl(link).queryParamMap.get('orden');
    return !!this.pending.work?.address?.() && order(a) === order(b);
  }
}
