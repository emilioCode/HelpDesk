using HelpDesk.Core.CustomEntities;
using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Core.Rules;
using HelpDesk.Core.Exceptions;
using HelpDesk.Core.Security;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using HelpDesk.Core.Constants;

namespace HelpDesk.Core.Services
{
    public class TicketService : ITicketService
    {
        private readonly IUnitOfWork _unitOfWork;
        private readonly ICurrentUser _currentUser;
        private readonly ISecretProtector _secretProtector;
        public TicketService(IUnitOfWork unitOfWork, ICurrentUser currentUser, ISecretProtector secretProtector)
        {
            _unitOfWork = unitOfWork;
            _currentUser = currentUser;
            _secretProtector = secretProtector;
        }

        public async Task<(Solicitud, EmailMessage)> CreateTicket(Solicitud ticket)
        {
            EmailMessage emailMessage = null;
            await EnsureCanCreate(ticket);
            var business = await _unitOfWork.BusinessRepository.GetById(ticket.IdEmpresa);

            ticket.IdUsuario = ticket.IdUsuario < 1 ? 0 : ticket.IdUsuario;
            ticket.FechaCreacion = BusinessClock.Now.Date;
            ValidateDates(ticket, ticket.FechaCreacion);
            ticket.Habilitado = true;
            await _unitOfWork.TicketRepository.Add(ticket);
            // The order and the next number are saved together, and only if nobody took the number in the meantime: then the counter
            // is read again and the order gets the number that follows.
            do
            {
                ticket.NoSecuencia = NextNumber(business);
                business.Secuenciaticket = (Convert.ToInt32(ticket.NoSecuencia) + 1).ToString();
            } while (!await _unitOfWork.TrySaveChangesAsync());

            var customer = await _unitOfWork.CustomerRepository.GetById(ticket.IdCliente);
            var user = await _unitOfWork.UserRepository.GetById(ticket.IdUsuario);

            if (ticket.IdUsuario != 0)
            {
                var subject = $"Notificación HelpDesk - Orden No.{ticket.NoSecuencia}";

                var discrepancia = ticket.TipoSolicitud == RequestTypes.Workshop ? "Observaciones" : "Falla";
                var body = $@"<div>
                                {business.RazonSocial}<br>
                                Orden de servicio técnico asignado: <b><i>{user.Nombre}</i></b><br>
                                Fecha: <b><i>{ticket.FechaCreacion.ToString("dd/MM/yyyy")}</i></b><br>
                                Orden: <b><i>{ticket.NoSecuencia}</i></b><br>
                                Clientes: <b><i>{customer.Nombre}</i></b><br>
                                {discrepancia}: <b><i>{ticket.Descripcion}</i></b><br>
                            </div>";
                
                emailMessage = new EmailMessage
                {
                    Body = body,
                    Subject = subject,
                    ReceptorEmail = user.Correo,
                    Host = business.Host,
                    Port = Convert.ToInt32(business.Port),
                    EmisorEmail = business.Correo,
                    PasswordEmail = _secretProtector.Unprotect(business.Contrasena)
                };
            }
            return (ticket, emailMessage);
        }

