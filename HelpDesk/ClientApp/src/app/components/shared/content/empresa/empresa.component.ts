import { Component, OnDestroy, OnInit, ChangeDetectionStrategy, ElementRef, inject, AfterViewInit, ChangeDetectorRef, signal, viewChild } from '@angular/core';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { HdButtonDirective } from '../../../../ui/hd-button.directive';
import { FormBuilder, FormGroup, Validators, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ApiService } from '../../../../services/api.service';
import { closeHub, sendNotice } from '../../../../services/hub-notices';
import { PendingWork } from '../../../../services/pending-work.service';
import { FormWork } from '../../../../services/form-work';
import { isModalOpen } from '../../../../ui/page-behaviors';
import { HdDialogComponent } from '../../../../ui/hd-dialog.component';
import { HdIconComponent } from '../../../../ui/hd-icon.component';
import { HdPhotoFieldComponent } from '../../../../ui/hd-photo-field.component';
import { LeaveQuestion } from '../../../../services/leave-question.service';
import * as signalR from '@microsoft/signalr';
import { NgIf, NgFor } from '@angular/common';
import { FieldHintsDirective } from '../../field-hints.directive';
import { BroughtInSightDirective } from '../../field-in-sight.directive';
import { HdAlertComponent } from '../../../../ui/hd-alert.component';

type SectionId = 'datos' | 'correo' | 'ordenes' | 'funciones' | 'logo' | 'estado';
interface Section { id: SectionId; title: string; fields: string[]; }

// The sections of the window, each with its fields in the order they are drawn.
const SECTIONS: Section[] = [
  { id: 'datos', title: 'Datos de la empresa', fields: ['razonSocial', 'rnc', 'sectorComercial', 'telefono', 'noAutorizacion', 'direccion'] },
  { id: 'correo', title: 'Correo de salida', fields: ['correo', 'contrasena', 'host', 'port', 'url'] },
  { id: 'ordenes', title: 'Órdenes', fields: ['secuenciaticket', 'condicionesTaller', 'condicionesDomicilio'] },
  { id: 'funciones', title: 'Funciones', fields: ['asistenteHabilitado'] },
  { id: 'logo', title: 'Logo', fields: [] },
  { id: 'estado', title: 'Estado', fields: ['habilitado'] }
];

