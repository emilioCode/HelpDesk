import { Component, DoCheck, OnDestroy, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, ElementRef, HostListener, inject, ViewChild } from '@angular/core';
import { HdBadgeComponent, HdTone } from '../../../../ui/hd-badge.component';
import { HdProgressComponent } from '../../../../ui/hd-progress.component';
import { HdEmptyComponent } from '../../../../ui/hd-empty.component';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { askToDiscard, LeaveQuestion } from '../../../../services/leave-question.service';
import { showModal, hideModal, isModalOpen } from '../../../../ui/page-behaviors';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { followQuery } from '../../../../services/follow-query';
import { ApiService } from '../../../../services/api.service';
import { closeHub, sendNotice } from '../../../../services/hub-notices';
import { OpenWork, PendingWork } from '../../../../services/pending-work.service';
import { listedOrders, orderBadge } from '../ticket-shared/orders';
import { dateOnly } from '../../../../services/date-only';
import * as signalR from '@microsoft/signalr';
import { NgIf, NgFor, DatePipe } from '@angular/common';
import { FieldHintsDirective } from '../../field-hints.directive';
import { TicketTimelineComponent } from '../ticket-shared/ticket-timeline.component';
import { TicketPartsComponent } from '../ticket-shared/ticket-parts.component';
import { DialogService } from '../../../../ui/dialog.service';
import { TicketItemDialogsComponent } from '../ticket-shared/ticket-item-dialogs.component';
import { FilterPipe } from '../../../../pipes/filter.pipe';
import { OrdersBoardComponent } from '../orders-board/orders-board.component';
import { SINGLE_ORDER } from './single-order';
import { OrdersView, readOrdersView, saveOrdersView } from '../orders-board/board-view';

@Component({
    selector: 'app-waiting',
    templateUrl: './waiting.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./waiting.component.css'],
    imports: [HdDialogComponent, HdBadgeComponent, HdProgressComponent, HdEmptyComponent, HdLoadingComponent, HdButtonDirective, NgIf, FormsModule, NgFor, ReactiveFormsModule, FieldHintsDirective, TicketTimelineComponent, TicketPartsComponent, TicketItemDialogsComponent, DatePipe, FilterPipe, OrdersBoardComponent]
})
export class WaitingComponent implements OnInit, OnDestroy, DoCheck {
  search: any = "";

  // One screen for the lists of tickets. The route says which one it is:
  //  - mode: 'pending' (not assigned yet), 'inbox' (the tickets of the person, not approved yet), 'finished' (completed, not approved yet)
  //    or 'all' (every ticket; the only one that creates orders and customers)
  //  - requestType: 'workshop', 'onSite', or nothing for every type (only for 'pending')
  //  - title: the heading of the list
  mode: string = 'pending';
  requestType: string = null;
  title: string = '';
  // The full list can also be seen as a board of states; each person finds it as they left it.
  view: OrdersView = 'list';
  loadFailed = false;
  // Another screen (the calendar) only wants the window of one order: then there is no list, and it says the mode instead of the route.
  readonly single = inject(SINGLE_ORDER, { optional: true });
  @ViewChild(OrdersBoardComponent) private board: OrdersBoardComponent;

  constructor(public service: ApiService, private activatedRoute: ActivatedRoute, private formBuilder: FormBuilder, private router: Router) { 
    this.initializeForms();
    const data: any = this.single ? { mode: this.single.mode } : this.activatedRoute.snapshot.data;
    this.requestType = data.requestType ? this.service.requestTypes[data.requestType] : null;
    this.title = data.title;
    this.mode = data.mode || 'pending';
    if(this.mode == 'all') this.view = readOrdersView(this.service.getUser().id);
    // The inbox is open to every level (it shows only the tickets of the person); the other lists need the moderator level.
    if(this.mode != 'inbox' && this.service.getLevel(this.service.getUser().acceso) < 2 ){
      alert(this.service.messages.noPermissionToAccess);
      this.service.route.navigateByUrl('/');
    }else{
      // "Crear orden" of the start page asks for the window of a new order as it brings the person here.
      this.createAsked = this.mode == 'all' && this.router.currentNavigation()?.extras.info === 'create';
      this.getTickets(this.service.getUser().id, this.mode == 'inbox' ? 'unique' : '*')
    }
  }

  // The forms. The data of the screen stays in the plain objects (ticket, costumer), which the code of the screen reads and
  // changes everywhere; each form keeps its controls and the validation, and both are kept equal (see ngDoCheck and watch).
  ticketForm: FormGroup;
  costumerForm: FormGroup;

  // Limits of the new customer are the ones of the server (CustomerValidator) and of the columns.
  private initializeForms(){
    this.ticketForm = this.formBuilder.group({
      idCliente: [null, Validators.required],
      tipoSolicitud: [null, Validators.required],
      tipoServicio: [null, Validators.required],
      fechaInicio: [null],
      horaInicio: [null],
      fechaTermino: [null],
      horaTermino: [null],
      descripcion: [null],
      estado: [null],
      idUsuario: [null],
      aprobadoPor: [null]
    });
    this.costumerForm = this.formBuilder.group({
      nombre: [null, [Validators.required, Validators.maxLength(100)]],
      rnc: [null, [Validators.required, Validators.maxLength(30)]],
      contacto: [null, Validators.maxLength(80)],
      telefono: [null, Validators.maxLength(20)],
      extension: [null, Validators.maxLength(10)],
      correo: [null, Validators.maxLength(50)],
      departamento: [null, Validators.maxLength(60)],
      idEmpresa: [null],
      direccion: [null]
    });
    this.watch(this.ticketForm, () => this.ticket);
    this.watch(this.costumerForm, () => this.costumer);
  }

  // What the person types in a control goes to the object of the screen right away (before the code of the change event runs).
  private watch(form: FormGroup, model: () => any){
    Object.keys(form.controls).forEach(name => {
      form.get(name).valueChanges.subscribe(value => { model()[name] = value; });
    });
  }

  // What the code of the screen leaves in the objects goes to the controls, with the same rules the template used to apply with [disabled].
  ngDoCheck(){
    this.mirror(this.ticketForm, this.ticket);
    this.mirror(this.costumerForm, this.costumer);
    this.applyDisabled();
  }

  private lastModel = new Map<FormGroup, any>();

  private mirror(form: FormGroup, model: any){
    if(this.lastModel.get(form) !== model){
      // Another object (another ticket, a new customer...): the form starts clean, with no messages left from the one before.
      this.lastModel.set(form, model);
      form.markAsPristine();
      form.markAsUntouched();
    }
    Object.keys(form.controls).forEach(name => {
      const control = form.get(name);
      const value = model && model[name] !== undefined ? model[name] : null;
      if(control.value !== value){
        control.setValue(value, { emitEvent: false });
      }
    });
  }

  private setDisabled(form: FormGroup, name: string, disabled: boolean){
    const control = form.get(name);
    if(disabled && control.enabled){
      control.disable({ emitEvent: false });
    }else if(!disabled && control.disabled){
      control.enable({ emitEvent: false });
    }
  }

