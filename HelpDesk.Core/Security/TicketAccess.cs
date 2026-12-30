using HelpDesk.Core.Entities;
using HelpDesk.Core.Exceptions;
using HelpDesk.Core.Interfaces;
using System.Linq;

namespace HelpDesk.Core.Security
{
    // Who may see and change an order and everything that hangs from it (devices, parts, activities, tracking link, reports):
    // a moderator or above, the orders of their company; a technician, only the ones assigned to them. An order without a
    // technician is therefore for moderators and above, who are the ones that assign it.
    public static class TicketAccess
    {
        public static bool CanAccessTicket(this ICurrentUser user, Solicitud ticket)
        {
            if (!user.IsAuthenticated) return true;
            return ticket != null
                && ticket.IdEmpresa == user.CompanyId
                && (user.Level >= RoleLevel.Moderator || ticket.IdUsuario == user.Id);
        }

        public static void EnsureTicketAccess(this ICurrentUser user, Solicitud ticket)
        {
            if (!user.CanAccessTicket(ticket)) throw new AccessDeniedException();
        }

        public static void EnsureTicketAccess(this ICurrentUser user, IUnitOfWork unitOfWork, int ticketId)
        {
            if (!user.IsAuthenticated) return;
            user.EnsureTicketAccess(unitOfWork.TicketRepository.Query().FirstOrDefault(t => t.Id == ticketId));
        }
    }
}
