using HelpDesk.Core.Entities;
using HelpDesk.Infrastructure.Data;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // The rows of the calendar by technician: the active technicians of the company, whether they have orders or not.
    public class TechnicianListTests
    {
        private const string Url = "/api/Event/Technicians";
        private ApiFactory _api;

        [OneTimeSetUp]
        public void Start()
        {
            _api = new ApiFactory();
            _api.Seed();
            using var scope = _api.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HelpDeskDBContext>();
            db.Usuarios.AddRange(
                Technician(30, "aaron", 1, true),      // the last one added, the first by name
                Technician(31, "disabled", 1, false),
                Technician(32, "unset", 1, null),
                Technician(33, "techb", 2, true));
            db.SaveChanges();
        }

        [OneTimeTearDown]
        public void Stop() => _api.Dispose();

        private static Usuario Technician(int id, string name, int company, bool? enabled) => new Usuario
        {
            Id = id, Nombre = name, CuentaUsuario = name, Acceso = "TECNICO", IdEmpresa = company,
            Contrasena = "unused", Correo = name + "@test.local", Habilitado = enabled
        };

        private async Task<HttpClient> SignedIn(string account, string password = null)
        {
            var client = _api.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await _api.LoginAsync(account, password));
            return client;
        }

        private static async Task<JArray> Technicians(HttpClient client, string url = Url)
        {
            var response = await client.GetAsync(url);
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return (JArray)JObject.Parse(await response.Content.ReadAsStringAsync())["data"];
        }

        private static string[] Names(JArray technicians) => technicians.Select(t => (string)t["nombre"]).ToArray();

        // tech3 is among them and has no orders.
        private static readonly string[] OfCompanyA =
        {
            "aaron", "companychg", "legacy", "lockme", "pwuser", "renewoff", "renewrole", "revokecache", "revokedel",
            "revokeoff", "rolechg", "samerole", "tech1", "tech2", "tech3"
        };

        [TestCase("mod", null)]
        [TestCase("admin", null)]
        [TestCase("root", "root")]   // seeded with a password of its own
        public async Task ModeratorsAndAbove_GetTheActiveTechniciansOfTheirCompany_ByName(string account, string password)
        {
            var technicians = await Technicians(await SignedIn(account, password));

            CollectionAssert.AreEqual(OfCompanyA, Names(technicians));
            foreach (JObject technician in technicians)
                CollectionAssert.AreEquivalent(new[] { "id", "nombre" }, technician.Properties().Select(p => p.Name));
            Assert.AreEqual(30, (int)technicians[0]["id"]);
        }

        [Test]
        public async Task TheCompany_IsTheOneOfTheSignedInUser_NotOneOfTheRequest()
        {
            var technicians = await Technicians(await SignedIn("adminb"), Url + "?idEmpresa=1&companyId=1");

            CollectionAssert.AreEqual(new[] { "techb" }, Names(technicians));
        }

        [Test]
        public async Task ATechnician_IsForbidden()
        {
            var response = await (await SignedIn("tech1")).GetAsync(Url);

            Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode);
        }

        [TestCase(true)]
        [TestCase(false)]
        public async Task AnAnonymousCaller_IsUnauthorized(bool enforce)
        {
            using var api = new ApiFactory(enforce);
            api.Seed();

            var response = await api.CreateClient().GetAsync(Url);

            Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
        }
    }
}