        public async Task<Metric> GetMetricsByUserId(int userId)
        {
            userId = _currentUser.ResolveUserId(userId);
            var user = await _unitOfWork.UserRepository.GetById(userId);
            var ticketsByUser = _unitOfWork.TicketRepository.GetTicketsByUserId(user.Id);
            var ticketsByBusiness = _unitOfWork.TicketRepository.GetAll().Where(x => x.IdEmpresa == user.IdEmpresa);
            var abiertos = ticketsByUser.Where(e => e.Estado.ToUpper() == TicketStatus.Upper.Open).Count();
            var enproceso = ticketsByUser.Where(e =>e.Estado.ToUpper() == TicketStatus.Upper.InProgress).Count();
            var completados = ticketsByUser.Where(e => e.Estado.ToUpper() == TicketStatus.Upper.Completed && e.AprobadoPor != null).Count();
            var costumers = _unitOfWork.CustomerRepository.GetByBusinessId(user.IdEmpresa, true).ToList().Count();
            var waitingToAttend = user.Acceso == Roles.Technician ? 0 : ticketsByBusiness.Where(e => e.IdUsuario < 1 && e.Estado.ToUpper() != TicketStatus.Upper.Completed).Count();
            var waiting2ToAttend = user.Acceso == Roles.Technician ? 0 : ticketsByBusiness.Where(e => e.IdUsuario < 1 && e.Estado.ToUpper() != TicketStatus.Upper.Completed && e.TipoSolicitud == RequestTypes.Workshop).Count();
            var waiting3ToAttend = user.Acceso == Roles.Technician ? 0 : ticketsByBusiness.Where(e => e.IdUsuario < 1 && e.Estado.ToUpper() != TicketStatus.Upper.Completed && e.TipoSolicitud == RequestTypes.OnSite).Count();
            var finished = user.Acceso == Roles.Technician ? 0 : ticketsByBusiness.Where(e =>e.Estado.ToUpper() == TicketStatus.Upper.Completed && e.AprobadoPor != null).Count();
            var finishedToAttend = user.Acceso == Roles.Technician ? 0 : ticketsByBusiness.Where(e => e.Estado.ToUpper() == TicketStatus.Upper.Completed && e.AprobadoPor == null).Count();

            var metrics = new Metric
            {
                Abiertos = abiertos,
                Enproceso = enproceso,
                Completados = completados,
                Costumers = costumers,
                WaitingToAttend = waitingToAttend,
                Waiting2ToAttend = waiting2ToAttend,
                Waiting3ToAttend = waiting3ToAttend,
                Finished = finished,
                FinishedToAttend = finishedToAttend
            };
            return metrics;
        }

        public IEnumerable<SummaryInformation> GetSummaryInformation(Solicitud ticket)
        {
            if (_currentUser.IsAuthenticated) ticket.IdEmpresa = _currentUser.CompanyId;
            var tickets = _unitOfWork.TicketRepository.GetAll().ToList();
            var users = _unitOfWork.UserRepository.GetAll().ToList();
            var customers = _unitOfWork.CustomerRepository.GetAll().ToList();
            var response = (from sol in tickets
                            where sol.IdEmpresa == ticket.IdEmpresa
                            && (sol.NoSecuencia == ticket.NoSecuencia || ticket.NoSecuencia == "" || ticket.NoSecuencia == null)
                            && (sol.TipoSolicitud == ticket.TipoSolicitud || ticket.TipoSolicitud == null || ticket.TipoSolicitud == "")
                            && ((sol.FechaCreacion >= ticket.FechaInicio && sol.FechaCreacion <= ticket.FechaTermino) || ticket.FechaInicio == null || ticket.FechaTermino == null)
                            select new SummaryInformation
                            {
                                Id = sol.Id,
                                NoSecuencia = sol.NoSecuencia,
                                FechaCreacion = sol.FechaCreacion,
                                FechaInicio = sol.FechaInicio,
                                HoraInicio = sol.HoraInicio,
                                FechaTermino = sol.FechaTermino,
                                HoraTermino = sol.HoraTermino,
                                AtendidoPor = users.Where(e => e.Id == sol.IdUsuario).SingleOrDefault() != null ? users.Where(e => e.Id == sol.IdUsuario).SingleOrDefault().CuentaUsuario : null,
                                Cliente = customers.Where(e => e.Id == sol.IdCliente).SingleOrDefault() != null ? customers.Where(e => e.Id == sol.IdCliente).SingleOrDefault().Nombre : null,
                                TipoSolicitud = sol.TipoSolicitud,
                                TipoServicio = sol.TipoServicio,
                                Estado = sol.Estado,
                                AprobadoPor = users.Where(e => e.Id == sol.AprobadoPor).SingleOrDefault() != null ? users.Where(e => e.Id == sol.AprobadoPor).SingleOrDefault().CuentaUsuario : null,
                                IdEmpresa = sol.IdEmpresa
                            });
            
            return response;
        }

