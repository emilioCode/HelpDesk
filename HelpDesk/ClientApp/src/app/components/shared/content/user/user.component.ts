import { Component, OnDestroy, OnInit, ChangeDetectionStrategy, ElementRef, inject, ViewChild } from '@angular/core';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { HdPhotoFieldComponent } from '../../../../ui/hd-photo-field.component';
import { LeaveQuestion } from '../../../../services/leave-question.service';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../../../services/api.service';
import { closeHub, sendNotice } from '../../../../services/hub-notices';
import { PendingWork } from '../../../../services/pending-work.service';
import { FormWork } from '../../../../services/form-work';
import { isModalOpen } from '../../../../ui/page-behaviors';
import { followQuery } from '../../../../services/follow-query';
import * as signalR from '@microsoft/signalr';
import { NgIf, NgFor } from '@angular/common';
import { FieldHintsDirective } from '../../field-hints.directive';
import { HdAlertComponent } from '../../../../ui/hd-alert.component';
import { BroughtInSightDirective, FieldInSightDirective } from '../../field-in-sight.directive';
import { FilterPipe } from '../../../../pipes/filter.pipe';
@Component({
    selector: 'app-user',
    templateUrl: './user.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: [
      '.form-control.ng-invalid.ng-touched { border-color: #dd4b39; }',
      '.hd-window-form { display: contents; }',
      // Keeps the hidden word of a required field inside the scrolling body: outside it, a jump to a field shifts the whole window.
      '.hd-field { position: relative; }',
      // The assistant button floats over the end of a window, where the switch is: room under it while there is a button.
      '::ng-deep body:has(.hd-fab) app-user .hd-status { margin-bottom: 56px; }',
      '.hd-switch:disabled + label { cursor: not-allowed; }',
      // A button, so that the keyboard reaches its explanation; it looks like the toggle links of the other rows, faded.
      '.hd-own-status { border: 0; padding: 0; font: inherit; opacity: .5; cursor: not-allowed; }',
      '.hd-account.text-success { color: var(--done-fg); }',
      '.hd-account.text-warning { color: var(--prog-fg); }',
      '.hd-account .form-control-feedback { position: static; display: inline-block; width: auto; height: auto; line-height: inherit; color: inherit; }'
    ],
    imports: [HdDialogComponent, HdPhotoFieldComponent, HdButtonDirective, HdLoadingComponent, NgIf, FormsModule, NgFor, ReactiveFormsModule, FieldHintsDirective, FieldInSightDirective, BroughtInSightDirective, HdAlertComponent, FilterPipe]
})
export class UserComponent implements OnInit, OnDestroy {
  search: any = "";
  
  constructor(public service:ApiService, private formBuilder: FormBuilder, private route: ActivatedRoute, private router: Router) {
    this.initializeForm();
    if(this.service.getLevel(this.service.getUser().acceso) < 3 ){
      alert(this.service.messages.noPermissionToAccess);
      this.service.route.navigateByUrl('/');
    }else{
      this.getUsers(this.service.getUser().id,"*");
    }
    
  }

  isLoading = false;
  empresas:any;
  users:any;
  option;
  user:any={};
  imageUrl;
  levels:any;
  hubConnection: signalR.HubConnection;
  form: FormGroup;

  // Same rules as the server-side validator (UserValidator). The password is required only when creating (see fillModal).
  initializeForm = (): void => {
    this.form = this.formBuilder.group({
      nombre: ['', [Validators.required, Validators.maxLength(255)]],
      numDocumento: ['', [Validators.required, Validators.maxLength(30)]],
      cuentaUsuario: ['', [Validators.required, Validators.maxLength(20)]],
      contrasena: ['', Validators.minLength(6)],
      correo: ['', [Validators.maxLength(50), Validators.email]],
      idEmpresa: [null, Validators.required],
      acceso: ['', [Validators.required, Validators.maxLength(20)]],
      habilitado: [null]
    });
  }

