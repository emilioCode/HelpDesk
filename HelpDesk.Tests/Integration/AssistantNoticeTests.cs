using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Integration
{
    // The connected people of a company are told when its assistant is switched on or off, and nobody else is.
    public class AssistantNoticeTests
    {
        private ApiFactory _factory;
        private readonly List<HubConnection> _connections = new List<HubConnection>();

        [SetUp]
        public void SetUp()
        {
            _factory = new ApiFactory();
            _factory.Seed();
        }

        [TearDown]
        public async Task TearDown()
        {
            foreach (var connection in _connections) await connection.DisposeAsync();
            _connections.Clear();
            _factory.Dispose();
        }

        // What each notice carried, one entry per notice.
        private async Task<(HubConnection Connection, ConcurrentQueue<object[]> Received)> ConnectAsync(string account, string password = null, string query = "")
        {
            var token = await _factory.LoginAsync(account, password);
            var received = new ConcurrentQueue<object[]>();
            var connection = new HubConnectionBuilder()
                .WithUrl(new Uri(_factory.Server.BaseAddress, "hub" + query), options =>
                {
                    options.HttpMessageHandlerFactory = _ => _factory.Server.CreateHandler();
                    options.Transports = HttpTransportType.LongPolling;
                    options.AccessTokenProvider = () => Task.FromResult(token);
                })
                .Build();
            // Takes whatever arrives: a notice with an argument would not match a handler without parameters.
            connection.On("assistantChanged", Type.EmptyTypes, (arguments, _) => { received.Enqueue(arguments); return Task.CompletedTask; }, null);
            await connection.StartAsync();
            _connections.Add(connection);
            return (connection, received);
        }

        private static async Task WaitFor(Func<bool> condition)
        {
            for (var i = 0; i < 50 && !condition(); i++) await Task.Delay(100);
        }

        // Long enough for a wrongly delivered notice to show up.
        private static Task Settle() => Task.Delay(800);

        private async Task<HttpResponseMessage> Save(string account, int userId, int company, bool? assistant)
        {
            var client = _factory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await _factory.LoginAsync(account, account == "root" ? "root" : null));
            var body = JObject.FromObject(new { id = company, razonSocial = "Company", correo = "a@test.local", secuenciaticket = "3", limit = 20, habilitado = true });
            if (assistant.HasValue) body["asistenteHabilitado"] = assistant.Value;
            return await client.PostAsync("/api/Business/Put/" + userId, ApiFactory.Json(body));
        }

        [Test]
        public async Task ItsCompanyIsToldOfEachChange_WithoutTheValue_AndNoOtherCompanyIs()
        {
            var adminB = await ConnectAsync("adminb");
            var colleague = await ConnectAsync("admin");
            var technician = await ConnectAsync("tech1");
            var other = await ConnectAsync("adminc");

            (await Save("root", 1, 2, assistant: false)).EnsureSuccessStatusCode();
            await WaitFor(() => adminB.Received.Count == 1);
            (await Save("root", 1, 2, assistant: true)).EnsureSuccessStatusCode();
            await WaitFor(() => adminB.Received.Count == 2);
            await Settle();

            Assert.That(adminB.Received.Count, Is.EqualTo(2));
            Assert.That(adminB.Received, Is.All.Empty, "the notice carries nothing");
            Assert.That(colleague.Received, Is.Empty);
            Assert.That(technician.Received, Is.Empty);
            Assert.That(other.Received, Is.Empty);
        }

        [TestCase("root", 1, true)]
        [TestCase("root", 1, null)]
        [TestCase("admin", 2, false)]
        [TestCase("mod", 3, false)]
        public async Task NoNotice_WhenNothingChanged(string account, int userId, bool? sent)
        {
            var admin = await ConnectAsync("admin");

            await Save(account, userId, 1, sent);
            await Settle();

            Assert.That(admin.Received, Is.Empty);
        }

        [Test]
        public async Task TheCompanyOfAConnection_IsTheOneOfItsToken_WhateverTheBrowserSays()
        {
            var admin = await ConnectAsync("admin", query: "?idEmpresa=2&company=2");

            (await Save("root", 1, 2, assistant: false)).EnsureSuccessStatusCode();
            await Settle();
            Assert.That(admin.Received, Is.Empty);

            (await Save("root", 1, 1, assistant: false)).EnsureSuccessStatusCode();
            await WaitFor(() => admin.Received.Count > 0);
            Assert.That(admin.Received.Count, Is.EqualTo(1));
        }

        [Test]
        public async Task ABrowserCannotSendTheNotice_WithTheMethodOfTheHub()
        {
            var sender = await ConnectAsync("tech1");
            var colleague = await ConnectAsync("admin");

            await sender.Connection.InvokeAsync("refresh", "assistantChanged", 1, 0, 0);
            await Settle();

            Assert.That(colleague.Received, Is.Empty);
        }
    }
}
