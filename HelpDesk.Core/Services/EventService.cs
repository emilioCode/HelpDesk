using HelpDesk.Core.CustomEntities;
using HelpDesk.Core.Dictionaries;
using HelpDesk.Core.Interfaces;
using HelpDesk.Core.Security;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using HelpDesk.Core.Constants;

namespace HelpDesk.Core.Services
{
    public class EventService : IEventService
    {
        private readonly IUnitOfWork _unitOfWork;
        private readonly ICurrentUser _currentUser;
        public EventService(IUnitOfWork unitOfWork, ICurrentUser currentUser)
        {
            _unitOfWork = unitOfWork;
            _currentUser = currentUser;
        }
        // The active technicians of the company of the signed-in user, with or without orders. For moderators and above.
        public IEnumerable<EventTechnician> GetTechnicians()
        {
            _currentUser.RequireLevel(RoleLevel.Moderator);
            var companyId = _currentUser.CompanyId;
            return _unitOfWork.UserRepository.Query()
                .Where(u => u.IdEmpresa == companyId && u.Acceso == Roles.Technician && u.Habilitado == true)
                .OrderBy(u => u.Nombre).ThenBy(u => u.Id)
                .Select(u => new EventTechnician { id = u.Id, nombre = u.Nombre })
                .ToList();
        }

        public async Task<IEnumerable<Event>> GetEvent(int userId)
        {
            userId = _currentUser.ResolveUserId(userId);
            var user = await _unitOfWork.UserRepository.GetById(userId);
            var users = _unitOfWork.UserRepository.GetAll().ToList();
            var events = new List<Event>();
            var orders = _unitOfWork.TicketRepository.Query().Where(rq => rq.IdEmpresa == user.IdEmpresa);
            if (Levels.AccessLevel[user.Acceso] < Levels.AccessLevel[Roles.Moderator]) orders = orders.Where(rq => rq.IdUsuario == user.Id);

            // One query for all the customers and one for all the devices of those orders, not one per order.
            var customers = _unitOfWork.CustomerRepository.Query()
                .Where(c => c.IdEmpresa == user.IdEmpresa && orders.Any(rq => rq.IdCliente == c.Id))
                .Select(c => new EventCustomer { id = c.Id, nombre = c.Nombre })
                .ToDictionary(c => c.id);
            // The same rule as the order screens and reports: every device the order has. Removing a device deletes it, so its
            // Habilitado value is not looked at.
            var devices = _unitOfWork.DeviceRepository.Query()
                .Where(d => d.IdEmpresa == user.IdEmpresa && orders.Any(rq => rq.Id == d.IdSolicitud))
                .OrderBy(d => d.Id)
                .ToList()
                .ToLookup(d => d.IdSolicitud, d => new EventDevice { id = d.Id, descripcion = d.Descripcion, marca = d.Marca, modelo = d.Modelo, noSerial = d.NoSerial });

            orders.OrderBy(rq => rq.Id).ToList().ForEach(rq =>
            {
                int HH = 0;
                int mm = 0;
                int ss = 0;

                HH = rq.HoraInicio.HasValue ? rq.HoraInicio.Value.Hours : 0;
                mm = rq.HoraInicio.HasValue ? rq.HoraInicio.Value.Minutes : 0;
                ss = rq.HoraInicio.HasValue ? rq.HoraInicio.Value.Seconds : 0;

                DateTime? fmtStart = rq.FechaInicio.HasValue ? new DateTime(rq.FechaInicio.Value.Year, rq.FechaInicio.Value.Month, rq.FechaInicio.Value.Day, HH, mm, ss) : rq.FechaInicio;

                HH = rq.HoraTermino.HasValue ? rq.HoraTermino.Value.Hours : 0;
                mm = rq.HoraTermino.HasValue ? rq.HoraTermino.Value.Minutes : 0;
                ss = rq.HoraTermino.HasValue ? rq.HoraTermino.Value.Seconds : 0;

                DateTime? fmtEnd = rq.FechaTermino.HasValue ? new DateTime(rq.FechaTermino.Value.Year, rq.FechaTermino.Value.Month, rq.FechaTermino.Value.Day, HH, mm, ss) : rq.FechaTermino;

                events.Add(new Event
                {
                    id = rq.Id,
                    title = $"{rq.TipoSolicitud} No.{rq.NoSecuencia} | Estado: {rq.Estado}",
                    user = users.Where(x => x.Id == rq.IdUsuario).Select(x => new EventUser { id = x.Id, nombre = x.Nombre, acceso = x.Acceso }).SingleOrDefault(),
                    ticket = rq,
                    start = fmtStart,
                    end = fmtEnd,
                    customer = customers.GetValueOrDefault(rq.IdCliente),
                    devices = devices[rq.Id].ToList()
                });
            });
            return events;
        }
    }
}
