using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Net;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // A wrong address of the API used to answer 200 with the page of the application, so a mistake in a screen went unnoticed.
    public class UnknownAddressTests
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

        [TestCase("/api/Device/1/1")]
        [TestCase("/api/DoesNotExist")]
        [TestCase("/api")]
        public async Task AnAddressTheApiDoesNotHave_AnswersNotFound(string url)
        {
            var response = await (await _api.ClientFor("tech1")).GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();

            Assert.AreEqual(HttpStatusCode.NotFound, response.StatusCode, url);
            Assert.AreEqual("La dirección solicitada no existe.", (string)JObject.Parse(body)["errors"][0]["detail"]);
        }

        [TestCase("/inbox")]
        [TestCase("/apiary")]
        public async Task AnAddressOfTheApplication_StillOpensItsPage(string url)
        {
            var response = await _api.CreateClient().GetAsync(url);

            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, url);
            StringAssert.Contains("<html>", await response.Content.ReadAsStringAsync());
        }
    }
}
