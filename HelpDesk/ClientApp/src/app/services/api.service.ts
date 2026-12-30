import { Injectable,Inject } from '@angular/core';
import { ReturnLink } from './return-link.service';
import { SessionStore } from './session-store.service';
import { Router } from '@angular/router';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { ToastService } from '../ui/toast.service';
import { DialogService } from '../ui/dialog.service';
import { Tracker } from './tracker';

@Injectable()
export class ApiService {
  route;
  baseUrl;
  headers = new HttpHeaders().set("content-type", "application/json");
  http;

  // What the server answered or what was just done, without stopping the work: a success fades by itself; an error or a piece of
  // information stays until the person closes it.
  notify(title: string, message: string, icon: string): void {
    if (icon === 'success') {
      this.toast?.show(title, message);
    } else {
      this.toast?.stay(title, message, icon === 'info' ? 'info' : 'error');
    }
  }

  // The session is over and the person has to sign in again: this one is a window.
  sessionEnded(message: string): void {
    this.dialogs?.alert({ title: this.messages.titleSessionExpired, message, button: 'Iniciar sesión', tone: 'info' });
  }

  // Fixed values shared by the screens. Use these instead of writing the text in components or templates.
  readonly roles = {
    root: 'ROOT',
    admin: 'ADMINISTRADOR',
    moderator: 'MODERADOR',
    technician: 'TECNICO'
  };
  readonly ticketStatuses = {
    open: 'Abierto',
    inProgress: 'en Proceso',
    completed: 'Completado'
  };
  // Values of ticket.tipoSolicitud
  readonly requestTypes = {
    workshop: 'Servicio Taller',
    onSite: 'Servicio a Domicilio'
  };
  // Values of ticket.tipoServicio
  readonly serviceTypes = {
    warranty: 'Garantía',
    contract: 'Contrato',
    billable: 'Facturable',
    rental: 'Renta',
    loan: 'Préstamo',
    internal: 'Interno'
  };

  // Texts shown to the user by more than one screen.
  readonly messages = {
    // Titles
    titleRequiredFields: 'Campos requeridos',
    titleAccessDenied: 'Acceso denegado',
    titleOrderNotFound: 'Orden no encontrada',
    orderNotFound: 'No se encontró esa orden entre las que puede ver.',
    titleClosedOrder: 'Orden Cerrada',
    titleDateNotApplied: 'Fecha no guardada',
    incompleteDate: 'La fecha quedó incompleta. Escriba el día, el mes y el año.',
    invalidDateYear: 'Revise el año de la fecha.',
    titleAdjustmentNotApplied: 'Ajuste no aplicado',
    titleRequiredActivities: 'Actividades requeridas',
    // Validation and permission notices
    fillRequiredFields: 'Favor completar campos.',
    enterReportedFailure: 'Favor digite falla reportada',
    completeMinimumOrderData: 'Asegúrese de completar los datos mínimos necesarios para crear la orden',
    deviceDataRequired: 'Es necesario suministrar los datos del dispositivo',
    partSerialTooLong: 'El serial de la parte es demasiado largo (máximo 50 caracteres)',
    deviceDataTooLong: 'Algún dato del dispositivo es demasiado largo (falla reportada: 80 caracteres; marca, modelo y serial: 50)',
    mustHaveDevice: 'Debe tener al menos un dispositivo',
    optionRequired: 'Debe elegir una opción',
    activityRequired: 'Se necesita al menos una actividad realizada',
    noPermissionToAccess: 'No tiene permisos para acceder',
    noAdminPermissionToAdjust: 'No cuenta con los permisos de Administrador para realizar el ajuste',
    userDisabled: 'Su usuario ha sido deshabilitado, comuníquese con el administrador',
    accessChanged: 'Su rol o su empresa fue modificado. Por seguridad debe iniciar sesión de nuevo.',
    ticketWithoutTechnician: 'Esta orden no tiene técnico asignado.\nNecesita primero asignar un técnico para trabajarla.',
    closedOrderAdjustment: 'No se pudo aplicar ajuste debido a que la orden se encuentra cerrada.',
    // Confirmations
    confirmReopenTicket: '¿Seguro que desea reabrir este ticket?',
    confirmCompleteTicket: '¿Seguro que desea confirmar como completado?',
    confirmAssignTicket: '¿Seguro que desea asignar este ticket a este usuario?',
    usedPartsQuestion: '¿Utilizó partes o repuestos?',
    addPartQuestion: 'Desea adicionar algún repuesto?',
    yes: 'Sí',
    noOrderIsComplete: 'No, ya está completo',
    // Session
    titleSessionExpired: 'Sesión expirada',
    sessionExpired: 'Su sesión expiró. Inicie sesión de nuevo.',
    titleSessionExpiring: 'Su sesión está por expirar',
    sessionExpiring: 'Por seguridad, su sesión se cerrará pronto. ¿Desea continuar?',
    continueSession: 'Continuar',
    // Errors without a message from the server
    titleError: 'Error',
    requestNotCompleted: 'No se pudo completar la solicitud. Verifique su conexión e intente de nuevo.',
    noConnection: 'No se pudo conectar con el servidor. Verifique su conexión e intente de nuevo.',
    unexpectedError: 'Ocurrió un error inesperado. Intente de nuevo; si continúa, comuníquese con soporte.'
  };

