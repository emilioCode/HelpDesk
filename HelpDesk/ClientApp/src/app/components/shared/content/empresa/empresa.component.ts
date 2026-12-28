import { Component, OnDestroy, OnInit, ChangeDetectionStrategy, ElementRef, inject } from '@angular/core';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api.service';
import { closeHub, sendNotice } from '../../../../services/hub-notices';
import { PendingWork } from '../../../../services/pending-work.service';
import { FormWork } from '../../../../services/form-work';
import { isModalOpen } from '../../../../ui/page-behaviors';
import * as signalR from '@microsoft/signalr';
import { NgIf, NgFor } from '@angular/common';
import { FieldHintsDirective } from '../../field-hints.directive';

@Component({
    selector: 'app-empresa',
    templateUrl: './empresa.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: ['.form-control.ng-invalid.ng-touched { border-color: #dd4b39; }'],
    imports: [HdButtonDirective, HdLoadingComponent, NgIf, NgFor, FormsModule, ReactiveFormsModule, FieldHintsDirective]
})
export class EmpresaComponent implements OnInit, OnDestroy {

  constructor(public service: ApiService, private formBuilder: FormBuilder) { 
    this.initializeForm();
    if(this.service.getLevel(this.service.getUser().acceso) < 3 ){
      alert(this.service.messages.noPermissionToAccess);
      this.service.route.navigateByUrl('/');
    } else {
      this.getBusiness(this.service.getUser().id);
    }
  }

  isLoading = false;
  empresas:any;
  option;
  empresa:any={};
  imageUrl;
  hubConnection: signalR.HubConnection;
  form: FormGroup;

  // Same limits as the server-side validator (BusinessValidator), so a mistake shows before saving.
  initializeForm = (): void => {
    this.form = this.formBuilder.group({
      razonSocial: ['', Validators.required],
      sectorComercial: ['', Validators.maxLength(50)],
      rnc: ['', Validators.maxLength(50)],
      telefono: ['', Validators.maxLength(50)],
      noAutorizacion: ['', Validators.maxLength(12)],
      correo: ['', [Validators.maxLength(50), Validators.email]],
      contrasena: ['', Validators.maxLength(30)],
      secuenciaticket: ['', [Validators.required, Validators.maxLength(12)]],
      url: ['', Validators.maxLength(80)],
      host: ['', Validators.maxLength(30)],
      port: [null],
      direccion: ['', Validators.maxLength(150)],
      condicionesTaller: [''],
      condicionesDomicilio: [''],
      // Not nullable, so a new company starts with it on.
      asistenteHabilitado: this.formBuilder.nonNullable.control(true)
    });
  }

  // Only ROOT sees and changes the assistant switch; the server ignores it from anybody else.
  isRoot(): boolean {
    return this.service.getUser()?.acceso === this.service.roles.root;
  }

  // The form holds what the person types; the rest of the company (id, image, limit...) stays in this.empresa.
  private payload() {
    return Object.assign({}, this.empresa, this.form.value);
  }

  // What is typed and not saved is asked about before leaving the screen.
  private pending = inject(PendingWork);
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private stopWatching = this.pending.register(new FormWork(this.service, this.pending, {
    name: 'la ficha de la empresa', path: '/business', form: () => this.form,
    open: () => isModalOpen(this.host.nativeElement.querySelector('#modal-default')),
    save: () => this.option == 'add' ? this.add() : this.edit()
  }));

  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.stopWatching();
    closeHub(this.hubConnection);
  }

  ngOnInit() {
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
      if( (component=='empresa' && idEmpresa == this.service.getUser().idEmpresa) || this.service.getUser().acceso ==this.service.roles.root ){
        
        /* */
        // this.service.isLoading = true;
        this.service.get('Business/'+this.service.getUser().id)
          .subscribe(res=>{
            this.empresas = res;
            var item =this.empresas.filter(e=>e.id == this.service.getUser().idEmpresa)[0];
            if(item.habilitado != true){
              this.service.closeSession();
            }else{
              this.fillModal('edit',item)
            }
            this.service.isLoading = false;
          },error => {
            this.service.handleHttpError(error);
            this.service.isLoading = false;
          });
        /* */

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

  fillModal(option='add',object){
    this.option = option;
    this.empresa = object;
    this.form.reset();
    this.form.patchValue(object);
    option == 'delete' ? this.form.disable() : this.form.enable();

    if(document.getElementById('collapseOne').classList.length > 1) document.getElementById('collapseOnebtn').click();
    if(document.getElementById('collapseTwo').classList.length > 1) document.getElementById('collapseTwobtn').click();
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
      this.empresa.image = this.imageUrl.split(',')[1];
      this.form.markAsDirty();
      
    }
    reader.readAsDataURL(this.fileUpload);
  }

  add(){
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('Business/' + this.service.getUser().id, this.payload()))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        this.getBusiness(this.service.getUser().id);
      }
      document.getElementById('closeModalBtn').click();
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
    this.empresa.habilitado = true;
     this.pending.saving<any>(this.service.post('Business/Put/'+this.service.getUser().id, this.payload()))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        sendNotice(this.hubConnection, 'empresa', this.empresa.id, 0,0)
      }
      document.getElementById('closeModalBtn').click();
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
    this.empresa.habilitado = !this.empresa.habilitado;
     this.pending.saving<any>(this.service.post('Business/Put/'+this.service.getUser().id, this.empresa))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {      
        sendNotice(this.hubConnection, 'empresa', this.empresa.id, 0,0)
      }
      this.service.isLoading =false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading =false;
      });

  }

}
