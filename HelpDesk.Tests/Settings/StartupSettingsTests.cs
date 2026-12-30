using HelpDesk.Settings;
using HelpDesk.Tests.Integration;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using NUnit.Framework;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace HelpDesk.Tests.Settings
{
    [TestFixture]
    public class StartupSettingsTests
    {
        private const string Secret = "S3cr3t-value";

        private static Dictionary<string, string> Minimal() => new Dictionary<string, string>
        {
            ["ConnectionStrings:HelpDesk"] = "Server=db;Database=HelpDeskDB;User Id=sa;Password=x;",
            ["Jwt:Key"] = new string('j', 32),
            ["Secrets:Key"] = new string('s', 32)
        };

        private static IReadOnlyList<string> Check(Action<Dictionary<string, string>> change = null)
        {
            var values = Minimal();
            change?.Invoke(values);
            return StartupSettings.Problems(new ConfigurationBuilder().AddInMemoryCollection(values).Build());
        }

        [Test]
        public void The_three_required_settings_are_enough()
        {
            Assert.That(Check(), Is.Empty);
        }

        [Test]
        public void Optional_settings_may_be_empty_as_compose_passes_them()
        {
            var optional = new[]
            {
                "Jwt:ExpiresMinutes", "Jwt:ActiveCheckSeconds", "Auth:MaxFailedAttempts", "Auth:LockoutMinutes", "Auth:Enforce",
                "Tracking:PublicBaseUrl", "Tracking:DaysAfterApproval", "Tracking:RequestsPerMinute", "ForwardedHeaders:Enabled",
                "Mail:AllowUntrustedCertificates", "Cors:AllowedOrigins", "TZ"
            };
            Assert.That(Check(v => { foreach (var key in optional) v[key] = ""; }), Is.Empty);
        }

        [Test]
        public void Valid_values_of_every_optional_setting_are_accepted()
        {
            Assert.That(Check(v =>
            {
                v["Jwt:ExpiresMinutes"] = "60";
                v["Jwt:ActiveCheckSeconds"] = "0";
                v["Auth:MaxFailedAttempts"] = "5";
                v["Auth:LockoutMinutes"] = "15";
                v["Auth:Enforce"] = "False";
                v["Tracking:PublicBaseUrl"] = "https://soporte.example.com";
                v["Tracking:DaysAfterApproval"] = "30";
                v["Tracking:RequestsPerMinute"] = "30";
                v["ForwardedHeaders:Enabled"] = "true";
                v["Mail:AllowUntrustedCertificates"] = "false";
                v["Cors:AllowedOrigins"] = "https://a.example, http://localhost:4200,*";
                v["TZ"] = "America/Santo_Domingo";
            }), Is.Empty);
        }

        [TestCase("UTC")]
        [TestCase(":America/Santo_Domingo")]
        public void Other_ways_of_writing_a_time_zone_are_accepted(string zone)
        {
            Assert.That(Check(v => v["TZ"] = zone), Is.Empty);
        }

        [TestCase("ConnectionStrings:HelpDesk", null, "ConnectionStrings__HelpDesk")]
        [TestCase("ConnectionStrings:HelpDesk", "  ", "ConnectionStrings__HelpDesk")]
        [TestCase("ConnectionStrings:HelpDesk", "Database=HelpDeskDB;Password=S3cr3t-value;", "MSSQL_SA_PASSWORD")]
        [TestCase("ConnectionStrings:HelpDesk", "Server=db;Password=ab;S3cr3t-value;", "MSSQL_SA_PASSWORD")]
        [TestCase("Jwt:Key", null, "JWT_KEY")]
        [TestCase("Jwt:Key", "", "JWT_KEY")]
        [TestCase("Jwt:Key", "S3cr3t-value", "JWT_KEY")]
        [TestCase("Secrets:Key", null, "SECRETS_KEY")]
        [TestCase("Secrets:Key", "S3cr3t-value", "SECRETS_KEY")]
        [TestCase("Jwt:ExpiresMinutes", "0", "JWT_EXPIRES_MINUTES")]
        [TestCase("Jwt:ExpiresMinutes", "S3cr3t-value", "JWT_EXPIRES_MINUTES")]
        [TestCase("Jwt:ActiveCheckSeconds", "-1", "Jwt__ActiveCheckSeconds")]
        [TestCase("Auth:MaxFailedAttempts", "0", "Auth__MaxFailedAttempts")]
        [TestCase("Auth:LockoutMinutes", "1.5", "Auth__LockoutMinutes")]
        [TestCase("Tracking:DaysAfterApproval", "S3cr3t-value", "Tracking__DaysAfterApproval")]
        [TestCase("Tracking:RequestsPerMinute", "0", "Tracking__RequestsPerMinute")]
        [TestCase("Auth:Enforce", "S3cr3t-value", "AUTH_ENFORCE")]
        [TestCase("ForwardedHeaders:Enabled", "yes", "FORWARDED_HEADERS_ENABLED")]
        [TestCase("Mail:AllowUntrustedCertificates", "1", "Mail__AllowUntrustedCertificates")]
        [TestCase("Tracking:PublicBaseUrl", "S3cr3t-value.example.com", "TRACKING_PUBLIC_BASE_URL")]
        [TestCase("Cors:AllowedOrigins", "https://a.example,S3cr3t-value", "Cors__AllowedOrigins")]
        [TestCase("TZ", "S3cr3t-value", "TZ")]
        [TestCase("TZ", "zone.tab", "TZ")]
        public void A_missing_or_wrong_setting_is_named_and_its_value_is_not_shown(string key, string value, string name)
        {
            if (key == "TZ" && OperatingSystem.IsWindows()) Assert.Ignore("Windows does not read TZ.");

            var problems = Check(v => v[key] = value);

            Assert.That(problems, Has.Count.EqualTo(1));
            Assert.That(problems[0], Does.Contain(name));
            Assert.That(problems[0], Does.Not.Contain(Secret));
        }

        [Test]
        public void Every_problem_is_reported_in_one_message_without_any_value()
        {
            var values = new Dictionary<string, string>
            {
                ["ConnectionStrings:HelpDesk"] = "Password=ab;S3cr3t-value;",
                ["Jwt:Key"] = Secret,
                ["Jwt:ExpiresMinutes"] = Secret,
                ["TZ"] = Secret
            };
            var configuration = new ConfigurationBuilder().AddInMemoryCollection(values).Build();

            var report = StartupSettings.Report(StartupSettings.Problems(configuration));

            foreach (var name in new[] { "ConnectionStrings__HelpDesk", "JWT_KEY", "SECRETS_KEY", "JWT_EXPIRES_MINUTES", StartupSettings.Documentation })
            {
                Assert.That(report, Does.Contain(name));
            }
            Assert.That(report, Does.Not.Contain(Secret));
        }

        [Test]
        public void The_application_does_not_start_with_wrong_settings()
        {
            using var factory = new ApiFactory().WithWebHostBuilder(builder =>
            {
                builder.UseSetting("Jwt:Key", Secret);
                builder.UseSetting("Tracking:RequestsPerMinute", Secret);
                builder.UseSetting("ForwardedHeaders:Enabled", Secret);
            });

            var console = Console.Error;
            using var written = new StringWriter();
            Console.SetError(written);
            Exception error;
            try
            {
                error = Assert.Catch(() => factory.CreateClient());
            }
            finally
            {
                Console.SetError(console);
            }

            Assert.That(written.ToString(), Does.Contain("JWT_KEY").And.Contain("Tracking__RequestsPerMinute").And.Contain("FORWARDED_HEADERS_ENABLED"));
            Assert.That(written.ToString() + error, Does.Not.Contain(Secret));
        }

        [Test]
        public void The_application_starts_with_empty_optional_settings()
        {
            using var factory = new ApiFactory(enforce: null).WithWebHostBuilder(builder =>
            {
                foreach (var key in new[] { "Auth:Enforce", "ForwardedHeaders:Enabled", "Tracking:PublicBaseUrl", "Tracking:RequestsPerMinute", "Jwt:ExpiresMinutes", "TZ" })
                {
                    builder.UseSetting(key, "");
                }
            });

            Assert.DoesNotThrow(() => factory.CreateClient());
        }
    }
}
