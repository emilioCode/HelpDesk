using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using HelpDesk.Infrastructure.Data;
using System;
using System.Linq;
using System.Net;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // The calendar shows the name and the role of the technician of an order; nothing else of that person is sent.
    public class CalendarTests
    {
        private const int Unassigned = 20;
        private ApiFactory _api;

        [OneTimeSetUp]
        public void Start()
        {
            _api = new ApiFactory();
            _api.Seed();
            using var scope = _api.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HelpDeskDBContext>();
            db.Solicitudes.Add(ApiFactory.Ticket(Unassigned, "20", 1, 0, 1, DateTime.Now.Date));
            db.SaveChanges();
        }

        [OneTimeTearDown]
        public void Stop() => _api.Dispose();

        private async Task<JArray> Events(string account)
        {
            var client = await _api.ClientFor(account);
            var response = await client.PostAsync("/api/Event", ApiFactory.Json(new { id = 0 }));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return (JArray)JObject.Parse(await response.Content.ReadAsStringAsync())["data"];
        }

        private static int[] Ids(JArray events) => events.Select(e => (int)e["id"]).OrderBy(id => id).ToArray();

        private static void AssertTechnician(JArray events, int order, string name)
        {
            var user = (JObject)events.Single(e => (int)e["id"] == order)["user"];
            CollectionAssert.AreEquivalent(new[] { "nombre", "acceso" }, user.Properties().Select(p => p.Name));
            Assert.AreEqual(name, (string)user["nombre"]);
            Assert.AreEqual("TECNICO", (string)user["acceso"]);
        }

        [Test]
        public async Task AModerator_GetsTheOrdersOfTheCompany_WithTheNameAndRoleOfTheTechnician()
        {
            var events = await Events("mod");

            CollectionAssert.AreEqual(new[] { 1, 2, 4, 5, 10, 11, 12, 13, Unassigned }, Ids(events));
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
    }
}
