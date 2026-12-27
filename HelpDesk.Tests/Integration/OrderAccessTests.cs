using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // Who may see and change an order and what hangs from it. Order 1 belongs to company 1 and is assigned to tech1;
    // it has device 1, part 1 and activity 1. Order 2 is of the same company, assigned to tech2.
    public class OrderAccessTests
    {
        private ApiFactory _api;

        [SetUp]
        public void SetUp()
        {
            _api = new ApiFactory(enforce: true);
            _api.Seed();
        }

        [TearDown]
        public void TearDown() => _api.Dispose();

        private static object Order(int id, string status = "en Proceso", int user = 4) => new
        {
            id, noSecuencia = id.ToString(), idEmpresa = 1, idUsuario = user, idCliente = 1, tipoSolicitud = "Servicio Taller",
            tipoServicio = "Garantía", estado = status, descripcion = "Changed"
        };

        private static object Device(int id, int order, string serial = "NEW") => new
        {
            id, idSolicitud = order, idEmpresa = 1, descripcion = "Changed", fallaReportada = "x", marca = "x", modelo = "x", noSerial = serial
        };

        private static object Part(int id, int order) => new { id, idSolicitud = order, idEmpresa = 1, cantidad = 9, noSerial = "NEW", descripcion = "Changed" };

        private static object Activity(int id, int order) => new { id, idSolicitud = order, idEmpresa = 1, idUsuario = 4, texto = "Changed", favorito = true, etiquetado = true, habilitado = true };

        // Every call that reads or changes order 1 or what hangs from it, the ones that delete after the ones that edit. Without a body it is a GET, or a POST when it starts with "POST ".
        private static readonly Dictionary<string, (string Url, object Body)> Calls = new Dictionary<string, (string Url, object Body)>
        {
            ["see the devices"] = ("/api/Device/1", null),
            ["add a device"] = ("/api/Device/PostOne", Device(0, 1)),
            ["add several devices"] = ("/api/Device/PostArray", new[] { Device(0, 1, "NEW1"), Device(0, 1, "NEW2") }),
            ["edit a device"] = ("/api/Device/Put", Device(1, 1)),
            ["edit a device from the inbox"] = ("/api/Device/Put/", Device(1, 1)),
            ["delete a device"] = ("POST /api/Device/Delete/1", null),
            ["see the parts"] = ("/api/Part/1/1", null),
            ["add a part"] = ("/api/Part", Part(0, 1)),
            ["edit a part"] = ("/api/Part/Put", Part(1, 1)),
            ["delete a part"] = ("POST /api/Part/Delete/1", null),
            ["see the activities"] = ("/api/Trace/1/1", null),
            ["add an activity"] = ("/api/Trace", Activity(0, 1)),
            ["mark an activity"] = ("/api/Trace/Put", Activity(1, 1)),
            ["show an activity to the customer"] = ("POST /api/Trace/Visible/1/true", null),
            ["edit the order"] = ("/api/Ticket/EDIT/EDITAR", Order(1)),
            ["change the status of the order"] = ("/api/Ticket/EDIT/ESTADO", Order(1)),
            ["get the tracking link"] = ("POST /api/Tracking/Link/1", null),
            ["send the tracking link"] = ("POST /api/Tracking/Email/1", null),
            ["revoke the tracking link"] = ("POST /api/Tracking/Revoke/1", null)
        };

        private static readonly string[] Reports = { "/OrderReport?value=1-1", "/OrderReport1?value=1-1", "/OrderReportF?value=1-1" };

        private static Task<HttpResponseMessage> Make(HttpClient client, string call)
        {
            var (url, body) = Calls[call];
            if (body != null) return client.PostAsync(url, ApiFactory.Json(body));
            return url.StartsWith("POST ") ? client.PostAsync(url.Substring(5), null) : client.GetAsync(url);
        }

        private string Stored() => _api.Query(db => JsonConvert.SerializeObject(new
        {
            orders = db.Solicitudes.OrderBy(x => x.Id).ToList(),
            devices = db.Equipos.OrderBy(x => x.Id).ToList(),
            parts = db.Piezas.OrderBy(x => x.Id).ToList(),
            activities = db.Seguimientos.OrderBy(x => x.Id).ToList(),
            links = db.EnlacesSeguimiento.OrderBy(x => x.Id).ToList()
        }));

        private async Task AssertRefused(HttpResponseMessage response, string before, string because)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode, because + ": " + body);
            StringAssert.Contains("\"title\":\"Acceso denegado\"", body, because);
            StringAssert.Contains("No tiene permisos para realizar esta operación.", body, because);
            Assert.AreEqual(before, Stored(), because + ": nothing changed");
        }

        // Makes every call as the account and checks that each one is refused and changes nothing.
        private async Task AssertAllRefused(string account)
        {
            var client = await _api.ClientFor(account);
            Assert.Multiple(async () =>
            {
                foreach (var call in Calls.Keys)
                {
                    var before = Stored();
                    await AssertRefused(await Make(client, call), before, account + ", " + call);
                }
            });
            Assert.AreEqual(0, _api.Mail.Sent.Count);
        }

        [Test]
        public Task ATechnician_IsRefused_OnTheOrderOfAnotherOne() => AssertAllRefused("tech2");

        [Test]
        public Task ATechnician_IsRefused_OnAnOrderWithoutATechnician()
        {
            _api.Query(db => { db.Solicitudes.Single(x => x.Id == 1).IdUsuario = 0; return db.SaveChanges(); });
            return AssertAllRefused("tech1");
        }

        [Test]
        public Task AnotherCompany_IsRefused() => AssertAllRefused("adminb");

        [TestCase("tech1")]
        [TestCase("mod")]
        [TestCase("admin")]
        public async Task TheTechnicianOfTheOrder_AndWhoManagesTheCompany_AreAllowed(string account)
        {
            var client = await _api.ClientFor(account);
            foreach (var call in Calls.Keys)
            {
                var response = await Make(client, call);
                Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, account + ", " + call + ": " + await response.Content.ReadAsStringAsync());
            }
        }

        [Test]
        public async Task TheSuperuser_IsAllowed_InTheirCompany()
        {
            var root = _api.CreateClient();
            root.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", await _api.LoginAsync("root", "root"));

            Assert.AreEqual(HttpStatusCode.OK, (await Make(root, "edit a part")).StatusCode);
            Assert.AreEqual("Changed", _api.Query(db => db.Piezas.Single(x => x.Id == 1).Descripcion));
        }

        // ---------- the order written in the body does not open another one ----------

        [TestCase("/api/Device/Put")]
        [TestCase("/api/Part/Put")]
        [TestCase("/api/Trace/Put")]
        public async Task NamingAnOrderOfTheirOwnInTheBody_DoesNotHelp(string url)
        {
            var body = url.Contains("Device") ? Device(1, 2) : url.Contains("Part") ? Part(1, 2) : Activity(1, 2);
            var before = Stored();

            var response = await (await _api.ClientFor("tech2")).PostAsync(url, ApiFactory.Json(body));

            await AssertRefused(response, before, url);
        }

        [Test]
        public async Task WhatIsEdited_StaysInItsOrder()
        {
            var tech1 = await _api.ClientFor("tech1");

            Assert.AreEqual(HttpStatusCode.OK, (await tech1.PostAsync("/api/Device/Put", ApiFactory.Json(Device(1, 2)))).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await tech1.PostAsync("/api/Part/Put", ApiFactory.Json(Part(1, 2)))).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await tech1.PostAsync("/api/Trace/Put", ApiFactory.Json(Activity(1, 2)))).StatusCode);

            Assert.AreEqual(1, _api.Query(db => db.Equipos.Single(x => x.Id == 1).IdSolicitud));
            Assert.AreEqual(1, _api.Query(db => db.Piezas.Single(x => x.Id == 1).IdSolicitud));
            Assert.AreEqual(1, _api.Query(db => db.Seguimientos.Single(x => x.Id == 1).IdSolicitud));
        }

        [Test]
        public async Task OneDeviceForTheOrderOfAnotherTechnician_StopsTheWholeList()
        {
            var before = Stored();
            var devices = new[] { Device(0, 2, "MINE"), Device(0, 1, "NOT MINE") };

            var response = await (await _api.ClientFor("tech2")).PostAsync("/api/Device/PostArray", ApiFactory.Json(devices));

            await AssertRefused(response, before, "a list with devices of two orders");
        }

        // ---------- lists and reports ----------

        [Test]
        public async Task TheSummaryOfOrders_ShowsATechnicianOnlyTheirOwn_AndTheWholeCompanyToWhoManagesIt()
        {
            async Task<int[]> Seen(string account)
            {
                var response = await (await _api.ClientFor(account)).PostAsync("/api/Ticket/GetJsonTicket", ApiFactory.Json(new { idEmpresa = 1 }));
                return JArray.Parse(await response.Content.ReadAsStringAsync()).Select(x => (int)x["id"]).OrderBy(x => x).ToArray();
            }

            CollectionAssert.AreEqual(new[] { 2 }, await Seen("tech2"));
            CollectionAssert.AreEqual(new[] { 1, 2, 4, 5, 10, 11, 12, 13 }, await Seen("mod"));
            CollectionAssert.AreEqual(new[] { 1, 2, 4, 5, 10, 11, 12, 13 }, await Seen("admin"));
            CollectionAssert.AreEqual(new[] { 3 }, await Seen("adminb"));
        }

        [Test]
        public async Task TheReports_OpenForTheTechnicianOfTheOrder_AndNotForAnotherOne()
        {
            async Task AssertOpens(string account, HttpStatusCode expected)
            {
                var client = _api.CreateClient();   // the reports use the cookie of the sign-in
                await client.PostAsync("/api/Login", ApiFactory.Json(new { cuentaUsuario = account, contrasena = TestUsers.Password }));
                foreach (var url in Reports) Assert.AreEqual(expected, (await client.GetAsync(url)).StatusCode, account + " " + url);
            }

            await AssertOpens("tech1", HttpStatusCode.OK);
            await AssertOpens("mod", HttpStatusCode.OK);
            await AssertOpens("tech2", HttpStatusCode.Forbidden);
        }
    }
}
