using System;

namespace HelpDesk.Core.Rules
{
    // The date and time of the business (the clock of the server, see TZ in docker-compose.yml), as the database keeps them: without a
    // time zone. DateTime.Now carries the one of the server, which is then written in the JSON ("2026-12-26T00:00:00+00:00"), and a
    // browser in a zone behind it shows that date as the day before.
    public static class BusinessClock
    {
        public static DateTime Now => DateTime.SpecifyKind(DateTime.Now, DateTimeKind.Unspecified);
    }
}