  private applyDisabled(){
    const t = this.ticket || {};
    const level = this.service.getLevel(this.service.getUser().acceso);
    const adding = this.option == 'add';
    const closedAndApproved = t.estado == this.service.ticketStatuses.completed && t.aprobadoPor != null;
    const dates = adding || closedAndApproved;
    ['fechaInicio','horaInicio','fechaTermino','horaTermino'].forEach(n => this.setDisabled(this.ticketForm, n, dates));
    // What an administrator can still adjust: not on a completed ticket, and not by lower levels once the ticket exists.
    const locked = (!adding && 2 > level) || t.estado == this.service.ticketStatuses.completed;
    const finished = this.mode == 'finished';
    this.setDisabled(this.ticketForm, 'idCliente', locked);
    this.setDisabled(this.ticketForm, 'tipoSolicitud', !adding);
    this.setDisabled(this.ticketForm, 'tipoServicio', finished ? !adding : locked);
    this.setDisabled(this.ticketForm, 'descripcion', finished ? !adding : locked);
    this.setDisabled(this.ticketForm, 'idUsuario', this.mode != 'inbox' && (level < 2 || (!adding && this.service.getUser().id == t.idUsuario && level < 1)));
    this.setDisabled(this.ticketForm, 'aprobadoPor', true);
    // Only a person who can create customers sees the new customer form enabled.
    const canCreateCostumers = level > 1;
    Object.keys(this.costumerForm.controls).forEach(n => this.setDisabled(this.costumerForm, n, !canCreateCostumers));
  }

  tickets:any;
  ticket:any={};
  option;
  costumers:any;
  costumer:any={};
  users:any;
  devices:any = [];
  traces:any=[];
  trace:any={};
  costumerAPs:any =[];
  parts:any = [];
  part:any={};
  addPart=false;
  hubConnection: signalR.HubConnection;

  private address: Subscription;
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private leaving = false;
  private createAsked = false;
  // The order the address asks for (?orden=, the number people see) while it is not open yet, and whether the window was opened that way.
  private pendingOrder: string | null = null;
  private openedByLink = false;

  private dialogs = inject(DialogService);
  // The fields just chosen that wait for an answer.
  private asking: string[] = [];
  private pending = inject(PendingWork);
  private stopWatching = this.pending.register(this.openWork());

  // ---- The window: its sections, its actions and what it says is not saved ----
  section: 'activity' | 'timeline' | 'settings' = 'activity';
  menuOpen = false;
  private changes = inject(ChangeDetectorRef);
  private leaveQuestion = inject(LeaveQuestion);

  // Asked by the cross, "Volver" and Escape. "Cerrar" does not ask, as always.
  readonly canClose = () => !this.unsaved() || this.pending.leave(this.leaveQuestion);

  closeWindow(){
    hideModal(this.orderWindow());
  }

  showSection(section: 'activity' | 'timeline' | 'settings'){
    // Every section starts at its top: they share the part of the window that scrolls.
    if(section != this.section) this.scrollToTop();
    this.section = section;
    this.changes.markForCheck();
  }

  private scrollToTop(){
    const body = this.host.nativeElement.querySelector('#modal-default .hd-dialog-body');
    if(body) body.scrollTop = 0;
  }

  // A browser that takes the focus somewhere only makes sure of the caret or of a part of a date: the whole control is
  // brought into sight, below the tabs (scroll-padding). Only for the keyboard, so that nothing moves under a press.
  keepInSight(event: KeyboardEvent){
    if(event.key === 'Tab') (event.target as HTMLElement).scrollIntoView?.({ block: 'nearest' });
  }

  // The screen takes the person to another section: the focus goes with them, not left in the one that is hidden.
  private goToSection(section: 'activity' | 'timeline' | 'settings'){
    this.showSection(section);
    this.focusSoon('[aria-controls=' + section + ']');
  }

  // The arrows, Home and End move between the tabs, and the one reached is shown.
  tabKey(event: KeyboardEvent){
    const tabs = ['activity', 'timeline', 'settings'] as const;
    const at = tabs.indexOf(this.section);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if(to === undefined) return;
    event.preventDefault();
    // A new order only has the first section.
    if(this.option == 'add') return;
    this.goToSection(tabs[(to + tabs.length) % tabs.length]);
  }

  get clientName(): string {
    const found = (this.costumers || []).find(c => String(c.id) === String(this.ticket.idCliente));
    return found ? found.nombre : this.ticket.cliente;
  }

  // On the phone the actions of the order are in a menu.
  toggleMenu(){
    this.menuOpen = !this.menuOpen;
    if(this.menuOpen) this.focusSoon('.ord-menu > *');
  }

  menuKey(event: KeyboardEvent){
    if(event.key !== 'Escape' || !this.menuOpen) return;
    // Only the menu closes, not the window.
    event.preventDefault();
    event.stopPropagation();
    this.menuOpen = false;
    this.focusSoon('.ord-more');
  }

  menuChosen(){
    if(!this.menuOpen) return;
    this.menuOpen = false;
    this.focusSoon('.ord-more');
  }

  menuLeft(event: FocusEvent){
    const next = event.relatedTarget as Node | null;
    const menu = event.currentTarget as Node;
    // A press on something that takes no focus gives it to the window, which is around the menu: that is the click's business.
    if(next && !menu.contains(next) && !next.contains(menu)) this.menuOpen = false;
  }

  @HostListener('document:click', ['$event'])
  outsideMenu(event: Event){
    if(!(event.target as HTMLElement).closest?.('.ord-actions')) this.menuOpen = false;
  }

  // A device was added or taken out, and the button pressed may be gone: the focus goes to where devices are added, or to the section.
  deviceRowDone(){
    setTimeout(() => {
      const add = this.host.nativeElement.querySelector<HTMLElement>('.ord-add:not([hidden])');
      (add && !add.closest('[hidden]') ? add : this.window('#li_activity'))?.focus();
    });
  }

  private focusSoon(selector: string){
    setTimeout(() => this.window(selector)?.focus());
  }

  // How many things unsaved() finds, for the note at the foot of the window.
  get unsavedCount(): number {
    if(!this.unsaved()) return 0;
    const count = (things: unknown[]) => things.filter(Boolean).length;
    const rows = count([this.writingDevice, this.writingCostumer]);
    if(this.option == 'add'){
      return rows + this.devices.length + count(['idCliente', 'tipoSolicitud', 'tipoServicio', 'descripcion'].map(n => this.written(this.ticket, [n])))
        + count([Number(this.ticket.idUsuario) > 0]);
    }
    return rows + count(this.watched.map(n => this.changed(n) || this.halfWritten(n)))
      + count([this.unsentDevices, this.writingTrace, this.writingPart, this.editingPart, this.editingDevice]);
  }