        public IEnumerable<Solicitud> GetTicketBySecuencialNumber(string secuencialNumber)
        {
            return _unitOfWork.TicketRepository.GetAll().Where(e => e.NoSecuencia == secuencialNumber && (!_currentUser.IsAuthenticated || e.IdEmpresa == _currentUser.CompanyId));
        }

        public async Task<IEnumerable<SolicitudT>> GetTicketsByIdAndCondition(int id, string option)
        {
            if (option is null)
            {
                throw new Exception(Messages.OptionRequired);
            }
            id = _currentUser.ResolveUserId(id);
            option = option.ToLower();
            var container = new List<Solicitud>();

            if (option == "unique")
            {
                var tickets = _unitOfWork.TicketRepository.GetTicketsByUserId(id);
                container.AddRange(tickets);
            }
            else if (option == "*" || option == "all")
            {
                var user = await _unitOfWork.UserRepository.GetById(id);
                switch (user.Acceso)
                {
                    case Roles.Root:
                    case Roles.Admin:
                    case Roles.Moderator:
                        var list = _unitOfWork.TicketRepository.GetAll().Where(u => u.IdEmpresa == user.IdEmpresa).OrderByDescending(x => x.Id);
                        container.AddRange(list);
                        break;
                    case Roles.Technician:
                    default:
                        break;
                }
            }
            var customers = _unitOfWork.CustomerRepository.GetAll();
            var devices = _unitOfWork.DeviceRepository.GetAll();

            var containerTicket = new List<SolicitudT>();

            container.ForEach(e =>
            {
                var customer = customers.Where(x => x.Id == e.IdCliente).First();
                var codes1 = customer.Nombre + ", " + customer.Contacto;
                var eq = devices.Where(x => x.Id == e.IdCliente).ToList();
                var codes2 = "";
                eq.ForEach(r =>
                {
                    codes2 = codes2 + r.NoSerial + ", ";
                });

                containerTicket.Add(new SolicitudT
                {
                    Id = e.Id,
                    NoSecuencia = e.NoSecuencia,
                    FechaCreacion = e.FechaCreacion,
                    FechaInicio = e.FechaInicio,
                    HoraInicio = e.HoraInicio,
                    HoraTermino = e.HoraTermino,
                    FechaTermino = e.FechaTermino,
                    IdUsuario = e.IdUsuario,
                    IdCliente = e.IdCliente,
                    TipoSolicitud = e.TipoSolicitud,
                    TipoServicio = e.TipoServicio,
                    Estado = e.Estado,
                    IdEmpresa = e.IdEmpresa,
                    Descripcion = e.Descripcion,
                    AprobadoPor = e.AprobadoPor,
                    Habilitado = e.Habilitado,
                    cliente = customer.Nombre,
                    claves = codes1 + ", " + codes2
                });
            });
            return containerTicket.AsEnumerable();
        }

        // The number of the counter of the company or, when an order of the company already has it, the next free one. The counter can be
        // behind the orders: it is edited in the window of the company, and saving a window opened a while ago puts an old value back.
        private string NextNumber(Empresa business)
        {
            var number = string.IsNullOrEmpty(business.Secuenciaticket) ? "1" : business.Secuenciaticket;
            var orders = _unitOfWork.TicketRepository.Query().Where(x => x.IdEmpresa == business.Id);
            if (!orders.Any(x => x.NoSecuencia == number)) return number;

            var used = orders.Select(x => x.NoSecuencia).ToHashSet();
            while (used.Contains(number)) number = (Convert.ToInt32(number) + 1).ToString();
            return number;
        }

        // Company, customer and assignee must belong to the signed-in user's company, and a technician only creates tickets for themselves.
        private async Task EnsureCanCreate(Solicitud ticket)
        {
            if (!_currentUser.IsAuthenticated) return;
            ticket.IdEmpresa = _currentUser.CompanyId;
            await RequireSameCompany(await _unitOfWork.CustomerRepository.GetById(ticket.IdCliente));
            if (ticket.IdUsuario > 0)
            {
                if (_currentUser.Level < RoleLevel.Moderator && ticket.IdUsuario != _currentUser.Id) throw new AccessDeniedException();
                await RequireSameCompany(await _unitOfWork.UserRepository.GetById(ticket.IdUsuario));
            }
        }