  // Shows the validation message returned by the API (HTTP 400) and stops the loading indicator.
  handleHttpError(error: any): void {
    console.error(error);
    this.isLoading = false;
    const body = error && error.error;
    const errors = body && body.errors;
    let title = 'Aviso';
    let message = '';
    if (Array.isArray(errors) && errors.length > 0 && errors[0].detail) {
      message = errors[0].detail;
    } else if (errors && typeof errors === 'object') {
      message = Object.keys(errors).map(k => errors[k]).join(', ');
      title = body.title || title;
    }
    if (message) {
      this.notify(title, message, 'warning');
      return;
    }

    // The answer carried no message. Say something for the failures the user would otherwise never notice.
    // A 401 is handled by the interceptor, and nothing is added over a dialog that is already open.
    const status = error && error.status;
    const alreadyOpen = !!this.dialogs?.isOpen;
    if (alreadyOpen || status === 401) {
      return;
    }
    if (status === 0) {
      this.notify(this.messages.titleError, this.messages.noConnection, 'error');
    } else if (status === 403) {
      this.notify(this.messages.titleAccessDenied, this.messages.noPermissionToAccess, 'warning');
    } else if (status >= 500) {
      this.notify(this.messages.titleError, this.messages.unexpectedError, 'error');
    }
  }
  isLoading:boolean;
  level;
  aplicationName = 'HelpDesk';
  aplicationNameMini1 = 'H';
  aplicationNameMini2 = 'D';
  version = '1.0.0';
  year:any = new Date().getFullYear();;
  company = {
    name:'soporte de la aplicación',
    email:'mailto: emilio_mem@hotmail.com'
  };
  copyright ='Copyright';
  legacy = 'Todo los derechos reservados.';
  info = 'version: 2022.1';

  user:any='';
  defaultPhoto = '../../../../assets/dist/img/photo_default.png';

  constructor(
    private sessionSt: SessionStore,
    private _route: Router,
    @Inject('BASE_URL') _baseUrl: string,
    private _http:HttpClient,
    private toast?: ToastService,
    private returnLink?: ReturnLink,
    private dialogs?: DialogService
    ) {
      this.route =_route;
      this.baseUrl = _baseUrl; 
      this.http =_http;
  }

  // The calls on their way: the assistant waits for them to know that a screen has loaded.
  readonly calls = new Tracker();

  // Calls to the API. The path is what follows "api/", for example get('Ticket/' + id + '/*').
  // The access token is added by the interceptor.
  get(path: string): any {
    return this.calls.track(this.http.get(this.baseUrl + 'api/' + path, { headers: this.headers, responseType: 'json' }));
  }

  post(path: string, body?: any): any {
    return this.calls.track(this.http.post(this.baseUrl + 'api/' + path, body === undefined ? null : body, { headers: this.headers, responseType: 'json' }));
  }

  // True from the sign-in until the page is loaded again. Meanwhile the sign-in screen stays: showing the application would bring back the
  // screen of whoever was here before, which would act for the person who has just arrived.
  restarting = false;

  setUser(user:any):void{
    this.restarting = true;
    // The access token comes with the user. Its lifetime is kept so the renewal can be scheduled.
    if (user && user.expiresAt) {
      user.tokenLifetimeMs = new Date(user.expiresAt).getTime() - Date.now();
    }
    this.sessionSt.store('user',user);
    this.returnLink?.signedIn(user);
    this.reload();
  }

  // The whole application starts again with the person who signed in.
  reload(): void {
    window.location.reload();
  }

  closeSession(){
    this.returnLink?.forget();
    // Also clears the cookie the printable reports use. If it fails the cookie expires with the token.
    // What was being asked or told belongs to the person who leaves.
    this.dialogs?.withdraw();
    this.toast?.clearStaying();
    this.post('Login/Logout', {}).subscribe(() => {}, () => {});
    while (this.sessionSt.retrieve('user')!=null) {
      this.sessionSt.clear('user');
      this.route.navigateByUrl('/');
    }

  }

  getUser(){
    return this.sessionSt.retrieve('user');
  }

  getToken(): string {
    const user = this.getUser();
    return user && user.token ? user.token : null;
  }

  getTokenExpiry(): Date {
    const user = this.getUser();
    return user && user.expiresAt ? new Date(user.expiresAt) : null;
  }

