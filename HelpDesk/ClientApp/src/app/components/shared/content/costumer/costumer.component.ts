import { Component, OnDestroy, OnInit, ChangeDetectionStrategy, ElementRef, inject, ViewChild } from '@angular/core';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { LeaveQuestion } from '../../../../services/leave-question.service';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../../../services/api.service';
import { closeHub, sendNotice } from '../../../../services/hub-notices';
import { PendingWork } from '../../../../services/pending-work.service';
import { FormWork } from '../../../../services/form-work';
import { isModalOpen, showModal } from '../../../../ui/page-behaviors';
import { followQuery } from '../../../../services/follow-query';
import * as signalR from '@microsoft/signalr';
import { NgIf, NgFor } from '@angular/common';
import { FieldHintsDirective } from '../../field-hints.directive';
import { HdAlertComponent } from '../../../../ui/hd-alert.component';
import { BroughtInSightDirective, FieldInSightDirective } from '../../field-in-sight.directive';
import { FilterPipe } from '../../../../pipes/filter.pipe';

@Component({
    selector: 'app-costumer',
    templateUrl: './costumer.component.html',
    styleUrls: [],
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: [
      '.form-control.ng-invalid.ng-touched { border-color: #dd4b39; }',
      '.hd-window-form { display: contents; }',
      // Keeps the hidden word of a required field inside the scrolling body: outside it, a jump to a field shifts the whole window.
      '.hd-field { position: relative; }',
      // The assistant button floats over the end of a window, where the switch is: room under it while there is a button.
      '::ng-deep body:has(.hd-fab) app-costumer .hd-status { margin-bottom: 56px; }'
    ],
    imports: [HdDialogComponent, HdButtonDirective, HdLoadingComponent, NgIf, FormsModule, NgFor, ReactiveFormsModule, FieldHintsDirective, FieldInSightDirective, BroughtInSightDirective, HdAlertComponent, FilterPipe]
})
export class CostumerComponent implements OnInit, OnDestroy {
  search: any = "";

  constructor(public service: ApiService, private formBuilder: FormBuilder, private route: ActivatedRoute, private router: Router) { 
    this.initializeForm();
    // "Nuevo cliente" of the start page asks for the window of a new customer as it brings the person here.
    this.createAsked = this.router.currentNavigation()?.extras.info === 'create' && this.service.getLevel(this.service.getUser().acceso) > 1;
    this.getCostumers(this.service.getUser().id,"*")
  }

  isLoading = false;
  private createAsked = false;
  empresas:any;
  costumers:any;
  option;
  costumer:any={};
  imageUrl;
  levels:any;
  hubConnection: signalR.HubConnection;
  form: FormGroup;

  // Limits are the ones of the database columns (and CustomerValidator for the name), so a long value shows before saving.
  initializeForm = (): void => {
    this.form = this.formBuilder.group({
      nombre: ['', [Validators.required, Validators.maxLength(100)]],
      rnc: ['', [Validators.required, Validators.maxLength(30)]],
      contacto: ['', Validators.maxLength(80)],
      telefono: ['', Validators.maxLength(20)],
      extension: ['', Validators.maxLength(10)],
      correo: ['', Validators.maxLength(50)],
      departamento: ['', Validators.maxLength(60)],
      idEmpresa: [null],
      direccion: [''],
      habilitado: [null]
    });
  }

  // The form holds what the person types; the rest of the customer (id, status...) stays in this.costumer.
  // A switch that is not shown is disabled, so the stored value stays. The field always goes: the server takes a missing one as disabled.
  private payload() {
    return Object.assign({ habilitado: null }, this.costumer, this.form.value);
  }

  // Only when editing, and for the same people as the switch of the table.
  get showsStatus() {
    return this.option == 'edit' && this.service.getLevel(this.service.getUser().acceso) > 2;
  }

  // Enabled as saved and switched off in the window: what that will do is said before saving.
  get turningOff() {
    return this.showsStatus && this.costumer?.habilitado === true && this.form.get('habilitado').value === false;
  }

  // What is typed and not saved is asked about before leaving the screen.
  private pending = inject(PendingWork);
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private work = new FormWork(this.service, this.pending, {
    name: 'la ficha del cliente', path: '/costumer', form: () => this.form,
    open: () => isModalOpen(this.host.nativeElement.querySelector('#modal-default')),
    save: () => this.option == 'add' ? this.add() : this.edit()
  });
  private stopWatching = this.pending.register(this.work);

