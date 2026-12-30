
using HelpDesk.Core.DTOs;
using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Responses;
using Microsoft.AspNetCore.Mvc;
using System.Collections.Generic;
using System.Threading.Tasks;
using HelpDesk.Core.Constants;

namespace HelpDesk.Controllers
{
    [Produces("application/json")]
    [Route("api/[controller]")]
    [ApiController]
    public class BusinessController : ControllerBase
    {
        private readonly IBusinessService _businessService;
        private readonly IHelpDeskMapper _mapper;
        public BusinessController(IBusinessService businessService, IHelpDeskMapper mapper)
        {
            _businessService = businessService;
            _mapper = mapper;
        }

        // GET: api/Business/1
        [HttpGet("{userId}")]
        public async Task<IActionResult> Get(int userId)
        {
            var businesses = await _businessService.GetBusinessesByUserAccess(userId);
            var businessDtos = _mapper.Map(businesses);
            if (businessDtos != null)
            {
                // The mail password is never sent back to the client.
                foreach (var businessDto in businessDtos) businessDto.Contrasena = null;
            }
            return Ok(businessDtos);
        }

        // GET: api/Business/Assistant
        // What the front end needs to know on every load, for any role: only the flag, and only of the company of the token.
        [HttpGet("Assistant")]
        public async Task<IActionResult> Assistant()
        {
            return Ok(new { asistenteHabilitado = await _businessService.IsAssistantEnabled() });
        }

        // POST: api/Business/1
        [HttpPost("{userId}")]
        public async Task<IActionResult> Post(int userId, [FromBody] EmpresaDto businessDto)
        {
            var business = _mapper.Map(businessDto);
            business = await _businessService.CreateBusinness(userId, business);
            var created = _mapper.Map(business);
            if (created != null) created.Contrasena = null;
            var response = ObjectResponse.Saved(Messages.Saved, created);
            return Ok(response);
        }

        // PUT: api/Business/Put/5
        //[HttpPut("{id}")]
        [HttpPost("[action]/{userId}")]
        public async Task<IActionResult> Put(int userId, [FromBody] EmpresaDto businessDto)
        {
            var business = _mapper.Map(businessDto);
            var result = await _businessService.UpdateBusiness(userId, business);
            var response = ObjectResponse.Saved(Messages.Updated, result);
            return Ok(response);
        }
    }
}
