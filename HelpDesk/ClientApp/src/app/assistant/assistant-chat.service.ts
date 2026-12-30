import { inject, Injectable, OnDestroy, signal } from '@angular/core';
import { orderBadge } from '../components/shared/content/ticket-shared/orders';
import { ApiService } from '../services/api.service';
import { AuthGuard } from '../services/auth.guard';
import { askToLeave } from '../services/leave-question.service';
import { LeaveVoice } from '../services/pending-work.service';
import { DialogService } from '../ui/dialog.service';
import { HdTone } from '../ui/hd-badge.component';
import { AssistantLookup } from './assistant-lookup.service';
import { Intent, monthName, understand } from './assistant-rules';
import { AssistantTravel, Place } from './assistant-travel.service';

export interface Option { title: string; detail: string; badge?: { tone: HdTone, label: string }; link: string; done: string; }
export type Entry = { id: number } & (
  | { kind: 'me' | 'bot', text: string }
  // Something that is going on: "Escribiendo…", "Llevándole a…"
  | { kind: 'busy', text: string }
  | { kind: 'options', options: Option[] }
  | { kind: 'move', to: Place, from: Place | null, time: string });
type NewEntry = Entry extends infer E ? E extends Entry ? Omit<E, 'id'> : never : never;

const MOST = 5;
const NOT_FOR_ROLE = 'Eso no está disponible para su rol.';

// The conversation: takes what was asked, looks it up, answers and takes the person there. One per chat, so it goes with the session.
@Injectable()
export class AssistantChat implements OnDestroy {
  private service = inject(ApiService);
  private guard = inject(AuthGuard);
  private lookup = inject(AssistantLookup);
  private travel = inject(AssistantTravel);
  private dialogs = inject(DialogService);

  readonly entries = signal<Entry[]>([]);
  /** Busy looking something up, asking or on the way: the next question waits. */
  readonly busy = signal(false);
  readonly suggestions: string[];
  private next = 1;
  private gone = false;

  constructor() {
    const user = this.service.getUser();
    const name = String(user?.nombre || '').trim().split(/\s+/)[0];
    this.say('Hola' + (name ? ', ' + name : '') + '. Escriba un número de orden, un teléfono, un RNC o el nombre de un cliente y le llevo allí.');
    this.suggestions = ['mis pendientes', 'abiertas', 'en proceso', 'sin asignar', 'sin asignar taller', 'por aprobar', 'informe de ' + monthName(new Date()), 'ayuda']
      .filter(text => this.reachable(understand(text)));
  }

  async ask(question: string): Promise<void> {
    if (this.busy() || !question.trim()) { return; }
    this.busy.set(true);
    this.add({ kind: 'me', text: question.trim() });
    try {
      await this.answer(understand(question), question.trim());
    } finally {
      this.busy.set(false);
    }
  }

