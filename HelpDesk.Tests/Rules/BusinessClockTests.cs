using HelpDesk.Core.Rules;
using NUnit.Framework;
using System;

namespace HelpDesk.Tests.Rules
{
    public class BusinessClockTests
    {
        private static TimeZoneInfo Zone(int hours) => TimeZoneInfo.CreateCustomTimeZone("test", TimeSpan.FromHours(hours), "test", "test");

        [TestCase(0, "2026-12-26T22:43:00Z")]
        [TestCase(-4, "2026-12-27T02:43:00Z")]
        [TestCase(2, "2026-12-26T20:43:00Z")]
        public void TheStoredDateAndTime_AreReadInTheZoneOfTheServer(int hours, string instant)
        {
            var utc = BusinessClock.ToUtc(new DateTime(2026, 12, 26), new TimeSpan(22, 43, 0), Zone(hours));

            Assert.AreEqual(DateTimeKind.Utc, utc.Kind);
            Assert.AreEqual(instant, utc.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"));
        }
    }
}
