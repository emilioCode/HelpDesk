using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // A date of an order is a day, not a moment: with a time zone in the JSON, a browser behind it shows the day before.
    public class OrderDatesTests
    {
        private ApiFactory _api;

        [OneTimeSetUp]
        public void Start()
        {
            _api = new ApiFactory();
            _api.Seed();
        }

        [OneTimeTearDown]
        public void Stop() => _api.Dispose();

        // The text as it travels: the reader of JSON would otherwise turn it into a date of this machine.
        private static async Task<JToken> Body(HttpResponseMessage response)
        {
            using var reader = new JsonTextReader(new StringReader(await response.Content.ReadAsStringAsync())) { DateParseHandling = DateParseHandling.None };
            return JToken.ReadFrom(reader);
        }

        [Test]
        public async Task ANewOrder_ComesBackWithItsDay_AndNoTimeZone()
        {
            var client = await _api.ClientFor("admin");
            var before = DateTime.Now.Date;
            var response = await client.PostAsync("/api/Ticket", ApiFactory.Json(new { idEmpresa = 1, idCliente = 1, idUsuario = 0, tipoSolicitud = "Servicio Taller", tipoServicio = "Garantía", estado = "Abierto", descripcion = "x", fechaCreacion = "2020-01-01T23:00:00Z" }));
            var created = (await Body(response))["data"];

            Assert.That((string)created["fechaCreacion"], Is.EqualTo(before.ToString("yyyy-MM-dd'T'00:00:00")).Or.EqualTo(DateTime.Now.ToString("yyyy-MM-dd'T'00:00:00")));

            var list = await Body(await client.GetAsync("/api/Ticket/2/*"));
            Assert.AreEqual((string)created["fechaCreacion"], (string)list.SelectToken($"$[?(@.id == {created["id"]})].fechaCreacion"));
        }

        [Test]
        public async Task ANewActivity_ComesBackWithItsDay_AndNoTimeZone()
        {
            var client = await _api.ClientFor("admin");
            var response = await client.PostAsync("/api/Trace", ApiFactory.Json(new { idSolicitud = 1, idEmpresa = 1, idUsuario = 2, texto = "Checked" }));

            StringAssert.IsMatch(@"^\d{4}-\d{2}-\d{2}T00:00:00$", (string)(await Body(response))["data"]["fecha"]);
        }

        // The hour is shown by each browser in its own zone, so the list also says which instant it was.
        [Test]
        public async Task TheActivities_ComeWithTheirInstantInUtc()
        {
            var client = await _api.ClientFor("admin");
            var before = DateTime.UtcNow.AddSeconds(-1);
            var id = (int)(await Body(await client.PostAsync("/api/Trace", ApiFactory.Json(new { idSolicitud = 1, idEmpresa = 1, idUsuario = 2, texto = "Now" }))))["data"]["id"];

            var list = await Body(await client.GetAsync("/api/Trace/1/1"));
            var instant = (string)list.SelectToken($"$.data[?(@.id == {id})].instantUtc");

            StringAssert.EndsWith("Z", instant);
            var utc = DateTime.Parse(instant, null, System.Globalization.DateTimeStyles.RoundtripKind);
            // The column keeps less precision than the clock.
            Assert.That(utc, Is.InRange(before, DateTime.UtcNow.AddSeconds(1)));
        }
    }
}
