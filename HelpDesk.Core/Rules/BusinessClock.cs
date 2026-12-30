using System;

namespace HelpDesk.Core.Rules
{
    // The date and time of the business (the clock of the server, see TZ in docker-compose.yml), as the database keeps them: without a
    // time zone. DateTime.Now carries the one of the server, which is then written in the JSON ("2026-12-26T00:00:00+00:00"), and a
    // browser in a zone behind it shows that date as the day before.
    public static class BusinessClock
    {
        public static DateTime Now => DateTime.SpecifyKind(DateTime.Now, DateTimeKind.Unspecified);

        // The instant of a date and time kept by this clock, for what is shown in the local time of whoever reads it (the activities).
        public static DateTime ToUtc(DateTime date, TimeSpan time) => ToUtc(date, time, TimeZoneInfo.Local);

        public static DateTime ToUtc(DateTime date, TimeSpan time, TimeZoneInfo zone)
        {
            var local = DateTime.SpecifyKind(date.Date + time, DateTimeKind.Unspecified);
            // GetUtcOffset also answers for an hour the clock skipped or repeated, where ConvertTimeToUtc may throw.
            return DateTime.SpecifyKind(local - zone.GetUtcOffset(local), DateTimeKind.Utc);
        }
    }
}
