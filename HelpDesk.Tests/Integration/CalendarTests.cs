using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using HelpDesk.Core.Entities;
using HelpDesk.Infrastructure.Data;
using System;
using System.Linq;
using System.Net;
using System.Net.Http.Headers;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // What the calendar is told of each order: its technician, its customer and its devices, and nothing more of them.
    public class CalendarTests
    {
        private const int Unassigned = 20;
        private const int WithoutCustomer = 21;
        private const int CustomerOfAnotherCompany = 22;
        private ApiFactory _api;

        [OneTimeSetUp]
        public void Start()
        {
            _api = new ApiFactory();
            _api.Seed();
            using var scope = _api.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HelpDeskDBContext>();
            db.Solicitudes.Add(ApiFactory.Ticket(Unassigned, "20", 1, 0, 1, DateTime.Now.Date));
            db.Solicitudes.Add(ApiFactory.Ticket(WithoutCustomer, "21", 1, 5, 0, DateTime.Now.Date));
            db.Solicitudes.Add(ApiFactory.Ticket(CustomerOfAnotherCompany, "22", 1, 5, 2, DateTime.Now.Date));
            db.Equipos.AddRange(
                // A second device of order 1, disabled: the order screens show it, so the calendar does too.
                new Equipo { Id = 20, IdSolicitud = 1, IdEmpresa = 1, Descripcion = "Monitor", FallaReportada = "Sin imagen", Marca = "M", Modelo = "N", NoSerial = "A2", Habilitado = false },
                // A row of another company that points at an order of this one.
                new Equipo { Id = 21, IdSolicitud = 1, IdEmpresa = 2, Descripcion = "Foreign", FallaReportada = "-", Marca = "M", Modelo = "N", NoSerial = "B9", Habilitado = true });
            db.SaveChanges();
        }

        [OneTimeTearDown]
        public void Stop() => _api.Dispose();

        private async Task<JArray> Events(string account, string password = null)
        {
            var client = _api.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await _api.LoginAsync(account, password));
            var response = await client.PostAsync("/api/Event", ApiFactory.Json(new { id = 0 }));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return (JArray)JObject.Parse(await response.Content.ReadAsStringAsync())["data"];
        }

        private static int[] Ids(JArray events) => events.Select(e => (int)e["id"]).OrderBy(id => id).ToArray();

        private static void AssertTechnician(JArray events, int order, string name)
        {
            var user = (JObject)events.Single(e => (int)e["id"] == order)["user"];
            CollectionAssert.AreEquivalent(new[] { "id", "nombre", "acceso" }, user.Properties().Select(p => p.Name));
            Assert.AreEqual(name, (string)user["nombre"]);
            Assert.AreEqual(name == "tech1" ? 4 : 5, (int)user["id"]);
            Assert.AreEqual("TECNICO", (string)user["acceso"]);
        }

        [Test]
        public async Task AModerator_GetsTheOrdersOfTheCompany_WithTheNameAndRoleOfTheTechnician()
        {
            var events = await Events("mod");

            CollectionAssert.AreEqual(new[] { 1, 2, 4, 5, 10, 11, 12, 13, Unassigned, WithoutCustomer, CustomerOfAnotherCompany }, Ids(events));
            AssertTechnician(events, 1, "tech1");
            AssertTechnician(events, 2, "tech2");
        }

        [Test]
        public async Task ATechnician_GetsTheirOwnOrders_WithTheirNameAndRole()
        {
            var events = await Events("tech1");

            CollectionAssert.AreEqual(new[] { 1, 4, 5, 10, 11, 12, 13 }, Ids(events));
            foreach (var order in Ids(events)) AssertTechnician(events, order, "tech1");
        }

        [Test]
        public async Task AnOrderWithoutATechnician_ComesWithoutOne()
        {
            var order = (await Events("mod")).Single(e => (int)e["id"] == Unassigned);

            Assert.IsNull(order["user"]);
            Assert.AreEqual(Unassigned, (int)order["ticket"]["id"]);
        }

        private static JToken Order(JArray events, int id) => events.Single(e => (int)e["id"] == id);

        [Test]
        public async Task AnOrder_ComesWithItsCustomerAndItsDevices()
        {
            var order = Order(await Events("mod"), 1);

            Assert.IsTrue(JToken.DeepEquals(JObject.FromObject(new { id = 1, nombre = "Customer A" }), order["customer"]), order["customer"].ToString());
            var devices = JArray.FromObject(new[]
            {
                new { id = 1, descripcion = "Laptop", marca = "X", modelo = "Y", noSerial = "A1" },
                new { id = 20, descripcion = "Monitor", marca = "M", modelo = "N", noSerial = "A2" }
            });
            Assert.IsTrue(JToken.DeepEquals(devices, order["devices"]), order["devices"].ToString());
        }

        [TestCase(WithoutCustomer)]
        [TestCase(CustomerOfAnotherCompany)]
        public async Task AnOrderWithoutACustomerOfTheCompany_ComesWithANullOne_AndNoDevicesAsAnEmptyList(int id)
        {
            var order = (JObject)Order(await Events("mod"), id);

            Assert.IsTrue(order.ContainsKey("customer"));
            Assert.AreEqual(JTokenType.Null, order["customer"].Type);
            Assert.AreEqual(0, ((JArray)order["devices"]).Count);
        }

        [TestCase("admin", null)]
        [TestCase("root", "root")]   // seeded with a password of its own
        public async Task AnAdministratorAndRoot_GetTheSameOrdersAsAModerator(string account, string password)
        {
            CollectionAssert.AreEqual(Ids(await Events("mod")), Ids(await Events(account, password)));
        }

        [Test]
        public async Task ATechnician_GetsTheCustomerAndTheDevicesOfTheirOrders()
        {
            var order = Order(await Events("tech1"), 1);

            Assert.AreEqual("Customer A", (string)order["customer"]["nombre"]);
            CollectionAssert.AreEqual(new[] { 1, 20 }, order["devices"].Select(d => (int)d["id"]).ToArray());
        }

        [Test]
        public async Task AnotherCompany_GetsOnlyItsOwnOrdersCustomersAndDevices()
        {
            var events = await Events("adminb");

            CollectionAssert.AreEqual(new[] { 3 }, Ids(events));
            Assert.AreEqual("Customer B", (string)events[0]["customer"]["nombre"]);
            CollectionAssert.AreEqual(new[] { 2 }, events[0]["devices"].Select(d => (int)d["id"]).ToArray());
        }
    }
}
