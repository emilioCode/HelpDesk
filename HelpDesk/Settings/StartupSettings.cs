using HelpDesk.Security;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace HelpDesk.Settings
{
    // Every setting the application reads is checked once, before anything uses it, and all the problems are reported together.
    // A message names the setting as the operator writes it and NEVER says anything about its value: not the value, not a part of
    // it, not its length. That includes the exceptions of the parsers, which quote what they could not read.
    // docs/ENVIRONMENT.md describes the same settings; keep both in step.
    public static class StartupSettings
    {
        public const string Documentation = "docs/ENVIRONMENT.md";

        // What the operator reads: every problem, one per line.
        public static string Report(IReadOnlyList<string> problems) =>
            $"HelpDesk cannot start. Fix these settings (see {Documentation}):" +
            string.Concat(problems.Select(problem => Environment.NewLine + " - " + problem));

        public static IReadOnlyList<string> Problems(IConfiguration configuration)
        {
            var problems = new List<string>();

            ConnectionString(configuration, problems);
            Key(configuration, problems, "Jwt:Key", "JWT_KEY (Jwt__Key)");
            Key(configuration, problems, "Secrets:Key", "SECRETS_KEY (Secrets__Key)");

            Number(configuration, problems, "Jwt:ExpiresMinutes", "JWT_EXPIRES_MINUTES (Jwt__ExpiresMinutes)", 1);
            Number(configuration, problems, "Jwt:ActiveCheckSeconds", "Jwt__ActiveCheckSeconds", 0);
            Number(configuration, problems, "Auth:MaxFailedAttempts", "Auth__MaxFailedAttempts", 1);
            Number(configuration, problems, "Auth:LockoutMinutes", "Auth__LockoutMinutes", 1);
            Number(configuration, problems, "Tracking:DaysAfterApproval", "Tracking__DaysAfterApproval", 1);
            Number(configuration, problems, "Tracking:RequestsPerMinute", "Tracking__RequestsPerMinute", 1);

            Flag(configuration, problems, "Auth:Enforce", "AUTH_ENFORCE (Auth__Enforce)");
            Flag(configuration, problems, "ForwardedHeaders:Enabled", "FORWARDED_HEADERS_ENABLED (ForwardedHeaders__Enabled)");
            Flag(configuration, problems, "Mail:AllowUntrustedCertificates", "Mail__AllowUntrustedCertificates");

            var publicAddress = configuration["Tracking:PublicBaseUrl"];
            if (!string.IsNullOrWhiteSpace(publicAddress) && !IsWebAddress(publicAddress))
            {
                problems.Add("TRACKING_PUBLIC_BASE_URL (Tracking__PublicBaseUrl; with docker-compose.prod.yml it is built from DOMAIN): " +
                    "must be an address that starts with http:// or https://, or empty.");
            }

            if (Origins(configuration).Any(origin => origin != "*" && !IsWebAddress(origin)))
            {
                problems.Add("Cors__AllowedOrigins: every comma separated origin must start with http:// or https:// (or be *).");
            }

            TimeZone(configuration, problems);
            return problems;
        }

        // An optional setting that is missing or empty (Docker Compose passes unset variables as empty text) is off.
        public static bool IsOn(IConfiguration configuration, string key) => bool.TryParse(configuration[key], out var on) && on;

        public static int NumberOr(IConfiguration configuration, string key, int fallback) =>
            int.TryParse(configuration[key], out var number) ? number : fallback;

        public static string[] Origins(IConfiguration configuration) =>
            (configuration["Cors:AllowedOrigins"] ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        private static void ConnectionString(IConfiguration configuration, List<string> problems)
        {
            const string name = "ConnectionStrings__HelpDesk (Docker Compose builds it with MSSQL_SA_PASSWORD)";
            var text = configuration.GetConnectionString("HelpDesk");
            if (string.IsNullOrWhiteSpace(text))
            {
                problems.Add(name + ": required.");
                return;
            }
            bool readable;
            try
            {
                readable = !string.IsNullOrWhiteSpace(new SqlConnectionStringBuilder(text).DataSource);
            }
            catch (Exception)
            {
                // Not kept as an inner exception: its message quotes pieces of the connection string, the password among them.
                readable = false;
            }
            if (!readable)
            {
                problems.Add(name + ": not a valid SQL Server connection string. It needs a Server, and a password with ; or quotes breaks it.");
            }
        }

        private static void Key(IConfiguration configuration, List<string> problems, string key, string name)
        {
            var value = configuration[key];
            if (string.IsNullOrEmpty(value))
            {
                problems.Add($"{name}: required, at least {AuthOptions.MinimumKeyLength} characters.");
            }
            else if (value.Length < AuthOptions.MinimumKeyLength)
            {
                problems.Add($"{name}: too short, it needs at least {AuthOptions.MinimumKeyLength} characters.");
            }
        }

        private static void Number(IConfiguration configuration, List<string> problems, string key, string name, int minimum)
        {
            var value = configuration[key];
            if (!string.IsNullOrWhiteSpace(value) && !(int.TryParse(value, out var number) && number >= minimum))
            {
                problems.Add($"{name}: must be a whole number, {minimum} or more.");
            }
        }

        private static void Flag(IConfiguration configuration, List<string> problems, string key, string name)
        {
            var value = configuration[key];
            if (!string.IsNullOrWhiteSpace(value) && !bool.TryParse(value, out _))
            {
                problems.Add($"{name}: must be true or false.");
            }
        }

        private static bool IsWebAddress(string text) =>
            Uri.TryCreate(text, UriKind.Absolute, out var address) && (address.Scheme == Uri.UriSchemeHttp || address.Scheme == Uri.UriSchemeHttps);

        // .NET answers a TZ it does not know with UTC and says nothing, so the orders would get the wrong date. A zone is a compiled
        // file of the time zone database of the system (TZif). Windows does not read TZ.
        private static void TimeZone(IConfiguration configuration, List<string> problems)
        {
            var zone = configuration["TZ"];
            if (string.IsNullOrWhiteSpace(zone) || OperatingSystem.IsWindows()) return;

            var folder = Environment.GetEnvironmentVariable("TZDIR");
            if (string.IsNullOrEmpty(folder)) folder = "/usr/share/zoneinfo";
            // Without a database of zones there is nothing to compare with.
            if (!Directory.Exists(folder)) return;

            if (!IsZoneFile(Path.Combine(folder, zone.StartsWith(':') ? zone.Substring(1) : zone)))
            {
                problems.Add("TZ: not a time zone this system knows. Use an IANA name such as America/Santo_Domingo, or UTC.");
            }
        }

        private static bool IsZoneFile(string path)
        {
            try
            {
                using var file = File.OpenRead(path);
                Span<byte> start = stackalloc byte[4];
                return file.Read(start) == 4 && start.SequenceEqual("TZif"u8);
            }
            catch (Exception)
            {
                return false;
            }
        }
    }
}
