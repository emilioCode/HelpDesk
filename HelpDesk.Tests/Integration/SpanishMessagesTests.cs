using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // The titles and messages the API gives the person are in Spanish.
    [TestFixture]
    public class SpanishMessagesTests
    {
        private ApiFactory _api;

        [OneTimeSetUp]
        public void SetUp()
        {
            _api = new ApiFactory();
            _api.Seed();
        }

        [OneTimeTearDown]
        public void TearDown() => _api.Dispose();

        private async Task<(HttpStatusCode Status, JObject Body)> Post(string path, object body, string account = "admin")
        {
            var client = await _api.ClientFor(account);
            var response = await client.PostAsync(path, ApiFactory.Json(body));
            return (response.StatusCode, JObject.Parse(await response.Content.ReadAsStringAsync()));
        }

        [Test]
        public async Task Saving_SaysItWasSaved()
        {
            var (status, body) = await Post("/api/Costumer", new { nombre = "Cliente nuevo", idEmpresa = 1 });

            Assert.That(status, Is.EqualTo(HttpStatusCode.OK));
            Assert.That((string)body["title"], Is.EqualTo("Guardado"));
            Assert.That((string)body["message"], Is.EqualTo("Se guardó correctamente."));
        }

        [Test]
        public async Task SavingAnOrder_SaysItWasCreatedAndThenUpdated()
        {
            var order = new { idCliente = 1, idEmpresa = 1, idUsuario = 0, tipoSolicitud = "Servicio a Domicilio", tipoServicio = "Renta", estado = "Abierto", descripcion = "No enciende" };
            var (status, created) = await Post("/api/Ticket", order);

            Assert.That(status, Is.EqualTo(HttpStatusCode.OK), created.ToString());
            Assert.That((string)created["title"], Is.EqualTo("Guardado"));
            Assert.That((string)created["message"], Is.EqualTo("Se creó correctamente."));

            var (editStatus, updated) = await Post("/api/Ticket/EDIT/EDITAR", created["data"]);

            Assert.That(editStatus, Is.EqualTo(HttpStatusCode.OK), updated.ToString());
            Assert.That((string)updated["title"], Is.EqualTo("Guardado"));
            Assert.That((string)updated["message"], Is.EqualTo("Se actualizó correctamente."));
        }

        [Test]
        public async Task WrongData_IsExplainedWithTheNamesOfTheScreen()
        {
            var (status, body) = await Post("/api/User", new { acceso = "TECNICO", idEmpresa = 1, contrasena = "abc", correo = "x" });

            Assert.That(status, Is.EqualTo(HttpStatusCode.BadRequest));
            Assert.That((string)body["title"], Is.EqualTo("Datos no válidos"));
            var messages = body["errors"].Children<JProperty>().SelectMany(p => p.Value.Values<string>()).ToList();
            Assert.That(messages, Does.Contain("'Nombre' no debería estar vacío."));
            Assert.That(messages, Has.Some.Contains("'Contraseña'"));
            Assert.That(messages, Has.Some.Contains("'Cuenta de usuario'"));
            Assert.That(body["errors"]["CuentaUsuario"], Is.Not.Null, "the screens find the field by its property name");
        }

        [Test]
        public async Task ABrokenRule_IsExplained()
        {
            var (status, body) = await Post("/api/User", new { nombre = "Otro", numDocumento = "1", cuentaUsuario = "mod", contrasena = "Secret123", acceso = "TECNICO", idEmpresa = 1 });

            Assert.That(status, Is.EqualTo(HttpStatusCode.BadRequest));
            var error = body["errors"][0];
            Assert.That((string)error["title"], Is.EqualTo("Solicitud no válida"));
            Assert.That((string)error["detail"], Is.EqualTo("La cuenta de usuario <b>mod</b> ya existe."));
        }

        [Test]
        public async Task AnAnswerWithoutText_HasASpanishTitle()
        {
            var client = await _api.ClientFor("admin");
            var response = await client.PostAsync("/api/Costumer", new StringContent("x", Encoding.UTF8, "text/plain"));

            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.UnsupportedMediaType));
            var body = JObject.Parse(await response.Content.ReadAsStringAsync());
            Assert.That((string)body["title"], Is.EqualTo("Formato de datos no admitido"));
        }

        [TestCase("")]
        [TestCase("{ \"nombre\": ")]
        [TestCase("{ \"nombre\": \"X\", \"idEmpresa\": \"abc\" }")]
        public async Task DataThatCannotBeRead_IsExplainedInSpanish(string sent)
        {
            var client = await _api.ClientFor("admin");
            var response = await client.PostAsync("/api/Costumer", new StringContent(sent, Encoding.UTF8, "application/json"));

            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
            var body = JObject.Parse(await response.Content.ReadAsStringAsync());
            var errors = body["errors"] ?? body;
            var messages = errors.Children<JProperty>().SelectMany(p => p.Value.Values<string>()).ToList();
            TestContext.Out.WriteLine(string.Join(" | ", messages));
            Assert.That(messages, Is.Not.Empty);
            Assert.That(messages, Has.None.Matches<string>(m => Regex.IsMatch(m, @"\b(the|is|not|Unexpected|Could)\b", RegexOptions.IgnoreCase)));
        }

        [Test]
        public async Task ARefusal_IsExplained()
        {
            var (status, body) = await Post("/api/User", new { nombre = "Otro", numDocumento = "1", cuentaUsuario = "nope", contrasena = "Secret123", acceso = "TECNICO", idEmpresa = 1 }, "tech1");

            Assert.That(status, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That((string)body["errors"][0]["title"], Is.EqualTo("Acceso denegado"));
        }
    }
}