  @ViewChild(HdDialogComponent) window: HdDialogComponent;
  private question = inject(LeaveQuestion);
  // Closing by hand with something typed asks the same question as leaving the screen does.
  canClose = () => !this.work.unsaved() || this.pending.leave(this.question);


  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.stopWatching();
    this.address.unsubscribe();
    closeHub(this.hubConnection);
  }

  private address: Subscription;

  ngOnInit() {
    this.address = followQuery(this.route, this.router, ['q'], ([q]) => this.search = q || '');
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
      console.log(`component: ${component} | idEmpresa: ${idEmpresa} | idUsuario: ${idUsuario} | idOther: ${idOther}`)
      // debugger
      if( (component=='costumer' && idEmpresa == this.service.getUser().idEmpresa) || this.service.getUser().acceso ==this.service.roles.root ){
        
        /* */
        this.service.get('Costumer/'+ this.service.getUser().id + '/' + '*')
          .subscribe(res=>{
            this.costumers = res;
            if(idUsuario >0 && this.costumer.id == idUsuario){
              this.costumer = this.costumers.filter(c=>c.id==idUsuario)[0];
              // The window that is open shows the form, not the object, so what the other person saved is put in the form too.
              if(this.costumer){
                this.form.patchValue(this.costumer);
              }
            }
            this.service.isLoading = false;
          },error => {
            this.service.handleHttpError(error);
            this.service.isLoading = false;
          });
        /* */

      }
      
    })

    this.hubConnection.start().catch(err => console.error(err.toString()));
  }

  getCostumers(id,option){
    this.service.isLoading = true;
    this.service.get('Costumer/'+ id + '/' + option)
      .subscribe(res=>{
        this.costumers = res;
        this.service.isLoading = false;
        if(this.createAsked){
          this.createAsked = false;
          this.fillModal('add',{});
          showModal(this.host.nativeElement.querySelector('#modal-default'));
        }
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  // Same rule as add() and edit(): who cannot save only reads.
  get canSave() {
    return this.option != 'delete' && this.service.getLevel(this.service.getUser().acceso) > 1;
  }

  get windowTitle() {
    if (this.option == 'add') return 'Nuevo cliente';
    if (this.option == 'delete') return '¿Seguro que desea deshabilitar este Cliente?';
    return this.canSave ? 'Editar cliente' : 'Cliente';
  }

  get windowText() {
    if (this.option == 'add') return 'Los campos con * son obligatorios';
    return this.costumer?.nombre ?? '';
  }

  // A window opens at its beginning, not where the last one was left. It is still hidden here (it is shown after this press), and a
  // hidden box keeps the place it had: so it is moved once it is on screen.
  private rewind() {
    setTimeout(() => {
      const body = this.host.nativeElement.querySelector('#modal-default .hd-dialog-body');
      if (body) { body.scrollTop = 0; }
    });
  }

  fillModal(option='add',object){
    this.option = option;
    this.costumer = object;
    if(option=='add')this.costumer.idEmpresa = this.service.getUser().idEmpresa;
    this.form.reset();
    this.form.patchValue(object);
    // Same rules as before: nobody edits while disabling, a technician only reads, and only root changes the company.
    const level = this.service.getLevel(this.service.getUser().acceso);
    option == 'delete' || level <= 1 ? this.form.disable() : this.form.enable();
    if(level != 4) this.form.get('idEmpresa').disable();
    if(!this.showsStatus) this.form.get('habilitado').disable();
    this.rewind();
    this.getBusiness(this.service.getUser().id);
  }

  getBusiness(id){
    this.service.isLoading = true;
    this.service.get('Business/'+id)
      .subscribe(res=>{
        this.empresas = res;
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  add(){
    if(this.service.getLevel(this.service.getUser().acceso) <= 1){
      this.service.notify(this.service.messages.titleAccessDenied,'','error');
      return false;
    }
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('Costumer', { ...this.payload(), habilitado: true }))
      .subscribe(res=>{
      console.log( res )
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        // this.getCostumers(this.service.getUser().id,"*")
        sendNotice(this.hubConnection, 'costumer',this.costumer.idEmpresa,0,0)
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });
  }

  edit(){
    if(this.service.getLevel(this.service.getUser().acceso) <= 1){
      this.service.notify(this.service.messages.titleAccessDenied,'','error');
      return false;
    }
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('Costumer/Put/'+ this.service.getUser().id, this.payload()))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        // this.getCostumers(this.service.getUser().id,"*")
        sendNotice(this.hubConnection, 'costumer',this.costumer.idEmpresa,this.costumer.id,0)
      }
      this.service.isLoading =false;
      },error => {
        var errors = error?.error?.errors;
        var title = error?.error?.title ? error.error.title : 'Aviso';
        var list = [];
        if(title !== "Aviso"){
          var objectKeys =  Object.keys(errors ?? {});
          objectKeys.forEach(x => {
            list.push(errors[x]);
          });
        }
        var message = title !== "Aviso" ? list.join(','): (errors?.[0]?.detail ?? this.service.messages.requestNotCompleted);
        this.service.notify(title, message, 'warning');
        console.error(error);
        this.service.isLoading =false;
      });
  }

  delete(){
    this.service.isLoading = true;
    this.costumer.habilitado = !this.costumer.habilitado;
     this.pending.saving<any>(this.service.post('Costumer/Put/'+this.service.getUser().id, this.costumer))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        // this.getCostumers(this.service.getUser().id,"*")
        sendNotice(this.hubConnection, 'costumer',this.costumer.idEmpresa,0,0)
      }
      this.service.isLoading =false;
      },error => {
        var errors = error?.error?.errors;
        var title = error?.error?.title ? error.error.title : 'Aviso';
        var list = [];
        if(title !== "Aviso"){
          var objectKeys =  Object.keys(errors ?? {});
          objectKeys.forEach(x => {
            list.push(errors[x]);
          });
        }
        var message = title !== "Aviso" ? list.join(','): (errors?.[0]?.detail ?? this.service.messages.requestNotCompleted);
        this.service.notify(title, message, 'warning');
        console.error(error);
        this.service.isLoading =false;
      });

  }

}
