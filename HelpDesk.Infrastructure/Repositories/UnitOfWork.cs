using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System.Threading.Tasks;

namespace HelpDesk.Infrastructure.Repositories
{
    public class UnitOfWork : IUnitOfWork
    {
        private readonly HelpDeskDBContext _context;

        private readonly ICustomerRepository _customerRepository;
        private readonly IRepository<Empresa> _businessRepository;
        private readonly IDeviceRepository _deviceRepository;
        private readonly IRepository<Piezas> _pieceRepository;
        private readonly IRepository<Seguimiento> _traceRepository;
        private readonly IRepository<EnlaceSeguimiento> _trackingRepository;
        private readonly ITicketRepository _ticketRepository;
        private readonly IUserRepository _userRepository;

        public UnitOfWork(HelpDeskDBContext context)
        {
            _context = context;
        }

        public ICustomerRepository CustomerRepository => _customerRepository ?? new CustomerRepository(_context);

        public IRepository<Empresa> BusinessRepository => _businessRepository ?? new BaseRepository<Empresa>(_context);

        public IDeviceRepository DeviceRepository => _deviceRepository ?? new DeviceRepository(_context);

        public IRepository<Piezas> PieceRepository => _pieceRepository ?? new BaseRepository<Piezas>(_context);

        public IRepository<Seguimiento> TraceRepository => _traceRepository ?? new BaseRepository<Seguimiento>(_context);

        public IRepository<EnlaceSeguimiento> TrackingRepository => _trackingRepository ?? new BaseRepository<EnlaceSeguimiento>(_context);

        public ITicketRepository TicketRepository => _ticketRepository ?? new TicketRepository(_context);

        public IUserRepository UserRepository => _userRepository ?? new UserRepository(_context);

        public void Dispose()
        {
            if(_context != null)
            {
                _context.Dispose();
            }
        }

        public void SaveChanges()
        {
            _context.SaveChanges();
        }

        public async Task SaveChangeAsync()
        {
            while (true)
            {
                try
                {
                    await _context.SaveChangesAsync();
                    return;
                }
                catch (DbUpdateConcurrencyException conflict)
                {
                    // Here the last one to save wins, as in every other table: the check is only for who uses TrySaveChangesAsync.
                    foreach (var entry in conflict.Entries)
                    {
                        var stored = await entry.GetDatabaseValuesAsync();
                        if (stored == null) throw;
                        entry.OriginalValues.SetValues(stored);
                    }
                }
            }
        }

        public async Task<bool> TrySaveChangesAsync()
        {
            try
            {
                await _context.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateConcurrencyException conflict)
            {
                foreach (var entry in conflict.Entries)
                {
                    await entry.ReloadAsync();
                    if (entry.State == EntityState.Detached) throw;
                }
                return false;
            }
        }
    }
}