        // What each role may do with an existing ticket, and the fields a client is never allowed to change.
        private async Task ApplyCurrentUserRules(Solicitud ticket, string action)
        {
            if (!_currentUser.IsAuthenticated || action == "NOCHANGEPLEASE") return;

            var persisted = _unitOfWork.TicketRepository.GetAll().FirstOrDefault(x => x.Id == ticket.Id);
            if (persisted == null) throw new AccessDeniedException();
            _currentUser.RequireCompany(persisted.IdEmpresa);

            if (action == "USUARIO" || action == "APROBAR")
            {
                _currentUser.RequireLevel(RoleLevel.Moderator);
            }
            else if (_currentUser.Level < RoleLevel.Moderator && persisted.IdUsuario != _currentUser.Id)
            {
                throw new AccessDeniedException();
            }

            ticket.IdEmpresa = persisted.IdEmpresa;
            ticket.NoSecuencia = persisted.NoSecuencia;
            ticket.FechaCreacion = persisted.FechaCreacion;
            ticket.AprobadoPor = action == "APROBAR" ? (int?)_currentUser.Id : persisted.AprobadoPor;
            if (action != "USUARIO")
            {
                ticket.IdUsuario = persisted.IdUsuario;
            }
            else if (ticket.IdUsuario > 0)
            {
                await RequireSameCompany(await _unitOfWork.UserRepository.GetById(ticket.IdUsuario));
            }
            if (ticket.IdCliente != persisted.IdCliente)
            {
                await RequireSameCompany(await _unitOfWork.CustomerRepository.GetById(ticket.IdCliente));
            }
        }

        private Task RequireSameCompany(ICompanyEntity entity)
        {
            if (entity == null) throw new AccessDeniedException();
            _currentUser.RequireCompany(entity.IdEmpresa);
            return Task.CompletedTask;
        }

        private static void ValidateDates(Solicitud ticket, DateTime creationDate)
        {
            var error = TicketDateRules.Validate(creationDate, ticket.FechaInicio, ticket.HoraInicio, ticket.FechaTermino, ticket.HoraTermino);
            if (error != null)
            {
                throw new Exception(error);
            }
        }

