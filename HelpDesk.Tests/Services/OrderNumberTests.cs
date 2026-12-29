using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Core.Services;
using HelpDesk.Infrastructure.Data;
using HelpDesk.Infrastructure.Repositories;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Moq;
using NUnit.Framework;
using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Services
{
    // The number people see on an order, on a real relational database (SQLite in a file): the in-memory one has no transactions.
    public class OrderNumberTests
    {
        private string _file;

        [SetUp]
        public void SetUp()
        {
            _file = Path.Combine(Path.GetTempPath(), $"helpdesk-{Guid.NewGuid():N}.db");
            using var db = Open();
            db.Database.EnsureCreated();
            db.Empresas.AddRange(
                new Empresa { Id = 1, RazonSocial = "Company A", Telefono = "1", Secuenciaticket = "1", Habilitado = true },
                new Empresa { Id = 2, RazonSocial = "Company B", Secuenciaticket = "1", Habilitado = true });
            db.Usuarios.Add(new Usuario { Id = 1, Nombre = "root", CuentaUsuario = "root", Acceso = "ROOT", IdEmpresa = 1, Contrasena = "x", NumDocumento = "0", Habilitado = true });
            db.SaveChanges();
        }

        [TearDown]
        public void TearDown()
        {
            SqliteConnection.ClearAllPools();
            File.Delete(_file);
        }

        private HelpDeskDBContext Open(params IInterceptor[] interceptors)
        {
            return new HelpDeskDBContext(new DbContextOptionsBuilder<HelpDeskDBContext>().UseSqlite($"Data Source={_file}").AddInterceptors(interceptors).Options);
        }

        private static async Task<Solicitud> Create(HelpDeskDBContext db, int company = 1)
        {
            var service = new TicketService(new UnitOfWork(db), Mock.Of<ICurrentUser>(), Mock.Of<ISecretProtector>());
            var (order, _) = await service.CreateTicket(new Solicitud { IdEmpresa = company, IdCliente = 1, TipoSolicitud = "Servicio Taller", TipoServicio = "Contrato", Estado = "Abierto" });
            return order;
        }

        private async Task<string> CreateNumber(int company = 1)
        {
            using var db = Open();
            return (await Create(db, company)).NoSecuencia;
        }

        private T Read<T>(Func<HelpDeskDBContext, T> read)
        {
            using var db = Open();
            return read(db);
        }

        // Runs something once, when the save it is attached to is about to start: another person who saves in between.
        private class JustBeforeSaving : SaveChangesInterceptor
        {
            private Func<Task> _action;
            public JustBeforeSaving(Func<Task> action) { _action = action; }

            public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            {
                var action = _action;
                _action = null;
                if (action != null) await action();
                return result;
            }
        }

        [Test]
        public async Task EachCompanyHasItsOwnNumbers()
        {
            Assert.AreEqual("1", await CreateNumber(1));
            Assert.AreEqual("2", await CreateNumber(1));
            Assert.AreEqual("1", await CreateNumber(2), "the numbers of one company do not depend on another");
        }

        [Test]
        public async Task AnOrderSavedInBetween_KeepsItsNumber_AndTheOtherTakesTheNext()
        {
            string inBetween = null;
            using var db = Open(new JustBeforeSaving(async () => inBetween = await CreateNumber()));

            var order = await Create(db);

            Assert.AreEqual("1", inBetween);
            Assert.AreEqual("2", order.NoSecuencia);
            Assert.AreEqual(new[] { "1", "2" }, Read(x => x.Solicitudes.OrderBy(s => s.Id).Select(s => s.NoSecuencia).ToArray()), "each order is saved once");
            Assert.AreEqual("3", Read(x => x.Empresas.Single(e => e.Id == 1).Secuenciaticket));
        }

        [Test]
        public async Task ManyOrdersAtTheSameTime_GetDifferentNumbers()
        {
            const int count = 20;
            var numbers = await Task.WhenAll(Enumerable.Range(0, count).Select(_ => Task.Run(() => CreateNumber())));

            var expected = Enumerable.Range(1, count).ToArray();
            CollectionAssert.AreEquivalent(expected, numbers.Select(int.Parse));
            CollectionAssert.AreEquivalent(expected, Read(x => x.Solicitudes.Select(s => s.NoSecuencia).ToArray()).Select(int.Parse));
        }

        [Test]
        public async Task ACounterBehindTheOrders_DoesNotRepeatANumber()
        {
            for (var i = 0; i < 3; i++) await CreateNumber();
            Read(x => { x.Empresas.Single(e => e.Id == 1).Secuenciaticket = "2"; return x.SaveChanges(); });

            Assert.AreEqual("4", await CreateNumber());
            Assert.AreEqual("5", await CreateNumber());
        }

        [Test]
        public async Task ACounterMovedForward_IsRespected()
        {
            await CreateNumber();
            Read(x => { x.Empresas.Single(e => e.Id == 1).Secuenciaticket = "1000"; return x.SaveChanges(); });

            Assert.AreEqual("1000", await CreateNumber());
        }

        [Test]
        public async Task CreatingAnOrder_DoesNotUndoAChangeOfTheCompanySavedInBetween()
        {
            using var db = Open(new JustBeforeSaving(() => Task.FromResult(Read(x => { x.Empresas.Single(e => e.Id == 1).Telefono = "2"; return x.SaveChanges(); }))));

            await Create(db);

            Assert.AreEqual("2", Read(x => x.Empresas.Single(e => e.Id == 1).Telefono));
        }

        [Test]
        public async Task TheCompanyCanStillBeSaved_WithAnotherCounter()
        {
            using var db = Open();
            var service = new BusinessService(new UnitOfWork(db), Mock.Of<ICurrentUser>(u => u.IsAuthenticated == true && u.Id == 1), Mock.Of<ISecretProtector>(), Mock.Of<ICompanyNotices>());

            Assert.IsTrue(await service.UpdateBusiness(1, new Empresa { Id = 1, RazonSocial = "Renamed", Secuenciaticket = "50", Habilitado = true }));

            var stored = Read(x => x.Empresas.Single(e => e.Id == 1));
            Assert.AreEqual("Renamed", stored.RazonSocial);
            Assert.AreEqual("50", stored.Secuenciaticket);
        }

        [Test]
        public void SavingACompanyThatIsNotThere_StillFails()
        {
            using var db = Open();
            var unitOfWork = new UnitOfWork(db);
            unitOfWork.BusinessRepository.Update(new Empresa { Id = 99, RazonSocial = "Nobody", Secuenciaticket = "1" });

            Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => unitOfWork.SaveChangeAsync());
        }
    }
}
