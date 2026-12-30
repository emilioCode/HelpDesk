using HelpDesk.Core.Interfaces;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;
using System;
using System.Threading.Tasks;

namespace HelpDesk.Hubs
{
    // Sends the notices of a company through the hub, to its group only. The event is not "refresh": no method of the hub sends it, so a
    // browser cannot make one up.
    public class HubCompanyNotices : ICompanyNotices
    {
        public const string AssistantEvent = "assistantChanged";

        private readonly IHubContext<HelpDeskHub> _hub;
        private readonly ILogger<HubCompanyNotices> _logger;

        public HubCompanyNotices(IHubContext<HelpDeskHub> hub, ILogger<HubCompanyNotices> logger)
        {
            _hub = hub;
            _logger = logger;
        }

        public async Task AssistantChanged(int companyId)
        {
            try
            {
                await _hub.Clients.Group(HelpDeskHub.GroupOf(companyId)).SendAsync(AssistantEvent);
            }
            catch (Exception error)
            {
                _logger.LogWarning(error, "The company {CompanyId} could not be told that its assistant changed", companyId);
            }
        }
    }
}