        public async Task<(Solicitud, EmailMessage)> UpdateTicket(Solicitud ticket, string action)
        {
            EmailMessage emailMessage = null;
            if (string.IsNullOrEmpty(action))
            {
                throw new Exception("Debe seleccionar una acción.");
            }
            await ApplyCurrentUserRules(ticket, action);
            //ticket = await _unitOfWork.TicketRepository.GetById(ticket.Id);
            var business = await _unitOfWork.BusinessRepository.GetById(ticket.IdEmpresa);
            var user = await _unitOfWork.UserRepository.GetById(ticket.IdUsuario);
            var customer = await _unitOfWork.CustomerRepository.GetById(ticket.IdCliente);

            if (action != "USUARIO" && action != "APROBAR" && action != "NOCHANGEPLEASE")
            {
                var creationDate = _unitOfWork.TicketRepository.GetAll().Where(x => x.Id == ticket.Id).Select(x => x.FechaCreacion).FirstOrDefault();
                ValidateDates(ticket, creationDate);
            }

            if (action is "ESTADO")
            {
                DateTime today = DateTime.Now.Date;
                TimeSpan time = DateTime.Now.TimeOfDay;
                ticket.Estado = ticket.Estado;
                switch (ticket.Estado.ToUpper())
                {
                    case TicketStatus.Upper.Open:
                        ticket.AprobadoPor = null;
                        break;
                    case TicketStatus.Upper.InProgress:
                        ticket.AprobadoPor = null;
                        break;
                    case TicketStatus.Upper.Completed:
                        if (ticket.FechaInicio is null || ticket.HoraInicio is null
                            || ticket.FechaTermino is null || ticket.HoraTermino is null)
                        {
                            action = "NOCHANGEPLEASE";
                            throw new Exception(TicketDateRules.DatesRequired);
                            //res = new ObjectResponse
                            //{
                            //    code = "5",
                            //    title = "Datos requeridos",
                            //    icon = "warning",
                            //    message = "Favor completar los campos correspondientes a las fechas y horas",
                            //    data = context.Solicitudes.Find(ticket.Id)
                            //};
                            //return new JsonResult(res);
                        }
                        else if (ticket.FechaInicio > ticket.FechaTermino ||
                        (ticket.FechaInicio == ticket.FechaTermino && ticket.HoraInicio > ticket.HoraTermino))
                        {
                            action = "NOCHANGEPLEASE";
                            throw new Exception(TicketDateRules.EndBeforeStart);
                            //res = new ObjectResponse
                            //{
                            //    code = "5",
                            //    title = "Fecha y hora no coinciden",
                            //    icon = "warning",
                            //    message = "Favor verificar la fecha y hora de inicio con la fecha y hora de termino. Este ultimo debe ser posterior a la fecha de inicio.",
                            //    data = context.Solicitudes.Find(ticket.Id)
                            //};
                            //return new JsonResult(res);
                        }
                        break;
                    default:
                        break;
                }

            }
            else if (action is "USUARIO")
            {
                //ticket.IdUsuario = ticket.IdUsuario;

                var subject = $"Orden asignada No.{ticket.NoSecuencia}";
                var discrepancia = ticket.TipoSolicitud == RequestTypes.Workshop ? "Observaciones" : "Falla";
                var body = $@"<div>
                                {business.RazonSocial}<br>
                                Orden de servicio técnico asignado: <b><i>{user.Nombre}</i></b><br>
                                Fecha: <b><i>{ticket.FechaCreacion.ToString("dd/MM/yyyy")}</i></b><br>
                                Orden: <b><i>{ticket.NoSecuencia}</i></b><br>
                                Clientes: <b><i>{customer.Nombre}</i></b><br>
                                {discrepancia}: <b><i>{ticket.Descripcion}</i></b><br>
                            </div>";

                emailMessage = new EmailMessage
                {
                    Body = body,
                    Subject = subject,
                    ReceptorEmail = user.Correo,
                    Host = business.Host,
                    Port = Convert.ToInt32(business.Port),
                    EmisorEmail = business.Correo,
                    PasswordEmail = _secretProtector.Unprotect(business.Contrasena)
                };
                //var resp = MailClient.Send(business.Host, Convert.ToInt32(business.Port), System.Net.Mail.SmtpDeliveryMethod.Network, false,
                //true, business.Correo, business.Contrasena, user.Correo, subject, body, true);
            }
            else
            {
                ticket.FechaInicio = ticket.FechaInicio;
                ticket.HoraInicio = ticket.HoraInicio;
                ticket.FechaTermino = ticket.FechaTermino;
                ticket.HoraTermino = ticket.HoraTermino;
                ticket.AprobadoPor = ticket.AprobadoPor;

                ticket.Descripcion = ticket.Descripcion;
                ticket.TipoServicio = ticket.TipoServicio;
                ticket.TipoSolicitud = ticket.TipoSolicitud;
                ticket.IdCliente = ticket.IdCliente;


                if (action == "APROBAR")
                {
                    List<Equipo> equipos = _unitOfWork.DeviceRepository.GetAll().Where(e => e.IdEmpresa == ticket.IdEmpresa && e.IdSolicitud == ticket.Id && e.Habilitado == true).ToList();
                    var subject = $"{business.RazonSocial} - Orden No.{ticket.NoSecuencia}";
                    var activities = _unitOfWork.TraceRepository.GetAll().Where(s => s.IdEmpresa == ticket.IdEmpresa && s.IdSolicitud == ticket.Id && s.Etiquetado == true && s.Habilitado == true).ToList();
                    var style = "";

                    var body = style + $@"
                                    <!-- HEADER -->
                                    <header>
                                      <div class='row border-bottom border-dark pb-2'>
                                        <div class='col-6'>
                                          {(business.Image != null && business.Image.Length > 0 ? $"<img src='data:image/jpeg;base64,{Convert.ToBase64String(business.Image)}' class='logo' alt='{business.RazonSocial}'/>" : $"<h2>{business.RazonSocial}</h2>")}
                                        </div>

                                      </div>
                                      <div class='row py-2'>

                                        <div class='col-6'>";
                    // The company data is optional: only the lines that have a value are written.
                    foreach (var line in (business.Direccion ?? string.Empty).Split('\n').Where(l => !string.IsNullOrWhiteSpace(l)))
                    {
                        body = body + $"<p class='info'>{line}</p>";
                    }
                    if (!string.IsNullOrWhiteSpace(business.Telefono))
                    {
                        body = body + $"<p class='info'>Tel: {business.Telefono}</p>";
                    }
                    if (!string.IsNullOrWhiteSpace(business.Correo))
                    {
                        body = body + $"<p class='info'>E-mail: {business.Correo}</p>";
                    }

                    body = body + $@"</div>
                                        <div class='col-6 d-flex justify-content-end align-items-top py-2'>
                                          {(string.IsNullOrWhiteSpace(business.Rnc) ? string.Empty : $"<p class='info'>RNC: {business.Rnc}</p>")}
                                        </div>
                                      </div>
                                    </header>
                                <!-- HEADER -->";

                    body = body + $@"<div class='col-6 d-flex justify-content-end align-items-center'>
                                          <div class='service-order'>Les informamos que la orden de servicio No. <span class='service-order--number'>{ticket.NoSecuencia}</span> ha sido concluida.</div>
                                        </div>";
                    if (equipos.Count() > 0)
                    {
                        body += $@"
                              <h2>Equipos</h2>
                        <table border='1'>
                          <tr>
                            <th >Descripción</th>
                            <th>Marca</th>
                            <th >Modelo</th>
                            <th >No. Serial</th>
                          </tr>
                          <tr>";
                        equipos.ForEach(e =>
                        {
                            body += $@"                            
                             <td>{e.Descripcion}</td>
                            <td >{e.Marca}</td>
                            <td >{e.Modelo}</td>
                            <td>{e.NoSerial}</td>";
                        });

                        body += @"</tr>
                        </table>";

                        if (activities.Count > 0)
                        {


                            body += @"<h2>Actividades Realizadas</h2>
                                            <ul>";
                            activities.ForEach(a =>
                            {
                                body += $@"<li>{a.Texto}</li>";
                            });
                            body += @"</ul>";
                        }
                    }

                    // A customer without an e-mail address cannot be notified; the ticket is approved anyway.
                    if (!string.IsNullOrWhiteSpace(customer?.Correo))
                    {
                        emailMessage = new EmailMessage
                        {
                            Body = body,
                            Subject = subject,
                            ReceptorEmail = customer.Correo,
                            Host = business.Host,
                            Port = Convert.ToInt32(business.Port),
                            EmisorEmail = business.Correo,
                            PasswordEmail = _secretProtector.Unprotect(business.Contrasena)
                        };
                    }

                    //var resp = MailClient.Send(business.Host, Convert.ToInt32(business.Port), System.Net.Mail.SmtpDeliveryMethod.Network, false,
                    //        true, business.Correo, business.Contrasena, customer.Correo, subject, body, true);
                }
            }
            _unitOfWork.TicketRepository.Update(ticket);//context.Entry(ticket).State = Microsoft.EntityFrameworkCore.EntityState.Modified;
            if (action != "NOCHANGEPLEASE") await _unitOfWork.SaveChangeAsync();

            //var ticket_res = context.Solicitudes.Find(ticket.Id);


            //res = new ObjectResponse
            //{
            //    code = "1",
            //    title = "Saved",
            //    icon = "success",
            //    message = Messages.Updated,
            //    data = ticket_res
            //};

            return (ticket, emailMessage);
        }
    }
}
