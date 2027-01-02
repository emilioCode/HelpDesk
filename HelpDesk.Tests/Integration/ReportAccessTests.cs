using HelpDesk.Core.Entities;
using NUnit.Framework;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    public class ReportAccessTests
    {
        private ApiFactory _api;

        [OneTimeSetUp]
        public void SetUp()
        {
            _api = new ApiFactory(enforce: true);
            _api.Seed();
        }

        [OneTimeTearDown]
        public void TearDown() => _api.Dispose();

        private async Task<HttpClient> SignedInWithCookie(string account)
        {
            var client = _api.CreateClient();   // keeps the cookie the sign-in sets
            var response = await client.PostAsync("/api/Login", ApiFactory.Json(new { cuentaUsuario = account, contrasena = TestUsers.Password }));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return client;
        }

        [TestCase("/OrderReport?value=1-1")]
        [TestCase("/OrderReport1?value=1-1")]
        [TestCase("/OrderReportF?value=1-1")]
        public async Task TheReports_OpenWithTheCookieOfTheSignInAlone(string url)
        {
            var client = await SignedInWithCookie("admin");

            var response = await client.GetAsync(url);

            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, url);
            StringAssert.Contains("Orden de servicio No.1", await response.Content.ReadAsStringAsync());
        }

        [Test]
        public async Task TheReportOfTheWorkshop_WritesItsLabelsWithTheirAccents()
        {
            var client = await SignedInWithCookie("admin");

            var page = await client.GetStringAsync("/OrderReport1?value=1-1");

            StringAssert.Contains("Teléfono: <span", page);
            StringAssert.Contains("Extensión: <span", page);
        }

        [TestCase("/OrderReport?value=1-1")]
        [TestCase("/OrderReport1?value=1-1")]
        [TestCase("/OrderReportF?value=1-1")]
        public async Task TheReports_AreRefusedWithoutASession(string url)
        {
            var response = await _api.CreateClient().GetAsync(url);
            Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode, url);
        }

        [TestCase("/OrderReport?value=1-2")]
        [TestCase("/OrderReport1?value=1-2")]
        [TestCase("/OrderReportF?value=1-2")]
        public async Task TheReports_OfAnotherCompany_AreForbidden(string url)
        {
            var client = await SignedInWithCookie("admin");

            var response = await client.GetAsync(url);

            Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode, url);
        }

        [TestCase("/OrderReport?value=1-1")]
        [TestCase("/OrderReport1?value=1-1")]
        [TestCase("/OrderReportF?value=1-1")]
        public async Task TheReports_PrintAndCloseThemselves(string url)
        {
            var client = await SignedInWithCookie("admin");

            var page = await client.GetStringAsync(url);

            StringAssert.Contains("window.print()", page);
            StringAssert.Contains("window.close()", page);
        }

        // Each case uses an order of its own, which has no tracking link yet.
        [TestCase("/OrderReport?value=10-1&preview=1", 10)]
        [TestCase("/OrderReport1?value=11-1&preview=1", 11)]
        [TestCase("/OrderReportF?value=12-1&preview=1", 12)]
        public async Task ThePreviewOfAReport_NeitherPrintsNorCloses_CreatesTheLink_AndCanBeFramed(string url, int order)
        {
            var client = await SignedInWithCookie("admin");

            var response = await client.GetAsync(url);
            var page = await response.Content.ReadAsStringAsync();

            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, url);
            StringAssert.Contains("Siga el estado de su orden", page);
            StringAssert.DoesNotContain("window.print", page);
            StringAssert.DoesNotContain("window.close", page);
            Assert.AreEqual(1, _api.Query(db => db.Set<EnlaceSeguimiento>().Count(link => link.IdSolicitud == order)));
            Assert.IsFalse(response.Headers.Contains("X-Frame-Options"));
            Assert.IsFalse(response.Headers.Contains("Content-Security-Policy"));
        }

        [TestCase("/OrderReport?value=1-1&preview=1", HttpStatusCode.Unauthorized, null)]
        [TestCase("/OrderReport1?value=1-1&preview=1", HttpStatusCode.Unauthorized, null)]
        [TestCase("/OrderReportF?value=1-1&preview=1", HttpStatusCode.Unauthorized, null)]
        [TestCase("/OrderReport?value=1-2&preview=1", HttpStatusCode.Forbidden, "admin")]
        [TestCase("/OrderReport1?value=1-2&preview=1", HttpStatusCode.Forbidden, "admin")]
        [TestCase("/OrderReportF?value=1-2&preview=1", HttpStatusCode.Forbidden, "admin")]
        public async Task ThePreview_KeepsTheAccessChecksOfTheReport(string url, HttpStatusCode expected, string account)
        {
            var client = account == null ? _api.CreateClient() : await SignedInWithCookie(account);

            var response = await client.GetAsync(url);

            Assert.AreEqual(expected, response.StatusCode, url);
        }

        [Test]
        public async Task TheCookie_IsNotAcceptedByTheApi()
        {
            var client = await SignedInWithCookie("admin");

            var response = await client.GetAsync("/api/User/2/unique");

            Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode, "the cookie only opens the printable reports");
        }

        [Test]
        public async Task AfterLogout_TheReportsAreRefusedAgain()
        {
            var client = await SignedInWithCookie("admin");
            await client.PostAsync("/api/Login/Logout", null);

            var response = await client.GetAsync("/OrderReport?value=1-1");

            Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
        }
    }
}