  // The form holds what the person types; the rest of the user (id, photo) stays in this.user.
  // A switch that is not shown or is locked is disabled, so the stored value stays. The field always goes: the server takes a missing
  // one as disabled.
  private payload() {
    return Object.assign({ habilitado: null }, this.user, this.form.value);
  }

  // Only when editing, and for the same people as the switch of the table.
  get showsStatus() {
    return this.option == 'edit' && this.service.getLevel(this.service.getUser().acceso) >= 3;
  }

  // The server ignores anybody but root changing their own status (and still reports success), so for them it is locked, in the
  // window and in the table. This is the only place of that rule and of its explanation.
  readonly ownStatusText = 'No puedes cambiar el estado de tu propio usuario.';
  statusLockedFor(user: any) {
    const me = this.service.getUser();
    return me.acceso !== this.service.roles.root && user?.id == me.id;
  }

  // Enabled as saved and switched off in the window: what that will do is said before saving.
  get turningOff() {
    return this.showsStatus && this.user?.habilitado === true && this.form.get('habilitado').value === false;
  }

  // What is typed and not saved is asked about before leaving the screen.
  private pending = inject(PendingWork);
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private work = new FormWork(this.service, this.pending, {
    name: 'la ficha del usuario', path: '/user', form: () => this.form,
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
      // console.log(`component: ${component} | idEmpresa: ${idEmpresa} | idUsuario: ${idUsuario} | idOther: ${idOther}`)
      // debugger
      if( (component=='users' && idEmpresa == this.service.getUser().idEmpresa) ){
        
        /* */
        // this.service.isLoading = true;
        this.service.get('User/'+ this.service.getUser().id + '/' + '*')
          .subscribe(res=>{
            this.users = res;
            this.service.updateSession(this.users);
            // The window that is open shows the form, not the list, so what the other person saved is put in the form too.
            // The password is left as it is: what is being typed there is not part of the saved user.
            if(this.option == 'edit' && idUsuario > 0 && this.user && this.user.id == idUsuario){
              const saved = this.users.filter(u=>u.id==idUsuario)[0];
              if(saved){
                this.user = saved;
                const shown = Object.assign({}, saved);
                delete shown.contrasena;
                this.form.patchValue(shown);
              }
            }
            if(!this.service.getUser().habilitado){
              alert(this.service.messages.userDisabled);
              this.service.closeSession();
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

  renderHTML1:string='';
  renderHTML2:string='';
  renderHTML3:string='';
  message:string='';

  getUsers(id,option){
    this.service.isLoading = true;
    this.service.get('User/'+ id + '/' + option)
      .subscribe(res=>{
        this.users = res;
        this.service.updateSession(this.users);
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  roleName(role: string) {
    return role == this.service.roles.technician ? 'Técnico' : role.charAt(0) + role.slice(1).toLowerCase();
  }

  get windowTitle() {
    if (this.option == 'add') return 'Nuevo usuario';
    if (this.option == 'delete') return '¿Seguro que desea deshabilitar este Usuario?';
    return 'Editar usuario';
  }

  // The person and the role as saved: not what is being typed.
  get windowText() {
    if (this.option == 'add') return 'Los campos con * son obligatorios';
    return [this.user?.nombre, this.user?.acceso && this.roleName(this.user.acceso)].filter(Boolean).join(' · ');
  }

  // A window opens at its beginning, not where the last one was left. It is still hidden here (it is shown after this press), and a
  // hidden box keeps the place it had: so it is moved once it is on screen.
  private rewind() {
    setTimeout(() => {
      const body = this.host.nativeElement.querySelector('#modal-default .hd-dialog-body');
      if (body) { body.scrollTop = 0; }
    });
  }

  // After saving, the window closes without asking and the list is loaded again.
  private closeSaved() {
    this.window.close();
    this.getUsers(this.service.getUser().id,"*");
  }

  removePhoto() {
    this.imageUrl = '';
    this.user.image = null;
    this.form.markAsDirty();
  }

  fillModal(option='add',object){
    this.option = option;
    this.user = object;
    if(option=='add')this.user.idEmpresa = this.service.getUser().idEmpresa;
    this.form.reset();
    this.form.patchValue(object);
    const password = this.form.get('contrasena');
    password.setValidators(option == 'add' ? [Validators.required, Validators.minLength(6)] : [Validators.minLength(6)]);
    password.updateValueAndValidity();
    // The account name can be changed only by root once the user exists; nothing is edited when disabling.
    option == 'delete' ? this.form.disable() : this.form.enable();
    if(this.service.getUser().acceso != this.service.roles.root && option != 'add') this.form.get('cuentaUsuario').disable();
    if(!this.showsStatus || this.statusLockedFor(object)) this.form.get('habilitado').disable();
    this.rewind();
    this.getBusiness(this.service.getUser().id);
    // From the role with the least access to the one with the most, as in the design.
    this.levels = this.service.levels.filter(l=>l.value <= this.service.getLevel(this.service.getUser().acceso)).sort((a, b) => a.value - b.value);

    this.renderHTML1='';
    this.renderHTML2='';
    this.renderHTML3='';
    this.message='';
  }

  fileUpload:File = null;
  handleFileInput(file: FileList){
    // console.log(file)
    this.fileUpload = file.item(0);
    // console.log(this.fileUpload)
    //Show image preview
    var reader = new FileReader();
    reader.onload = (event:any) =>{
      this.imageUrl = event.target.result;
      // debugger;
      // console.log(this.imageUrl);
      this.user.image = this.imageUrl.split(',')[1];
      this.form.markAsDirty();
      
    }
    reader.readAsDataURL(this.fileUpload);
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
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('User', { ...this.payload(), habilitado: true }))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        sendNotice(this.hubConnection, 'users',this.user.idEmpresa,this.user.id,0)
      }
      this.closeSaved();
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

  edit(){
    this.service.isLoading = true;
    const wasEnabled = !!this.user.habilitado;
    const body = this.payload();
     this.pending.saving<any>(this.service.post('User/Put/'+this.service.getUser().id, body))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        // this.getUsers(this.service.getUser().id,"*");
        sendNotice(this.hubConnection, 'users',this.user.idEmpresa,this.user.id,0)
        // When the role or the company changed, the server itself tells that user to sign in again.
        // A changed status is told as the switch of the table does.
        if(!!body.habilitado !== wasEnabled) sendNotice(this.hubConnection, 'session',this.user.idEmpresa,this.user.id,body.habilitado ? 1 : 0)
      }
      this.closeSaved();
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
    if (this.statusLockedFor(this.user)) return;
    this.service.isLoading = true;
    this.user.habilitado = !this.user.habilitado;
     this.pending.saving<any>(this.service.post('User/Put/'+this.user.id, this.user))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        // this.getUsers(this.service.getUser().id,"*");
        sendNotice(this.hubConnection, 'users',this.user.idEmpresa,this.user.id,0)
        var abled = this.user.habilitado== true?1:0;
        sendNotice(this.hubConnection, 'session',this.user.idEmpresa,this.user.id,abled)
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });

  }
  


  validateUserAccount(userAccount){
    this.service.isLoading = true;

    if(userAccount === null || userAccount == ''){
      this.renderHTML1 = "";
      this.renderHTML2 = "";
      this.renderHTML3 = "";
      this.message = "";
    }else{
      this.service.get('Login/'+ this.service.getUser().idEmpresa + '/' + userAccount)
      .subscribe(res=>{
        
        this.renderHTML1= res ? "has-success has-feedback": "has-warning has-feedback";
        this.renderHTML2= res ? "fa fa-check form-control-feedback": "fa fa-exclamation-triangle form-control-feedback";
        this.renderHTML3= res ? "text-success": "text-warning";
        this.message = res ? 'La cuenta está disponible.': 'Ya existe otra cuenta con este nombre.';
        

        this.service.isLoading = false;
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
}