  /** An option or a link of the chat was pressed. */
  async follow(link: string, done: string): Promise<void> {
    if (this.busy()) { return; }
    this.busy.set(true);
    try {
      await this.go(link, done);
    } finally {
      this.busy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.gone = true;
    this.dialogs.withdraw(this);
  }

  // The same rule as the menu and the address bar (AuthGuard), without asking the server for anything the role does not have.
  private reachable(intent: Intent): boolean {
    if (intent.kind === 'go') { return intent.links.some(link => this.canOpen(link)); }
    if (intent.kind === 'order') { return this.canOpen(this.lookup.ordersPath); }
    if (intent.kind === 'customer') { return this.canOpen('/costumer'); }
    return true;
  }

  private canOpen(link: string): boolean { return this.guard.canOpen(link.split('?')[0]); }

  private async answer(intent: Intent, question: string): Promise<void> {
    if (!this.reachable(intent)) { this.say(NOT_FOR_ROLE); return; }
    switch (intent.kind) {
      case 'help': this.say(this.help()); return;
      case 'say': this.say(intent.text); return;
      case 'unknown': this.say(`No entendí «${question}». Escriba «ayuda» para ver ejemplos.`); return;
      case 'go': await this.go(intent.links.find(link => this.canOpen(link))!, intent.done); return;
    }
    const typing = this.add({ kind: 'busy', text: 'Escribiendo…' });
    try {
      const found = intent.kind === 'order' ? await this.findOrder(intent.number) : await this.findCustomer(intent, question);
      this.remove(typing);
      found.forEach(entry => this.add(entry));
    } catch (error) {
      console.error(error);
      this.remove(typing);
      this.say('No pude consultar los datos. Inténtelo de nuevo.');
    }
  }

  private async findOrder(number: string): Promise<NewEntry[]> {
    const order = (await this.lookup.orders()).find(o => String(o.noSecuencia) === number);
    return order ? [this.bot(`Encontré la orden No. ${number}:`), { kind: 'options', options: [this.orderOption(order)] }]
      : [this.bot(`No hay una orden No. ${number} entre las que puede ver.`)];
  }

  private async findCustomer(intent: Extract<Intent, { kind: 'customer' }>, question: string): Promise<NewEntry[]> {
    const customers = await this.lookup.customers();
    const found = 'digits' in intent ? this.lookup.byDigits(customers, intent.digits) : this.lookup.byName(customers, intent.text);
    if (!found.length) {
      return [this.bot('digits' in intent ? 'Ningún cliente tiene ese teléfono o RNC.'
        : `No encontré «${question}». Pruebe con «orden 5», un teléfono o parte del nombre de un cliente, o escriba «ayuda».`)];
    }
    if (found.length > 1) {
      const options = found.slice(0, MOST).map(c => this.customerOption(c, customers));
      if (found.length > MOST && 'text' in intent) {
        options.push({ title: 'Ver todos en Clientes', detail: 'Buscando «' + intent.text + '»', ...this.search('/costumer', intent.text, 'Abrí Clientes') });
      }
      return [this.bot(`Encontré ${found.length} clientes:`), { kind: 'options', options }];
    }

    const customer = found[0];
    const orders = await this.lookup.orders();
    const own = orders.filter(o => o.idCliente === customer.id);
    const options = [this.customerOption(customer, customers), ...own.slice(0, MOST).map(o => this.orderOption(o))];
    if (own.length > MOST) {
      const path = this.lookup.ordersPath;
      options.push({
        title: 'Ver todas en ' + this.travel.place(path).name, detail: this.lookup.shown(orders, customer.nombre) + ' órdenes',
        ...this.search(path, customer.nombre, 'Abrí ' + this.travel.place(path).name)
      });
    }
    return [this.bot(own.length ? 'Es este cliente, con sus órdenes:' : 'Es este cliente. No tiene órdenes que usted pueda ver.'), { kind: 'options', options }];
  }

  private search(path: string, words: string, done: string) {
    return { link: path + '?q=' + encodeURIComponent(words), done: `${done} buscando «${words}».` };
  }

  private orderOption(order: any): Option {
    return {
      title: `Orden No. ${order.noSecuencia} · ${order.cliente}`,
      detail: order.tipoSolicitud + (Number(order.idUsuario) > 0 ? '' : ' · sin técnico'),
      badge: orderBadge(order, this.service),
      link: this.lookup.ordersPath + '?orden=' + encodeURIComponent(order.noSecuencia),
      done: `Abrí la orden No. ${order.noSecuencia}.`
    };
  }

  private customerOption(customer: any, customers: any[]): Option {
    return {
      title: customer.nombre,
      detail: ['RNC ' + customer.rnc, customer.telefono].filter(x => x).join(' · '),
      ...this.search('/costumer', this.lookup.wordsFor(customer, customers), 'Abrí Clientes')
    };
  }

  private help(): string {
    const all = this.lookup.ordersPath === '/ticket';
    return [
      all ? 'Busco órdenes por número («orden 5») o estado («abiertas», «en proceso»)' : 'Busco sus órdenes por número («orden 5») o estado («abiertas», «en proceso»)',
      'clientes por teléfono, RNC o nombre',
      'sus pendientes («mis pendientes»)',
      this.guard.canOpen('/waiting') && 'lo que falta por asignar («sin asignar», «sin asignar taller»)',
      this.guard.canOpen('/finished') && 'lo que falta por aprobar («por aprobar»)',
      this.guard.canOpen('/user') && 'usuarios («usuario» y el nombre)',
      this.guard.canOpen('/report') && 'informes por mes («informe de diciembre», «informe de mayo taller»)'
    ].filter(x => x).join('; ') + '.';
  }

  private async go(link: string, done: string): Promise<void> {
    let line = 0;
    const wait = (text: string) => { line = this.add({ kind: 'busy', text }); };
    const arrive = (text: string) => { line ? this.change(line, text) : this.say(text); line = 0; };
    const voice: LeaveVoice = {
      waiting: name => wait(`Espero a que se termine de guardar ${name}…`),
      saved: () => arrive('Se guardó. Sigo.'),
      failed: name => arrive(`No se pudo guardar. Sigue en ${name}.`),
      ask: async name => {
        // The chat was switched off while it waited for a save: it asks nothing and takes nobody anywhere.
        if (this.gone) { return 'stay'; }
        this.say(`Tiene cambios sin guardar en ${name}. ¿Qué hago antes de salir?`);
        const answer = await askToLeave(this.dialogs, name, this);
        this.add({ kind: 'me', text: { save: 'Guardar y seguir', discard: 'Seguir sin guardar', stay: 'Quedarme' }[answer] });
        if (answer === 'stay') { this.say(`Bien, sigue en ${name}.`); }
        return answer;
      }
    };

    const arrival = await this.travel.go(link, voice, to => wait(`Llevándole a ${to.name}…`));
    if (arrival.result === 'here') { this.say(`Ya tiene abierta ${this.travel.place(link).name}.`); }
    if (arrival.result === 'failed') { arrive(`No pude abrir ${this.travel.place(link).name}. Inténtelo de nuevo.`); }
    if (arrival.result === 'arrived' || arrival.result === 'incomplete') {
      arrive(arrival.result === 'arrived' ? done : `Abrí ${arrival.to.name}, pero no se pudieron cargar todos los datos. Inténtelo de nuevo.`);
      const now = new Date();
      const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      this.add({ kind: 'move', to: arrival.to, from: arrival.from.link === arrival.to.link ? null : arrival.from, time });
    }
  }

  private bot(text: string): NewEntry { return { kind: 'bot', text }; }
  private say(text: string): void { this.add(this.bot(text)); }

  private add(entry: NewEntry): number {
    const id = this.next++;
    this.entries.update(list => [...list, { ...entry, id } as Entry]);
    return id;
  }

  private change(id: number, text: string): void {
    this.entries.update(list => list.map(entry => entry.id === id ? { id, kind: 'bot', text } : entry));
  }

  private remove(id: number): void { this.entries.update(list => list.filter(entry => entry.id !== id)); }
}