@Component({
    selector: 'app-empresa',
    templateUrl: './empresa.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrl: './empresa.component.css',
    imports: [HdButtonDirective, HdDialogComponent, HdIconComponent, HdLoadingComponent, HdPhotoFieldComponent, NgIf, NgFor, FormsModule, ReactiveFormsModule, FieldHintsDirective, BroughtInSightDirective, HdAlertComponent]
})
export class EmpresaComponent implements OnInit, AfterViewInit, OnDestroy {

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
      asistenteHabilitado: this.formBuilder.nonNullable.control(true),
      habilitado: [null]
    });
  }

  // Only ROOT sees and changes the assistant switch; the server ignores it from anybody else.
  isRoot(): boolean {
    return this.service.getUser()?.acceso === this.service.roles.root;
  }

  // The form holds what the person types; the rest of the company (id, image, limit...) stays in this.empresa.
  // A switch that is not shown is disabled, so the stored value stays. The field always goes: the server takes a missing one as disabled.
  private payload() {
    return Object.assign({ habilitado: null }, this.empresa, this.form.value);
  }

  // Only when editing, and only for root, as the switch of the table. An administrator opens this window too.
  get showsStatus() {
    return this.option == 'edit' && this.isRoot();
  }

  // Enabled as saved and switched off in the window: what that will do is said before saving.
  get turningOff() {
    return this.showsStatus && this.empresa?.habilitado === true && this.form.get('habilitado').value === false;
  }

  // What is typed and not saved is asked about before leaving the screen.
  private pending = inject(PendingWork);
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private leaveQuestion = inject(LeaveQuestion);
  private changes = inject(ChangeDetectorRef);
  private dialog = viewChild.required(HdDialogComponent);
  private work = new FormWork(this.service, this.pending, {
    name: 'la ficha de la empresa', path: '/business', form: () => this.form,
    open: () => isModalOpen(this.host.nativeElement.querySelector('#modal-default')),
    save: () => this.option == 'add' ? this.add() : this.edit()
  });
  private stopWatching = this.watch();

  // Saving from the question about unsaved changes also shows where the form is wrong.
  private watch() {
    const save = this.work.save.bind(this.work);
    this.work.save = () => {
      if (this.form.invalid) this.reveal();
      return save();
    };
    return this.pending.register(this.work);
  }

  // Closing the window with something typed asks the same question as leaving the screen.
  canClose = () => this.work.unsaved() ? this.pending.leave(this.leaveQuestion) : true;

  // Whatever closed the window, the list is read again; not when the session ended with it open.
  closed() {
    const user = this.service.getUser();
    if (user) this.getBusiness(user.id);
  }

  private closeWindow() { this.dialog().close(); }

  /** The button of the window. With something wrong nothing is sent: the field is shown. */
  save() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.reveal();
      return;
    }
    this.option == 'add' ? this.add() : this.edit();
  }

  current = signal<SectionId>('datos');
  // The sections unfolded on the phone; on the desktop all of them are shown.
  private unfolded = signal<SectionId[]>(['datos']);

  sections(): Section[] {
    return SECTIONS.filter(section => section.id === 'funciones' ? this.isRoot() : section.id !== 'estado' || this.showsStatus);
  }

  isOpen(id: SectionId): boolean { return this.unfolded().includes(id); }

  toggle(id: SectionId) {
    this.unfolded.update(list => list.includes(id) ? list.filter(other => other !== id) : [...list, id]);
  }

  note(id: SectionId): string {
    if (id === 'funciones') return 'Asistente: ' + (this.form.get('asistenteHabilitado').value ? 'activado' : 'desactivado');
    if (id === 'estado') return this.form.get('habilitado').value ? 'Empresa habilitada' : 'Empresa deshabilitada';
    if (id === 'logo') return this.service.hasImage(this.empresa.image) ? 'Con logo' : 'Sin logo';
    return { datos: 'Nombre, RNC y teléfono', correo: 'Desde dónde se envían los avisos', ordenes: 'Secuencia y condiciones' }[id];
  }

  /** What is missing or wrong in a section, in words, so folding it hides nothing. */
  state(section: Section): string {
    const errors = section.fields.map(name => this.form.get(name).errors).filter(found => !!found);
    const missing = errors.some(found => found['required']);
    const wrong = errors.some(found => !found['required']);
    if (missing && wrong) return 'Faltan datos obligatorios y hay valores no válidos';
    if (missing) return 'Faltan datos obligatorios';
    return wrong ? 'Hay valores no válidos' : '';
  }

  // Opens the section of the first wrong field and puts the focus on it.
  private reveal() {
    for (const section of this.sections()) {
      const name = section.fields.find(field => this.form.get(field).invalid);
      if (!name) continue;
      if (!this.isOpen(section.id)) this.toggle(section.id);
      this.current.set(section.id);
      this.changes.detectChanges();
      this.find('[formcontrolname=' + name + ']').focus();
      return;
    }
  }

  // For the counter under a text with a limit.
  length(name: string): number { return this.form.get(name).value?.length ?? 0; }

  private find(selector: string): HTMLElement | null { return this.host.nativeElement.querySelector(selector); }

  goTo(id: SectionId) {
    this.current.set(id);
    const heading = this.find('#emp-' + id + ' > h3');
    heading.scrollIntoView?.({ block: 'start' });
    heading.focus({ preventScroll: true });
  }

  // The index follows the scroll. At the end the last sections cannot reach the top: the one chosen stays while it is in sight.
  private follow = (event: Event) => {
    const body = event.target as HTMLElement;
    const area = body.getBoundingClientRect();
    const tops = this.sections().map(section => ({ id: section.id, top: this.find('#emp-' + section.id).getBoundingClientRect().top }));
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
    if (atEnd && tops.some(at => at.id === this.current() && at.top >= area.top && at.top < area.bottom)) return;
    const passed = atEnd ? tops : tops.filter(at => at.top <= area.top + 48);
    this.current.set((passed.at(-1) ?? tops[0]).id);
  };

  ngAfterViewInit() {
    this.find('.hd-dialog-body').addEventListener('scroll', this.follow);
  }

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
    if (!this.showsStatus) this.form.get('habilitado').disable();

    // A notice can fill the window again while it is in use: it stays where the person is.
    const body = this.find('.hd-dialog-body');
    if (body && !isModalOpen(this.find('#modal-default'))) {
      this.unfolded.set(['datos']);
      this.current.set('datos');
      body.scrollTop = 0;
    }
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

  removePhoto(){
    this.imageUrl = '';
    this.empresa.image = null;
    this.form.markAsDirty();
  }

  add(){
    this.service.isLoading = true;
     this.pending.saving<any>(this.service.post('Business/' + this.service.getUser().id, { ...this.payload(), habilitado: true }))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        this.getBusiness(this.service.getUser().id);
      }
      this.closeWindow();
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
     this.pending.saving<any>(this.service.post('Business/Put/'+this.service.getUser().id, this.payload()))
      .subscribe(res=>{
      this.service.notify(res.title,res.message,res.icon);
      if(res.code=="1") {
        sendNotice(this.hubConnection, 'empresa', this.empresa.id, 0,0)
      }
      this.closeWindow();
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
