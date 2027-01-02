using HelpDesk.Core.Entities;
using Newtonsoft.Json;
using System;
using System.Collections.Generic;

namespace HelpDesk.Core.CustomEntities
{
    // What the calendar shows of the technician of an order.
    public class EventUser
    {
        public int id { get; set; }
        public string nombre { get; set; }
        public string acceso { get; set; }
    }

    // One row of the calendar by technician.
    public class EventTechnician
    {
        public int id { get; set; }
        public string nombre { get; set; }
    }

    // What the calendar shows of the customer of an order.
    public class EventCustomer
    {
        public int id { get; set; }
        public string nombre { get; set; }
    }

    // What the calendar shows of each device of an order.
    public class EventDevice
    {
        public int id { get; set; }
        public string descripcion { get; set; }
        public string marca { get; set; }
        public string modelo { get; set; }
        public string noSerial { get; set; }
    }

    public class Event
    {
        public int id { get; set; }
        public string title { get; set; }
        public DateTime? start { get; set; }
        public DateTime? end { get; set; }
        public Solicitud ticket { get; set; }
        public EventUser user { get; set; }
        // Written even when the order has none: the API leaves null values out otherwise.
        [JsonProperty(NullValueHandling = NullValueHandling.Include)]
        public EventCustomer customer { get; set; }
        public List<EventDevice> devices { get; set; }
    }
}
