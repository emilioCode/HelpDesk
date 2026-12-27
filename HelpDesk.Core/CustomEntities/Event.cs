using HelpDesk.Core.Entities;
using System;

namespace HelpDesk.Core.CustomEntities
{
    // What the calendar shows of the technician of an order.
    public class EventUser
    {
        public string nombre { get; set; }
        public string acceso { get; set; }
    }

    public class Event
    {
        public int id { get; set; }
        public string title { get; set; }
        public DateTime? start { get; set; }
        public DateTime? end { get; set; }
        public Solicitud ticket { get; set; }
        public EventUser user { get; set; }
    }
}
