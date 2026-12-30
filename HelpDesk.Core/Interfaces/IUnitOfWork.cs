using HelpDesk.Core.Entities;
using System;
using System.Threading.Tasks;

namespace HelpDesk.Core.Interfaces
{
    public interface IUnitOfWork : IDisposable
    {
        ICustomerRepository CustomerRepository { get; }
        IRepository<Empresa> BusinessRepository { get; }
        IDeviceRepository DeviceRepository { get; }
        IRepository<Piezas> PieceRepository { get; }
        IRepository<Seguimiento> TraceRepository { get; }
        IRepository<EnlaceSeguimiento> TrackingRepository { get; }
        ITicketRepository TicketRepository { get; }
        IUserRepository UserRepository { get; }

        void SaveChanges();
        Task SaveChangeAsync();
        // Saves only if nobody changed in the meantime the values that must not be overwritten (the order counter of a company).
        // When somebody did, nothing is saved, those rows are read again and the answer is false.
        Task<bool> TrySaveChangesAsync();
    }
}
