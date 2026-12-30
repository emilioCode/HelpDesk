import { Component, DoCheck, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { HdLoadingComponent } from '../../../../ui/hd-loading.component';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../../../services/api.service';
import { followQuery } from '../../../../services/follow-query';
import * as signalR from '@microsoft/signalr';
import { FormBuilder, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { MirroredForm } from '../ticket-shared/mirrored-form';
import { NgFor, NgIf, DatePipe } from '@angular/common';
import { FilterPipe } from '../../../../pipes/filter.pipe';

@Component({
    selector: 'app-report',
    templateUrl: './report.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styles: [],
    imports: [HdLoadingComponent, FormsModule, ReactiveFormsModule, NgFor, NgIf, DatePipe, FilterPipe]
})
export class ReportComponent implements OnInit, OnDestroy, DoCheck {
  search: any = "";

  // The filters are a reactive form that reads and writes the request that is sent to the server.
  filters: MirroredForm;

  constructor(public service: ApiService, formBuilder: FormBuilder, private route: ActivatedRoute, private router: Router) {
    this.filters = new MirroredForm(formBuilder.group({ tipoSolicitud: [''], fechaInicio: [''], fechaTermino: [''] }), () => this.request);
    if(this.service.getLevel(this.service.getUser().acceso) < 3 ){
      alert(this.service.messages.noPermissionToAccess);
      this.service.route.navigateByUrl('/');
    }else{
      this.clear()
    }
    
   }

  requests:any=[];
  request:any={};

  hubConnection: signalR.HubConnection;

  // Each screen opens its own real-time connection, so it closes it when the screen goes away.
  ngOnDestroy() {
    this.address?.unsubscribe();
    this.hubConnection.stop().catch(() => {});
  }

  ngDoCheck() { this.filters.sync(); }

  private address: Subscription;
  private searching: Subscription;
  private linked = false;

  ngOnInit() {
    if(this.service.getLevel(this.service.getUser().acceso) >= 3){
      this.address = followQuery(this.route, this.router, ['tipo', 'desde', 'hasta'], ([tipo, desde, hasta]) => this.readLink(tipo, desde, hasta));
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

    if( component=='session' && idEmpresa == this.service.getUser().idEmpresa && idUsuario == this.service.getUser().id  ){
      if(idOther == 0 ){
        alert(this.service.messages.userDisabled);
        this.service.closeSession();
      }

    }
    })

    this.hubConnection.start().catch(err => console.error(err.toString()));
  }

  // Fills the filters with what the address says (tipo=taller|domicilio, desde and hasta=yyyy-mm-dd) and searches when that is enough.
  // What is not understood is left empty.
  private readLink(tipo: string | null, desde: string | null, hasta: string | null){
    const asked = tipo !== null || desde !== null || hasta !== null;
    // Opening the screen without a link leaves it as it is; leaving a link empties it.
    if(!asked && !this.linked) return;
    this.linked = asked;
    this.searching?.unsubscribe();
    this.service.isLoading = false;
    this.clear();
    this.requests = [];
    this.search = '';

    const types = { taller: this.service.requestTypes.workshop, domicilio: this.service.requestTypes.onSite };
    this.request.tipoSolicitud = types[tipo] || '';
    if(this.isDate(desde)) this.request.fechaInicio = desde;
    if(this.isDate(hasta)) this.request.fechaTermino = hasta;
    if(this.request.tipoSolicitud || (this.request.fechaInicio && this.request.fechaTermino)) this.toSearch();
  }

  private isDate(value: string | null): boolean {
    const date = new Date(value + 'T00:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }

  toSearch(){
  

    if(this.service.validateTrim(this.request.tipoSolicitud) && this.service.validateTrim(this.request.fechaInicio)
    && this.service.validateTrim(this.request.fechaTermino)){
      this.service.notify(this.service.messages.titleRequiredFields,'Favor suministrar los datos para proceder con la consulta.','info');
      return false;
    } 
    else if(this.service.validateTrim(this.request.tipoSolicitud)  && (this.service.validateTrim(this.request.fechaInicio)
    || this.service.validateTrim(this.request.fechaTermino)  ) ){
      this.service.notify(this.service.messages.titleRequiredFields,'Favor suministrar las fechas para proceder con la consulta.','warning');
      return false;
    }

    this.service.isLoading = true;
    this.searching = this.service.post('Ticket/GetJsonTicket', this.request)
      .subscribe(res=>{
        this.requests = res;
        // console.table( this.requests )
        this.requests.forEach(element => {
          if(element.horaInicio != null)element.horaInicio = element.horaInicio; //this.service.fillZeroWithNumber(element.horaInicio/*.value.hours*/) + ":" + this.service.fillZeroWithNumber(element.horaInicio.value.minutes) + ":" + this.service.fillZeroWithNumber(element.horaInicio.value.seconds); 
          if(element.horaTermino != null)element.horaTermino = element.horaTermino; //this.service.fillZeroWithNumber(element.horaTermino/*.value.hours*/) + ":" + this.service.fillZeroWithNumber(element.horaTermino.value.minutes) + ":" + this.service.fillZeroWithNumber(element.horaTermino.value.seconds); 
        });
        this.service.isLoading = false;
      },error => {
        this.service.handleHttpError(error);
        this.service.isLoading = false;
      });
  }

  clear(){
    this.request = {};
    this.request.tipoSolicitud = '';
    this.request.idEmpresa = this.service.getUser().idEmpresa;
  }

  exportCSV(){
    
    var comma =",";
    var enter = "\n";
    var file = "NO. SECUENCIA, TIPO SOLICITUD, TIPO SERVICIO, ESTADO, ATENDIDO POR, CLIENTE, FECHA CREACION, FECHA INICIAL, HORA INICIAL, FECHA TERMINO, HORA TERMINO, APROBADO POR" + enter;
 
    this.requests.forEach(e => {
      var fechaCreacion = this.service.isNull(e.fechaCreacion) !=""?this.service.isNull(e.fechaCreacion).split('T')[0]:"";
      var fechaInicial = this.service.isNull(e.fechaInicio) !=""?this.service.isNull(e.fechaInicio).split('T')[0]:"";
      var fechaFinal = this.service.isNull(e.fechaTermino) !=""?this.service.isNull(e.fechaTermino).split('T')[0]:"";
      var aprobadorPor = this.service.isNull(e.aprobadoPor) != ""?this.service.isNull(this.service.replaceAll(e.aprobadoPor,',',' ')):"";
      var horaInicio = this.service.isNull(e.horaInicio) !=""?this.service.setTime(this.service.isNull(e.horaInicio)):"";
      var horaTermino = this.service.isNull(e.horaTermino) !=""?this.service.setTime(this.service.isNull(e.horaTermino)):"";
      var atendidoPor = this.service.isNull(e.atendidoPor) !=""?this.service.isNull(this.service.replaceAll(e.atendidoPor,',',' ')):"";
      file += this.service.setEspecialPasted(e.noSecuencia) + comma + this.service.isNull(e.tipoSolicitud) + comma + this.service.isNull(e.tipoServicio) + comma + this.service.isNull(e.estado) + comma + atendidoPor + comma + this.service.isNull(this.service.replaceAll(e.cliente,',',' ')) + comma + fechaCreacion + comma + fechaInicial + comma + horaInicio + comma + fechaFinal + comma + horaTermino + comma + aprobadorPor + enter;
    });
   
    var universalBOM = "\uFEFF";
    var link = document.createElement('a');
    link.href = "data:text/csv; charset=utf-8," + encodeURIComponent(universalBOM+file);
    link.download = "reporte solicitudes " + new Date + ".csv";
    link.click();
  }
}
