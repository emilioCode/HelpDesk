using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    [TestFixture]
    public class AssistantPerCompanyTests
    {
        private ApiFactory _factory;

        [SetUp]
        public void SetUp()
        {
            _factory = new ApiFactory();
            _factory.Seed();
        }

        [TearDown]
        public void TearDown() => _factory.Dispose();

        private bool Stored(int company) => _factory.Query(db => db.Empresas.Single(e => e.Id == company).AsistenteHabilitado) == true;

        // The seeded root still has its password as text (see ApiFactory).
        private async Task<HttpClient> Root()
        {
            var client = _factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", await _factory.LoginAsync("root", "root"));
            return client;
        }

        // What a client sends to save a company. No assistant field unless the test adds it.
        private static JObject Company(int id, bool? assistant = null)
        {
            var body = JObject.FromObject(new { id, razonSocial = "Company A", correo = "a@test.local", secuenciaticket = "3", limit = 20, habilitado = true });
            if (assistant.HasValue) body["asistenteHabilitado"] = assistant.Value;
            return body;
        }

        private static async Task<HttpResponseMessage> Save(HttpClient client, int userId, JObject company) =>
            await client.PostAsync("/api/Business/Put/" + userId, ApiFactory.Json(company));

        private static async Task<bool> Reads(HttpClient client) =>
            (bool)JObject.Parse(await client.GetStringAsync("/api/Business/Assistant"))["asistenteHabilitado"];

        [Test]
        public async Task A_company_has_the_assistant_until_root_switches_it_off_and_it_is_read_again_without_signing_in()
        {
            var root = await Root();
            var admin = await _factory.ClientFor("admin");
            Assert.That(await Reads(admin), Is.True);

            (await Save(root, 1, Company(1, assistant: false))).EnsureSuccessStatusCode();

            Assert.That(Stored(1), Is.False);
            Assert.That(await Reads(admin), Is.False, "the token from before the change reads the new value");
            Assert.That(await Reads(await _factory.ClientFor("adminb")), Is.True, "only that company");

            (await Save(root, 1, Company(1, assistant: true))).EnsureSuccessStatusCode();
            Assert.That(await Reads(admin), Is.True);
        }

        [TestCase("admin", 2, false)]
        [TestCase("admin", 2, true)]
        [TestCase("mod", 3, false)]
        [TestCase("tech1", 4, false)]
        public async Task No_other_role_changes_it(string account, int userId, bool startsOff)
        {
            if (startsOff) (await Save(await Root(), 1, Company(1, assistant: false))).EnsureSuccessStatusCode();
            var client = await _factory.ClientFor(account);

            await Save(client, userId, Company(1, assistant: startsOff));

            Assert.That(Stored(1), Is.EqualTo(!startsOff));
        }

        [Test]
        public async Task The_administrator_still_saves_the_rest_of_the_company()
        {
            var admin = await _factory.ClientFor("admin");
            var body = Company(1, assistant: false);
            body["razonSocial"] = "Company A renamed";

            (await Save(admin, 2, body)).EnsureSuccessStatusCode();

            Assert.That(_factory.Query(db => db.Empresas.Single(e => e.Id == 1).RazonSocial), Is.EqualTo("Company A renamed"));
            Assert.That(Stored(1), Is.True);
        }

        [TestCase("root", 1)]
        [TestCase("admin", 2)]
        public async Task A_save_without_the_field_keeps_the_stored_value(string account, int userId)
        {
            (await Save(await Root(), 1, Company(1, assistant: false))).EnsureSuccessStatusCode();

            var client = account == "root" ? await Root() : await _factory.ClientFor(account);
            (await Save(client, userId, Company(1))).EnsureSuccessStatusCode();

            Assert.That(Stored(1), Is.False);
        }

        [TestCase(null, true)]
        [TestCase(true, true)]
        [TestCase(false, false)]
        public async Task A_new_company_has_it_unless_root_says_otherwise(bool? sent, bool expected)
        {
            var root = await Root();
            var body = Company(0, sent);
            body["razonSocial"] = "New company";

            (await root.PostAsync("/api/Business/1", ApiFactory.Json(body))).EnsureSuccessStatusCode();

            Assert.That(_factory.Query(db => db.Empresas.Single(e => e.RazonSocial == "New company").AsistenteHabilitado), Is.EqualTo(expected));
        }

        [Test]
        public async Task Only_the_flag_is_answered_and_only_to_somebody_signed_in()
        {
            var admin = await _factory.ClientFor("admin");

            var answer = JObject.Parse(await admin.GetStringAsync("/api/Business/Assistant"));
            var anonymous = await _factory.CreateClient().GetAsync("/api/Business/Assistant");

            Assert.That(answer.Properties().Select(p => p.Name), Is.EqualTo(new[] { "asistenteHabilitado" }));
            Assert.That(anonymous.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
        }
    }
}