  // Stores a renewed token and how long it lasts.
  setToken(token: string, expiresAt: string): void {
    const user = this.getUser();
    if (!user) {
      return;
    }
    user.token = token;
    user.expiresAt = expiresAt;
    user.tokenLifetimeMs = new Date(expiresAt).getTime() - Date.now();
    this.sessionSt.store('user', user);
  }

  // The API said the token is no longer valid: end the session once, however many calls fail at the same time.
  private sessionEnding = false;
  expireSession(): void {
    if (!this.getUser() || this.sessionEnding) {
      return;
    }
    this.sessionEnding = true;
    this.isLoading = false;
    const user = this.getUser();
    const url = this.route.url;
    this.closeSession();
    this.returnLink?.expired(user, url);
    this.sessionEnded(this.messages.sessionExpired);
    this.sessionEnding = false;
  }

  //the Distinct from a List
  private  distinct  = (value,index,self)=>{
    return self.indexOf(value)===index;
  }

  getDistinct(array){
    return array.filter(this.distinct)
  }

  levels = [
    { name: this.roles.root, value:4},
    { name: this.roles.admin, value:3},
    { name: this.roles.moderator, value:2},
    { name: this.roles.technician, value:1}
  ];

  getLevel(acceso):number{
    this.level= this.levels.filter(x=>x.name==acceso)[0].value;
    return this.level;
  }

  updateSession(users:any):void{
    var session = users.filter(u=>u.id == this.getUser().id)[0];
    // Keep what the sign-in gave (the token and its expiry) when the profile data is refreshed.
    this.sessionSt.store('user', Object.assign({}, this.getUser(), session));
  }

  // A photo or logo counts only when it has content. The API sends an empty text for an empty image, which is not null.
  hasImage(image: any): boolean {
    return image != null && image !== '' && image.length > 0;
  }

  isNullorEmpty(value:any):boolean{
    return (value=='' || value==null)?true:false;
  }

  private ticketStatusList = [
    { name: this.ticketStatuses.open, value: this.ticketStatuses.open },
    { name: this.ticketStatuses.inProgress, value: this.ticketStatuses.inProgress },
    { name: this.ticketStatuses.completed, value: this.ticketStatuses.completed }
  ];

  getStatuses(){
    return this.ticketStatusList;
  }

  private requestTypeList = [
    { name: this.requestTypes.workshop, value: this.requestTypes.workshop },
    { name: this.requestTypes.onSite, value: this.requestTypes.onSite }
  ];

  private serviceTypeList = [
    { name: this.serviceTypes.warranty, value: this.serviceTypes.warranty },
    { name: this.serviceTypes.contract, value: this.serviceTypes.contract },
    { name: this.serviceTypes.billable, value: this.serviceTypes.billable },
    { name: this.serviceTypes.rental, value: this.serviceTypes.rental },
    { name: this.serviceTypes.loan, value: this.serviceTypes.loan },
    { name: this.serviceTypes.internal, value: this.serviceTypes.internal }
  ];

  // Options for ticket.tipoServicio
  getTypeOfServices(){
    return this.serviceTypeList;
  }

  // Options for ticket.tipoSolicitud
  getTypeOfRequests(){
    return this.requestTypeList;
  }

  validate(value): Boolean{
    
    return value == "" || value == null || value === undefined;
  }

  validateTrim(value):Boolean{
    return value == "" || value == null || value === undefined || value.trim() == "";
  }

  setTime(value1):String{
    var value = this.ftmHour(value1);
    var dateStr = value.split(':');
    var h24 = Number(dateStr[0]);
    var hora = h24 % 12 || 12;
    var tanda = h24 >= 12 ? " PM" : " AM";
    return ""+ hora +":"+ dateStr[1]+ tanda;

  }

  setEspecialPasted(str):string{
    return '=\"' + str + '\"';
  }

  isNull(str):string{
    return str != null? str:"";
  }

  replaceAll(text,oldValue,newValue):string{
    var str = "";
    for (var i = 0; i < text.length; i++) {
      str += text[i] == oldValue? newValue:text[i];
    }
    return str;
  }

  fillZeroWithNumber(n){
    return n > 9 ? "" + n: "0" + n;
  }

  ftmHour(timeSpan){
    // The API sends a time as text ("08:50:00"); a time built in the browser is an object with hours, minutes and seconds.
    if (typeof timeSpan === 'string') {
      const p = timeSpan.split(':');
      return this.fillZeroWithNumber(Number(p[0]) || 0) + ":" + this.fillZeroWithNumber(Number(p[1]) || 0) + ":" + this.fillZeroWithNumber(Number(p[2]) || 0);
    }
    return this.fillZeroWithNumber(timeSpan.hours) + ":" + this.fillZeroWithNumber(timeSpan.minutes) + ":" + this.fillZeroWithNumber(timeSpan.seconds);
  }
}