  // Who can edit or remove a saved device from the window.
  get deviceActions(): boolean {
    if(this.mode == 'pending') return true;
    if(this.mode == 'inbox') return this.service.getLevel(this.service.getUser().acceso) > 1;
    return this.mode == 'all' && this.option == 'edit';
  }

  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.stopWatching();
    this.interrupt();
    this.address.unsubscribe();
    // A window left open would leave its dimmed background over the next screen.
    this.leaving = true;
    this.host.nativeElement.querySelectorAll<HTMLElement>('.modal').forEach(hideModal);
    closeHub(this.hubConnection);
  }

  ngOnInit() {
    this.address = this.single ? new Subscription() : followQuery(this.activatedRoute, this.router, ['q'], ([q]) => this.search = q || '');
    if(this.single){
      // The address is the one of the other screen. The window opens when the orders arrive.
      this.pendingOrder = this.single.number;
    // Only the full list and the inbox open an order from the address.
    }else if(this.mode == 'all' || this.mode == 'inbox'){
      this.address.add(followQuery(this.activatedRoute, this.router, ['orden'], ([orden]) => {
        this.pendingOrder = orden;
        // The address stopped asking for the order (the browser went back): the window it opened closes.
        if(orden === null && this.openedByLink){
          this.openedByLink = false;
          hideModal(this.orderWindow());
        }
        this.openPendingOrder();
      }));
    }
    this.hubConnection = new signalR.HubConnectionBuilder()
    .withUrl(this.service.baseUrl+'hub', { accessTokenFactory: () => this.service.getToken() })
    //.withUrl('/hub'//this.service.baseUrl+'/hub'
    // ,{
    //   skipNegotiation: true,
    //   transport: signalR.HttpTransportType.WebSockets, // | signalR.HttpTransportType.LongPolling
    // })
    // .configureLogging(signalR.LogLevel.Debug)
    .build();

    this.hubConnection.on('refresh', (component, idEmpresa,idUsuario,idOther) => {
      // console.log(`component: ${component} | idEmpresa: ${idEmpresa} | idUsuario: ${idUsuario} | idOther: ${idOther}`)
      // debugger
      if( (component=='ticket' && idEmpresa == this.service.getUser().idEmpresa) || this.service.getUser().acceso ==this.service.roles.root ){
        
        /* */
        // this.service.isLoading = true;
        this.service.get('Ticket/'+ this.service.getUser().id + '/' + (this.mode == 'inbox' ? 'unique' : '*'))
          .subscribe(res=>{
            this.tickets = this.listed(res);
            var id = this.ticket.id===null?0:this.ticket.id;
            if((this.mode != 'inbox' || idUsuario >0) &&  id== idOther){
              
              // What is being typed in the description or in a date is not lost because somebody else saved something.
              const typed = ['descripcion', ...this.dateFields].filter(n => this.changed(n)).map(n => [n, this.ticket[n]]);
              this.ticket = this.tickets.filter(c=>c.id==idOther)[0];
              // console.log(this.ticket)
              if(this.ticket === undefined && this.mode != 'all'){
                this.ticket = {};
                // debugger;
                var modal = document.getElementById('modal-default');
                document.getElementById('btnClose').click();
              }else{
                this.fillModal('edit',this.ticket,false);
                if(this.ticket) typed.forEach(([name, value]) => this.ticket[name] = value);
              }
              // debugger
              // var element = document.getElementById('divScroll');
              // element.scrollTop = element.scrollHeight + 60;
            }

            this.service.isLoading = false;
          },error => {
            this.service.handleHttpError(error);
            this.service.isLoading = false;
          });
        /* */

      }
      
      // Only the screen that creates orders keeps its list of customers up to date.
      if( this.mode == 'all' && component=='costumer' && idEmpresa == this.service.getUser().idEmpresa ){
        this.service.get('Costumer/'+ this.service.getUser().id + '/' + '*')
          .subscribe(res=>{
            this.costumers = res;
            this.service.isLoading = false;
          },error => {
            this.service.handleHttpError(error);
            this.service.isLoading = false;
          });
      }

      if( component=='session' && idEmpresa == this.service.getUser().idEmpresa && idUsuario == this.service.getUser().id  ){
        if(idOther == 0 ){
          alert(this.service.messages.userDisabled);
          this.service.closeSession();
        }
      }
    })

    this.hubConnection.start().catch(err => console.error(err.toString()));
  }

  // The window is drawn by hd-dialog: it is there, with its order, once the view is up to date.
  private showOrderWindow(){
    this.changes.detectChanges();
    showModal(this.orderWindow());
  }

  private orderWindow(): HTMLElement {
    return this.host.nativeElement.querySelector<HTMLElement>('#modal-default');
  }

  // Waits for the list: what the person can see is what the server sent for their role.
  private openPendingOrder(){
    if(this.pendingOrder === null || !this.tickets) return;
    const wanted = this.pendingOrder.trim();
    this.pendingOrder = null;
    // Already in the window: opening it again would drop what is half written.
    if(this.orderOpen && this.option == 'edit' && String(this.ticket.noSecuencia) === wanted && isModalOpen(this.orderWindow())){
      this.openedByLink = true;
      return;
    }
    const found = this.tickets.filter(t => String(t.noSecuencia) === wanted)[0];
    if(found){
      this.fillModal('edit', found);
      this.showOrderWindow();
      this.openedByLink = true;
    }else{
      this.service.notify(this.service.messages.titleOrderNotFound, this.service.messages.orderNotFound, 'warning');
      // With the window of another order open, closing it takes the number out of the address.
      if(this.orderWindow().classList.contains('in')) hideModal(this.orderWindow());
      else this.orderClosed();
    }
  }

  // The order window was closed: the address no longer says which order is open.
  orderClosed(){
    this.menuOpen = false;
    this.interrupt();
    if(this.leaving) return;
    this.openedByLink = false;
    this.orderOpen = false;
    this.board?.windowClosed();
    if(!this.pending.busy) this.drop();
    if(this.single){ this.leaveSingle(); return; }
    const address = this.router.parseUrl(this.router.url);
    if(!('orden' in address.queryParams)) return;
    const { orden, ...others } = address.queryParams;
    address.queryParams = others;
    this.router.navigateByUrl(address, { replaceUrl: true });
  }

  // The screen that asked for the window takes it away once what it was saving has been told to the others (sendNotice).
  private leaveSingle(){
    this.pending.settled().then(() => this.single.closed());
  }

  // What the server has of the order in the window. The form writes on the order as soon as something is chosen, so this is what
  // it goes back to when the change is not saved, and what tells whether something in it is not saved.
  private savedOrder: any = null;

  private keepSaved(){
    this.savedOrder = { id: this.ticket.id };
    Object.keys(this.ticketForm.controls).forEach(name => this.savedOrder[name] = this.ticket[name]);
  }

  // ---- What is not saved ----
  // In an order that exists every field is sent when it changes (putTicket), and one the server refuses goes back to what it was. So what can be
  // left behind is: a field that was still being typed or chosen, and what waits for its own button (an activity, a device or a part).
  // An order or a customer being created is not on the server until "Crear".
  private orderOpen = false;
  private unsentDevices: any[] = null;
  private readonly dateFields = ['fechaInicio', 'fechaTermino'];
  private readonly watched = ['idCliente', 'tipoServicio', 'descripcion', 'estado', ...this.dateFields];

  @ViewChild(TicketPartsComponent) private partsTab: TicketPartsComponent;
  // Not on Completadas, which only shows devices.
  @ViewChild(TicketItemDialogsComponent) private itemDialogs: TicketItemDialogsComponent;

  private openWork(): OpenWork {
    return {
      name: () => this.board?.sending ?? (this.option == 'add' ? 'la orden nueva' : 'la orden No. ' + this.ticket.noSecuencia),
      unsaved: () => this.unsaved(),
      save: () => this.saveAll(),
      drop: () => this.drop(),
      keeps: to => this.keeps(to),
      interrupt: () => this.interrupt(),
      address: () => !this.single && this.orderOpen && this.option == 'edit' && (this.mode == 'all' || this.mode == 'inbox')
        ? this.path(this.router.url) + '?orden=' + this.ticket.noSecuencia : null
    };
  }

  // Takes back what is being asked about the order: what had been chosen for it goes back to what the server has.
  private interrupt(){
    if(this.savedOrder && this.savedOrder.id === this.ticket?.id) this.asking.forEach(name => this.ticket[name] = this.savedOrder[name]);
    this.asking = [];
    this.dialogs.withdraw(this);
    this.itemDialogs?.withdraw();
  }

  // Goes on with the answer to a question about the order in the window. `fields` are what was just chosen for it.
  private async afterAsking<T>(fields: string[], question: Promise<T | null | undefined>, then: (answer: T | null) => void){
    const order = this.ticket;
    const chosen = fields.map(name => [name, order[name]] as const);
    this.asking = fields;
    const answer = await question;
    // Taken back: nothing is done.
    if(answer === undefined || this.ticket?.id !== order.id) return;
    this.asking = [];
    // A notice may have put a newer copy of the order in the window while the question was open.
    chosen.forEach(([name, value]) => this.ticket[name] = value);
    then(answer);
  }

  private confirmChange(fields: string[], title: string, message: string, action: string, then: (yes: boolean) => void){
    return this.afterAsking(fields, this.dialogs.confirm({ title, message, action, owner: this }), answer => then(answer === true));
  }

  private path(url: string): string { return url.split('?')[0]; }

  // Going there leaves the window as it is: the same screen, asking for the same order (or for none, if it was not opened by a link).
  private keeps(to: string): boolean {
    if(this.path(to) !== this.path(this.router.url)) return false;
    const wanted = this.router.parseUrl(to).queryParamMap.get('orden');
    if(wanted === null) return !this.openedByLink;
    return this.option == 'edit' && String(this.ticket.noSecuencia) === wanted.trim();
  }

  private changed(name: string): boolean {
    if(!this.savedOrder || this.option != 'edit' || this.savedOrder.id !== this.ticket.id) return false;
    const now = String(this.ticket[name] ?? '');
    // "NOCHANGEPLEASE" is not a state: it is how the screen asks for the order again.
    if(name == 'estado' && !this.service.getStatuses().some(x => x.value == now)) return false;
    return now !== String(this.savedOrder[name] ?? '');
  }

  private written(item: any, names: string[]): boolean {
    return !!item && names.some(name => !this.service.isNullorEmpty(item[name]) && String(item[name]).trim() !== '');
  }

  private readonly partFields = ['cantidad', 'noSerial', 'descripcion'];

  // The window of a device, open with something changed in it.
  // (Compared here, not asked to the window: it receives the device after this screen has counted what is not saved.)
  private get deviceWindowChanged(): boolean {
    return isModalOpen(this.window('#modalclient5'))
      && this.deviceFields.some(name => String(this.deviceToEdit[name] ?? '') !== String(this.deviceGiven[name] ?? ''));
  }
  private get writingDevice(): boolean { return this.deviceAdding && this.deviceWindowChanged; }
  private get writingPart(): boolean { return this.addPart && this.written(this.part, this.partFields); }
  private get writingTrace(): boolean { return !this.service.validateTrim(this.trace.texto); }
  private get writingCostumer(): boolean {
    return isModalOpen(this.window('#modalclient2')) && this.written(this.costumer, Object.keys(this.costumerForm.controls).filter(n => n != 'idEmpresa'));
  }

  private window(id: string): HTMLElement { return this.host.nativeElement.querySelector<HTMLElement>(id); }

  private get editingPart(): boolean {
    return !!this.partEditing && this.partFields.some(name => String(this.partEditing[name] ?? '') !== String(this.partBefore[name] ?? ''));
  }
  private get editingDevice(): boolean { return !this.deviceAdding && this.deviceWindowChanged; }

  // ---- The start and end dates ----
  // Chrome fires "change" on a date field at every key once the value is a valid date (typing 2026 goes through 0002, 0020 and 0202),
  // so a date typed with the keyboard is sent when the person is done with it: Enter, or leaving the field. One chosen in the calendar
  // arrives complete, with no keys before it, and is sent at once.
  typingDate = false;
  private dateToSend = false;

  dateKey(name: string, event: KeyboardEvent){
    if(event.key === 'Enter') this.finishDate(name, event.target as HTMLInputElement);
    else if(/^(\d|ArrowUp|ArrowDown|Backspace|Delete)$/.test(event.key)) this.typingDate = true;
  }

  dateChanged(name: string, field: EventTarget){
    const input = field as HTMLInputElement;
    this.dateToSend = true;
    if(!this.typingDate && !input.validity.badInput && !this.absurdDate(input.value)) this.sendDate(name);
  }

  dateLeft(name: string, field: EventTarget){
    // The window of the browser lost the focus, not the field: the person has not finished.
    if(document.activeElement === field) return;
    this.finishDate(name, field as HTMLInputElement);
  }

  private finishDate(name: string, input: HTMLInputElement){
    this.typingDate = false;
    if(!this.orderOpen) return;
    const incomplete = input.validity.badInput;
    if(!incomplete && !this.absurdDate(input.value)){
      if(this.dateToSend) this.sendDate(name);
      return;
    }
    // Half written, or with a year nobody means: it is not sent, and the field shows again what is saved.
    this.dateToSend = false;
    this.ticket[name] = this.savedOrder?.[name] ?? null;
    input.value = this.ticket[name] ?? '';
    this.service.notify(this.service.messages.titleDateNotApplied,
      incomplete ? this.service.messages.incompleteDate : this.service.messages.invalidDateYear, 'warning');
  }

  private sendDate(name: string){
    this.dateToSend = false;
    if(this.changed(name)) this.edit();
  }

  private absurdDate(value: string): boolean {
    const year = Number(value.split('-')[0]);
    return value !== '' && (year < 1900 || year > 2100);
  }

  private halfWritten(name: string): boolean {
    return !!this.host.nativeElement.querySelector<HTMLInputElement>('#modal-default input[type=date][formcontrolname=' + name + ']')?.validity.badInput;
  }

  private get halfWrittenDate(): boolean {
    return this.dateFields.some(name => this.halfWritten(name));
  }

  private unsaved(): boolean {
    if(!this.orderOpen) return false;
    if(this.writingDevice || this.writingCostumer) return true;
    if(this.option == 'add') return this.devices.length > 0 || this.written(this.ticket, ['idCliente', 'tipoSolicitud', 'tipoServicio', 'descripcion']) || Number(this.ticket.idUsuario) > 0;
    return this.watched.some(name => this.changed(name)) || !!this.unsentDevices
      || this.writingTrace || this.writingPart || this.editingPart || this.editingDevice || this.halfWrittenDate;
  }

  // Saves everything that is pending with the same calls the buttons of the window make, one after the other. It stops at the first one that fails.
  private async saveAll(): Promise<boolean> {
    const sent = (action: () => unknown) => this.pending.sent(action);

    // Sending it would empty the date.
    if(this.halfWrittenDate){
      this.service.notify(this.service.messages.titleDateNotApplied, this.service.messages.incompleteDate, 'warning');
      return false;
    }
    if(this.writingCostumer){
      if(this.costumerForm.invalid){
        this.costumerForm.markAllAsTouched();
        this.service.notify(this.service.messages.titleRequiredFields, this.service.messages.fillRequiredFields, 'warning');
        return false;
      }
      if(!await sent(() => this.addClient())) return false;
    }

    if(this.option == 'add'){
      // The device being added goes with the order.
      if(this.writingDevice && this.addDeviceList(this.deviceToEdit) === false) return false;
      if(!await sent(() => this.add())) return false;
    }
    if(this.unsentDevices){
      this.devices = this.unsentDevices;
      if(!await sent(() => this.addDevices(this.ticket.id))) return false;
    }
    // Before the order: it cannot be completed without an activity.
    if(this.writingTrace && !await sent(() => this.addTrace())) return false;
    if(this.writingDevice && !await sent(() => this.addDeviceOne(this.deviceToEdit))) return false;
    if(this.writingPart && !await sent(() => this.partsTab.onSave())) return false;
    if(this.editingPart && !await sent(() => this.editPartUsed(this.partEditing))) return false;
    if(this.editingDevice && !await sent(() => this.editDevice(this.deviceToEdit))) return false;
    if(this.watched.some(name => this.changed(name))){
      const estado = this.ticket.estado;
      if(!await sent(() => this.putTicket(this.changed('estado') ? 'ESTADO' : 'EDITAR'))) return false;
      // The state could not be changed (an order without a technician, for example): the order went back and nothing was saved.
      if(this.ticket.estado !== estado) return false;
    }
    return !this.unsaved();
  }

  // Forgets what is not saved. The order is an object of the list, so its fields go back to what the server has.
  private drop(){
    if(this.option == 'edit' && this.savedOrder && this.savedOrder.id === this.ticket.id) Object.assign(this.ticket, this.savedOrder);
    if(this.option == 'add') this.ticket = {};
    this.clearRows();
    this.costumer = {};
  }

  private clearRows(){
    this.trace = {};
    this.closeDeviceWindow();
    this.closePartForms();
    this.unsentDevices = null;
    this.typingDate = false;
    this.dateToSend = false;
  }

  fillModal(option='add',object,doProcess=true){
    // Opening the window starts on the General tab; a refresh of the open window (doProcess false) keeps the tab the person is on.
    // The refresh also keeps the rows and the activity that are being written.
    if (doProcess) {
      this.section = 'activity';
      this.menuOpen = false;
      this.scrollToTop();
      this.clearRows();
      this.orderOpen = true;
    }
    this.option = option;
    this.ticket = object;

    if(option=='add'){
      this.ticket.idEmpresa = this.service.getUser().idEmpresa;
      // this.ticket.tipoSolicitud = this.service.getStatuses()[0].value;
      this.ticket.tipoSolicitud= '';
      this.ticket.tipoServicio = '';
      this.ticket.idCliente = '';
      this.ticket.idUsuario = '0';
      this.ticket.estado = this.service.getStatuses()[0].value;
      this.ticket.fechaCreacion= new Date();
      this.devices = [];
      this.parts = [];
      // debugger;
      // var element  = document.getElementById('timeline')
      // element.classList.remove("active")
      // document.getElementById("li_timeline").classList.remove('active')

      // var element  = document.getElementById('settings')
      // element.classList.remove("active")
      // document.getElementById("li_settings").classList.remove('active')

      // var element  = document.getElementById('activity')
      // element.classList.add("active")
      // document.getElementById("li_activity").classList.remove('active')
      // document.getElementById("li_activity").classList.add('active')
    }
    else{
    
        if(this.ticket.fechaInicio!=null)this.ticket.fechaInicio = dateOnly(this.ticket.fechaInicio);
        if(this.ticket.fechaTermino!=null)this.ticket.fechaTermino = dateOnly(this.ticket.fechaTermino);
        this.keepSaved();
      
    }

    if(this.option == 'edit'){
      this.getDevices(this.ticket.id);
      this.getParts(this.ticket.id,this.service.getUser().idEmpresa);
      this.getTraces(this.ticket.id,this.ticket.idEmpresa);
      this.getUsersAP(this.service.getUser().id,"JUST NAME");
    } 
    // console.log(this.ticket);
    // console.log(this.option);
    this.getCostumers(this.service.getUser().id,'*')
    this.getUsers(this.service.getUser().id,'*')
  }

  getCostumers(id,option){
    this.service.isLoading = true;
    this.service.get('Costumer/'+ id + '/' + option)
      .subscribe(res=>{
        this.costumers = res;
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  getUsers(id,option){
    this.service.isLoading = true;
    this.service.get('User/'+ id + '/' + option)
      .subscribe(res=>{
        this.users = res;
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  i=0;
  // The window of a device was confirmed to add it.
  addNewDevice(item){
    return this.option == 'add' ? this.addDeviceList(item) : this.addDeviceOne(item);
  }

  // While an order is being created (option 'add', which only the 'all' screen does) its devices are kept with it, and go once it exists.
  addDeviceList(item){
    if(this.option != 'add' && this.ticket.tipoSolicitud ==this.service.requestTypes.onSite){
      return this.addDeviceOne(item);
    }
    if(!this.deviceAccepted(item)) return false;
    item.id =  this.i++;
    item.idEmpresa = this.service.getUser().idEmpresa;
    item.idSolicitud = 0;
    this.devices.push(item)
    this.deviceTaken(item);
  }

  // The window already asks for this and says it under each field; nothing incomplete or too long is taken by any other way either.
  private deviceAccepted(item): boolean {
    const names = this.deviceFields;
    const missing = names.some(name => this.service.validateTrim(item[name]));
    const tooLong = !missing && names.slice(1).some(name => item[name].length > (name == 'fallaReportada' ? 80 : 50));
    if(!missing && !tooLong) return true;
    this.itemDialogs?.deviceEdit.group.markAllAsTouched();
    this.service.notify(this.service.messages.titleRequiredFields,
      missing ? this.service.messages.deviceDataRequired : this.service.messages.deviceDataTooLong, 'info');
    return false;
  }

  // The device was taken: its window closes without asking, unless it already shows something else.
  private deviceTaken(item){
    const added = this.deviceAdding;
    if(this.deviceToEdit === item) this.closeDeviceWindow();
    // After an edit the focus is already back on the button of the device.
    if(added) this.deviceRowDone();
  }

  private closeDeviceWindow(){
    hideModal(this.window('#modalclient5'));
  }

  deviceWindowClosed(){
    this.itemDialogs?.withdraw();
    this.deviceAdding = false;
  }

  removeDeviceList(item){
    // var index = this.devices.filter(x=>x.id==item.id)[0];
    var array = this.devices.indexOf(item)
    this.devices.splice(array,1)

    // console.log( this.devices )
  }

  // The tickets this screen lists.
  private listed(tickets){
    return listedOrders(tickets, this.mode, this.service, this.requestType);
  }

  setView(view: OrdersView){
    this.view = view;
    saveOrdersView(this.service.getUser().id, view);
  }

  // A card of the board saved a change: the list takes it at once and the other screens are told.
  readonly cardSaved = (id: number, changes: object) => {
    // A new object: the one the window of the order may still hold is left as it was.
    const order = { ...this.tickets.find(t => t.id === id), ...changes };
    this.tickets = this.tickets.map(t => t.id === id ? order : t);
    sendNotice(this.hubConnection, 'ticket', order.idEmpresa, order.idUsuario, order.id);
  };

  getTickets(id,option){
    this.service.isLoading = true;
    this.loadFailed = false;
    this.service.get('Ticket/'+ id + '/' + option)
      .subscribe(res=>{
        this.tickets = this.listed(res);
        // console.log(  this.tickets )
        this.tickets.forEach(element => {
          if(element.horaInicio != null)element.horaInicio = element.horaInicio; //this.service.fillZeroWithNumber(element.horaInicio/*.value.hours*/) + ":" + this.service.fillZeroWithNumber(element.horaInicio.value.minutes) + ":" + this.service.fillZeroWithNumber(element.horaInicio.value.seconds); 
          if(element.horaTermino != null)element.horaTermino = element.horaTermino; //this.service.fillZeroWithNumber(element.horaTermino/*.value.hours*/) + ":" + this.service.fillZeroWithNumber(element.horaTermino.value.minutes) + ":" + this.service.fillZeroWithNumber(element.horaTermino.value.seconds); 
        });
        this.service.isLoading = false;
        this.openPendingOrder();
        if(this.createAsked){
          this.createAsked = false;
          this.fillModal('add',{});
          this.showOrderWindow();
        }
      },error => {
        this.loadFailed = true;
        this.service.handleHttpError(error);
        this.service.isLoading = false;
        if(this.single) this.leaveSingle();
      });
  }

  add(){
    // The customer, the type of request and the type of service are required (the form says so); the state is always set.
    if(this.ticketForm.invalid || this.service.validate(this.ticket.estado)){
      this.ticketForm.markAllAsTouched();
      this.service.notify(this.service.messages.titleRequiredFields,this.service.messages.completeMinimumOrderData,'warning');
      return false;
    }
    if(this.ticket.tipoSolicitud == this.service.requestTypes.onSite && this.service.validate(this.ticket.descripcion)){
      this.service.notify(this.service.messages.titleRequiredFields,this.service.messages.enterReportedFailure,'warning');
      return false;
    }

    if(this.service.getLevel(this.service.getUser().acceso) <= 1){
      this.service.notify(this.service.messages.titleAccessDenied,'','error');
      return false;
    }

    if(this.devices.length == 0 && this.ticket.tipoSolicitud ==this.service.requestTypes.workshop){
      this.service.notify(this.service.messages.mustHaveDevice,'','warning');
      return false;
    }
    this.ticket.idUsuario = parseInt(this.ticket.idUsuario);
    // console.log('--TICKET REQUEST--')
    // console.log(this.ticket)
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('Ticket', this.ticket))
      .subscribe(res=>{
      // console.log( res )
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        this.option = 'edit';
        var idSolicitud = res.data.id;
        if(this.devices.length > 0)this.addDevices(idSolicitud);
        sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,0)
        this.ticket.id = res.data.id;
        this.ticket.noSecuencia = res.data.noSecuencia;
        this.ticket.fechaCreacion = dateOnly(res.data.fechaCreacion);
        this.ticket.fechaInicio = res.data.fechaInicio;
        this.ticket.fechaTermino = res.data.fechaTermino;
        this.ticket.horaTermino = res.data.horaTermino;
        this.keepSaved();
        this.service.notify('No:'+ this.ticket.noSecuencia,'','success')
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  addDevices(idSolicitud){
    if(this.devices.length == 0){
      this.service.notify(this.service.messages.mustHaveDevice,'','warning');
      return false;
    }
    this.service.isLoading = true;
    var temp = this.devices;
    // Until the server answers they are not saved, even if the order already is.
    this.unsentDevices = this.devices;
    this.devices.forEach(element => {
      element.idSolicitud = idSolicitud;
    });
    // console.log('devices')
    // console.log(this.devices)
     this.pending.saving<any>(this.service.post('Device/PostArray', this.devices))
      .subscribe(res=>{
      // console.log( res )
      
      if(res.code=="1") {
        // console.log('devices saved')
        

        this.unsentDevices = null;
        // The devices of a new order are already in the list; nothing to ask for.
      }else{
        this.devices = temp;
        this.service.notify(res.title,res.message,res.icon);
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  getDevices(id){
    this.service.isLoading = true;
    this.service.get('Device/'+ id)
      .subscribe(res=>{
        this.devices = res;
        // console.log(  this.devices )
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  clearDevicesIf(){
    if(this.ticket.tipoSolicitud ==this.service.requestTypes.onSite)this.devices = [];
    this.ticket.descripcion = '';
  }

  getTraces(idSolicitud,idEmpresa){
    this.service.isLoading = true;
    this.service.get('Trace/'+ idSolicitud + '/' + idEmpresa)
      .subscribe(res=>{
        this.traces = res.data;
        // console.log(  this.traces )

        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  addTrace(){
    if(this.service.validateTrim( this.trace.texto )) return false;
    this.trace.idEmpresa = this.ticket.idEmpresa;
    this.trace.idUsuario = this.service.getUser().id;
    this.trace.idSolicitud = this.ticket.id;

    this.service.isLoading = true;
    this.pending.saving<any>(this.service.post('Trace', this.trace))
      .subscribe(res=>{
        if(this.mode == 'inbox' || this.mode == 'all'){
          // The inbox and the full list let the notice bring the activities back instead of asking for them.
          sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
        }else{
          this.getTraces(this.ticket.id,this.ticket.idEmpresa)
        }
        this.trace = {};
        var element = document.getElementById('divScroll');
        element.scrollTop = (this.mode == 'inbox' || this.mode == 'all') ? element.scrollHeight + 60 : 500;

        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  // The state of an order as the badge of the design shows it.
  badge(item: any): { tone: HdTone, label: string } {
    return orderBadge(item, this.service);
  }

  // Four steps: open, in progress, completed, approved.
  progress(item: any): number {
    const s = this.service.ticketStatuses;
    if (item.estado == s.completed && item.aprobadoPor != null) { return 100; }
    if (item.estado == s.completed) { return 75; }
    if (item.estado == s.inProgress) { return 50; }
    return 25;
  }

  putTrace(trace,value){
    if(value=="visibleAlCliente"){
      const show = !trace.visibleAlCliente;
      this.service.isLoading = true;
      this.pending.saving<any>(this.service.post('Trace/Visible/'+trace.id+'/'+show))
        .subscribe(res=>{
          trace.visibleAlCliente = show;
          this.service.isLoading = false;
        },error => {
          this.service.handleHttpError(error);
          this.service.isLoading = false;
        });
      return;
    }
    switch (value) {
      case "favorito":
        trace.favorito = !trace.favorito;
        break;
      case "etiquetado":
        trace.etiquetado = !trace.etiquetado;
        break;
      default:
        break;
    }
    this.service.isLoading = true;
    this.pending.saving<any>(this.service.post('Trace/Put', trace))
      .subscribe(res=>{
        // this.getTraces(this.ticket.id,this.ticket.idEmpresa)
        sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)

        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  // The customer follows the order from a link; it can be sent by e-mail or copied to give it another way.
  sendTracking(){
    this.service.isLoading = true;
    this.service.post('Tracking/Email/'+this.ticket.id)
      .subscribe(res=>{
        this.service.isLoading = false;
        if(res.code=='5'){
          this.service.notify(res.title,res.message,res.icon);
        }else{
          this.service.notify('Enviado','Se envió el enlace de seguimiento al correo del cliente.','success');
        }
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  copyTrackingLink(){
    this.service.isLoading = true;
    this.service.post('Tracking/Link/'+this.ticket.id)
      .subscribe(res=>{
        this.service.isLoading = false;
        const url = res.data.url;
        const done = () => this.service.notify('Enlace copiado','Compártalo con el cliente: '+url,'success');
        if(navigator.clipboard){
          navigator.clipboard.writeText(url).then(done,()=>this.service.notify('Enlace de seguimiento',url,'info'));
        }else{
          this.service.notify('Enlace de seguimiento',url,'info');
        }
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  // Saves the order. A change of state or of technician and the approval are asked first: then it returns the promise of the question.
  putTicket(value){
    var option =value.toUpperCase();
    const number = this.ticket.noSecuencia;
    const unchanged = "NOCHANGEPLEASE";

    if(option =='ESTADO'){
      var variable = this.ticket.estado.toUpperCase();
      if(this.ticket.idUsuario == '0'){
        alert(this.service.messages.ticketWithoutTechnician);
        variable = '';
      }
      switch (variable) {
        case this.service.ticketStatuses.open.toUpperCase():
          return this.confirmChange(['estado'], 'Reabrir la orden No. ' + number, this.service.messages.confirmReopenTicket, 'Reabrir orden',
            yes => this.sendOrder(yes ? option : unchanged));
        case this.service.ticketStatuses.inProgress.toUpperCase():
        case this.service.ticketStatuses.completed.toUpperCase():
          break;
        default:
          option = unchanged;
          break;
      }
    }else if(option =='USUARIO'){
      // A new order (no number yet) is not assigned until it is created.
      if(!number){
        return false;
      }
      return this.confirmChange(['idUsuario'], 'Asignar la orden No. ' + number, this.service.messages.confirmAssignTicket, 'Asignar orden',
        yes => this.sendOrder(yes ? option : unchanged));
    }else if(option =='APROBAR'){
      return this.confirmChange([], 'Completar la orden No. ' + number, this.service.messages.confirmCompleteTicket, 'Confirmar completado', yes => {
        if(yes) this.ticket.aprobadoPor = this.service.getUser().id;
        this.sendOrder(yes ? option : unchanged);
      });
    }else if(option !='EDITAR'){
      this.service.notify(this.service.messages.optionRequired,'','error');
      option = unchanged;
    }
    this.sendOrder(option);
  }

  private sendOrder(option: string){
    const order = this.ticket;
    const saved = this.savedOrder;
    this.service.isLoading = true;
    this.pending.saving<any>(this.service.post('Ticket/EDIT/'+option, this.ticket))
      .subscribe(res=>{
        // console.log(res.data)

        if(res.code == '5'){
          this.service.notify(res.title,res.message,res.icon);
        }
         
        // this.getTickets(this.service.getUser().id,"*")
        sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
        // debugger;
        var item = res.data;
        // Nothing was saved: the server gives back what it was sent.
        if(res.code == '5' || option == 'NOCHANGEPLEASE') Object.assign(item, saved);
        
        if(item.horaInicio !=null)item.horaInicio = item.horaInicio.split('.')[0];
        if(item.horaTermino !=null)item.horaTermino = item.horaTermino.split('.')[0];          
                
        this.fillModal('edit',item,false)
        // this.getDevices(this.ticket.id,this.service.getUser().idEmpresa);
        // this.getTraces(this.ticket.id,this.ticket.idEmpresa)
        

        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        Object.assign(order, saved);
        // A notice may have put a newer copy of the same order in the window while it was being saved, with what was typed still on it.
        if(this.ticket !== order && this.ticket?.id === order.id) Object.assign(this.ticket, this.savedOrder);
        // The window was closed while it was being saved: what was half written in it goes too.
        if(!this.orderOpen) this.drop();
        this.service.isLoading = false;
      });
  }
      // to Check!
  //   parseDate(dateString: string): any {
  //     if (dateString) {// new Date().toISOString().split('T')[0];
  //         return new Date( dateString ).toISOString().split('T')[0];
  //     }
  //     return null;
  // }

  edit(){
    this.putTicket('EDITAR')
  }

  editAsAdministrator(){
    var todo='EDITAR';
    if(this.option =='edit' && this.ticket.estado.toUpperCase() == this.service.ticketStatuses.completed.toUpperCase()){
      this.service.notify(this.service.messages.titleClosedOrder,this.service.messages.closedOrderAdjustment, 'warning');
      this.ticket.estado = "NOCHANGEPLEASE";
      todo = 'ESTADO';
    }else if(this.option =='edit'){
      if( !(this.service.getLevel(this.service.getUser().acceso)>1) ){
        this.service.notify(this.service.messages.titleAdjustmentNotApplied,this.service.messages.noAdminPermissionToAdjust, 'error');
        this.ticket.estado = "NOCHANGEPLEASE";
        todo = 'ESTADO';
      }
  
      this.putTicket(todo);
    }
  }

  aprobar(){
    this.putTicket('APROBAR')
  }

  setEstatus(){
    if(this.ticket.estado.toUpperCase() == this.service.ticketStatuses.completed.toUpperCase() && this.traces.length == 0){
      this.service.notify(this.service.messages.titleRequiredActivities,this.service.messages.activityRequired,'warning');
      this.ticket.estado = "NOCHANGEPLEASE";
      this.putTicket('ESTADO');
      this.goToSection('timeline');
    } else if(this.ticket.estado.toUpperCase() == this.service.ticketStatuses.completed.toUpperCase()){
      this.afterAsking(['estado'], this.dialogs.choose<'yes' | 'no' | 'cancel'>({
        title: this.service.messages.usedPartsQuestion,
        message: this.service.messages.addPartQuestion,
        tone: 'question',
        owner: this,
        buttons: [
          { label: 'Cancelar', value: 'cancel', variant: 'ghost' },
          { label: this.service.messages.noOrderIsComplete, value: 'no', variant: 'secondary' },
          { label: this.service.messages.yes, value: 'yes', variant: 'primary', focus: true }
        ]
      }), answer => {
        // Only "No, ya está completo" completes the order; "Sí" goes to the parts, and anything else leaves it as it was.
        if(answer !== 'no') this.ticket.estado = "NOCHANGEPLEASE";
        if(answer === 'yes') this.goToSection('settings');
        this.putTicket('ESTADO');
      });
    }else{
      this.putTicket('ESTADO');
    }
  }

  getUsersAP(id,option){
    this.service.isLoading = true;
    this.service.get('User/'+ id + '/' + option)
      .subscribe(res=>{
        this.costumerAPs = res;

        // console.log( this.costumerAPs )
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  chooseClient(client){
    this.ticket.idCliente = String(client.id);
  }

  // A new customer starts from an empty form.
  newClient(){
    this.costumer = {};
  }

  addClient(){
    this.costumer.idEmpresa = this.service.getUser().idEmpresa;

    if(this.service.getLevel(this.service.getUser().acceso) <= 1){
      this.service.notify(this.service.messages.titleAccessDenied,'','error');
      return false;
    }
    this.service.isLoading = true;
     // The empty fields are not sent, as before.
     const body = Object.assign({}, this.costumer);
     Object.keys(body).forEach(k => { if(body[k] === '' || body[k] === null) delete body[k]; });
     this.pending.saving<any>(this.service.post('Costumer', body))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        sendNotice(this.hubConnection, 'costumer',this.costumer.idEmpresa,0,0);
        document.getElementById('btnCloseClient2').click();
        document.getElementById('btnCloseClient').click();

        this.ticket.idCliente = String(res.data.id);
        this.costumer = {};
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  getParts(id,option){
    this.service.isLoading = true;
    this.service.get('Part/'+ id + '/' + option)
      .subscribe(res=>{
        this.parts = res;
        // console.log(  this.parts )
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  addPartOne(part){
    if(part.cantidad <1 || this.service.isNullorEmpty(part.noSerial) || this.service.isNullorEmpty(part.descripcion)
    || this.service.isNullorEmpty(part.cantidad) ){
      this.service.notify(this.service.messages.titleRequiredFields,this.service.messages.fillRequiredFields,'warning');
      return false;
    }
    this.service.isLoading = true;
    part.idSolicitud = this.ticket.id;
    part.idEmpresa = this.ticket.idEmpresa;
    // console.log('devices')
    // console.log(this.devices)
     this.pending.saving<any>(this.service.post('Part', part))
      .subscribe(res=>{
      // console.log( res )
      
      if(res.code=="1") {
        // console.log('part saved')
        this.addPart = false;
        this.part = {};
        // this.getDevices(this.ticket.id,this.service.getUser().idEmpresa);
        sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      }else{
        this.parts = [];
        this.service.notify(res.title,res.message,res.icon);
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  // The devices on their way to the server: a second press does not send them twice.
  private sending = new WeakSet<object>();

  addDevicePostOne(device){
    this.sending.add(device);
    this.service.isLoading = true;
    // console.log('devices')
    // console.log(this.devices)
     this.pending.saving<any>(this.service.post('Device/PostOne', device))
      .subscribe(res=>{
      // console.log( res )
      this.sending.delete(device);
      if(res.code=="1") {
        // console.log('devices saved')
        // this.getDevices(this.ticket.id,this.service.getUser().idEmpresa);
        this.deviceTaken(device);
        sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      }else{
        // The window stays open, with what was typed, to try again.
        this.devices = [];
        this.service.notify(res.title,res.message,res.icon);
      }
      this.service.isLoading =false;
      },error => {
        this.sending.delete(device);
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  addDeviceOne(item){
    if(this.sending.has(item) || !this.deviceAccepted(item)) return false;
    item.id = 0;
    item.idEmpresa = this.service.getUser().idEmpresa;
    item.idSolicitud = Number(this.ticket.id);
    // this.devices.push(item)
    this.addDevicePostOne(item);
  }

  // The part of the question to remove it.
  parToEdit:any={};
  partChoosen(item){
    this.parToEdit = item;
  }

  // ---- The forms of the parts: the row to add one and the card being edited, one at a time ----
  // A copy is edited: the part of the list does not change until the server has taken it.
  partEditing:any=null;
  private partBefore:any=null;

  startPart(){
    return this.openPartForm(() => { this.addPart = true; this.part = {}; });
  }

  startPartEdit(item){
    return this.openPartForm(() => { this.partBefore = { ...item }; this.partEditing = { ...item }; });
  }

  // Opening a form closes the other one; it asks first when something was typed in it.
  private openPartForm(open: () => void){
    const go = () => { this.closePartForms(); open(); this.changes.markForCheck(); };
    if(!this.writingPart && !this.editingPart){ go(); return; }
    const order = this.ticket.id;
    return askToDiscard(this.dialogs, 'la parte', this).then(yes => { if(yes && this.ticket.id === order) go(); });
  }

  private closePartForms(){
    this.addPart = false;
    this.part = {};
    this.partEditing = null;
  }

  editPartUsed(part){
    if(this.sending.has(part)) return false;
    if(part.cantidad <1 || this.service.isNullorEmpty(part.noSerial) || this.service.isNullorEmpty(part.descripcion)
    || this.service.isNullorEmpty(part.cantidad) ){
      this.service.notify(this.service.messages.titleRequiredFields,this.service.messages.fillRequiredFields,'warning');
      return false;
    }
    this.sending.add(part);
    this.service.isLoading = true;
    
    this.pending.saving<any>(this.service.post('Part/Put', part))
    .subscribe(res=>{
    // console.log( res )
    this.sending.delete(part);
    if(res.code=="1") {
      // console.log('part edited')
      const listed = (this.parts || []).find(p => p.id === part.id);
      if(listed) Object.assign(listed, part);
      if(this.partEditing === part) this.partEditing = null;
      sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      this.service.notify(res.title,res.message,res.icon);
    }else{
      this.getParts(this.ticket.id,this.service.getUser().idEmpresa);
      this.service.notify(res.title,res.message,res.icon);
    }
    this.service.isLoading =false;
    },error => {
      this.sending.delete(part);
      this.service.handleHttpError(error);
      this.service.isLoading =false;
    });
  }

  deletePartUsed(part){
    // console.log(part);
    this.pending.saving<any>(this.service.post('Part/Delete/'+part.id))
    .subscribe(res=>{
    // console.log( res )
    
    if(res.code=="1") {
      // console.log('part deleted')
      // What is being typed about another part stays.
      if(this.partEditing?.id === part.id) this.partEditing = null;
      // this.getDevices(this.ticket.id,this.service.getUser().idEmpresa);
      sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      this.service.notify(res.title,res.message,res.icon);
    }else{
      this.getParts(this.ticket.id,this.service.getUser().idEmpresa);
      this.service.notify(res.title,res.message,res.icon);
    }
    this.service.isLoading =false;
    },error => {
      this.service.handleHttpError(error);
      this.service.isLoading =false;
    });
  }

  // The device of its window (to add or to edit it) or of the question to remove it.
  deviceToEdit:any={};
  deviceAdding=false;
  // The device as its window received it.
  private deviceGiven:any={};
  private readonly deviceFields = ['descripcion', 'fallaReportada', 'marca', 'modelo', 'noSerial'];

  newDevice(){
    this.deviceAdding = true;
    this.deviceToEdit = {};
    this.deviceGiven = {};
  }

  // A copy is edited: the device of the list does not change until the server has taken it.
  startDeviceEdit(item){
    this.deviceAdding = false;
    this.deviceToEdit = { ...item };
    this.deviceGiven = { ...item };
  }

  deviceChoosen(item){
    // console.log(item);
    this.deviceAdding = false;
    this.deviceToEdit = item;
    this.deviceGiven = { ...item };
  }

  deleteDevice(part){
    // console.log(part);
    this.pending.saving<any>(this.service.post('Device/Delete/'+part.id))
    .subscribe(res=>{
    // console.log( res )
    
    if(res.code=="1") {
      // console.log('device deleted')
      // this.getDevices(this.ticket.id,this.service.getUser().idEmpresa);
      sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      this.service.notify(res.title,res.message,res.icon);
    }else{
      this.getDevices(this.ticket.id);
      this.service.notify(res.title,res.message,res.icon);
    }
    this.service.isLoading =false;
    },error => {
      this.service.handleHttpError(error);
      this.service.isLoading =false;
    });
  }

  editDevice(part){
    if(this.sending.has(part) || !this.deviceAccepted(part)) return false;
    this.sending.add(part);
    this.service.isLoading = true;
    
    this.pending.saving<any>(this.service.post('Device/Put' + (this.mode == 'inbox' ? '/' : ''), part))
    .subscribe(res=>{
    // console.log( res )
    this.sending.delete(part);
    
    if(res.code=="1") {
      const listed = (this.devices || []).find(d => d.id === part.id);
      if(listed) Object.assign(listed, part);
      this.deviceTaken(part);
      sendNotice(this.hubConnection, 'ticket',this.ticket.idEmpresa,this.ticket.idUsuario,this.ticket.id===undefined?0:this.ticket.id)
      this.service.notify(res.title,res.message,res.icon);
    }else{
      this.getParts(this.ticket.id,this.service.getUser().idEmpresa);
      this.service.notify(res.title,res.message,res.icon);
    }
    this.service.isLoading =false;
    },error => {
      this.sending.delete(part);
      this.service.handleHttpError(error);
      this.service.isLoading =false;
    });
  }
}
