using HelpDesk.Core.Constants;
using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Core.Security;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace HelpDesk.Core.Services
{
    public class BusinessService : IBusinessService
    {
        private readonly IUnitOfWork _unitOfWork;
        private readonly ICurrentUser _currentUser;
        private readonly ISecretProtector _secretProtector;
        private readonly ICompanyNotices _notices;
        public BusinessService(IUnitOfWork unitOfWork, ICurrentUser currentUser, ISecretProtector secretProtector, ICompanyNotices notices)
        {
            _notices = notices;
            _unitOfWork = unitOfWork;
            _currentUser = currentUser;
            _secretProtector = secretProtector;
        }
        public async Task<IEnumerable<Empresa>> GetBusinessesByUserAccess(int userId)
        {
            var user = await _unitOfWork.UserRepository.GetById(_currentUser.ResolveUserId(userId));
            var businesses = new List<Empresa>();
            if (user.Acceso == Roles.Root)
            {
                var result = _unitOfWork.BusinessRepository.GetAll().OrderByDescending(x => x.Id);
                businesses.AddRange(result);
            }
            else
            {
                var businesss = await _unitOfWork.BusinessRepository.GetById(user.IdEmpresa);
                businesses.Add(businesss);
            }
            return businesses.AsEnumerable();
        }

        public async Task<Empresa> CreateBusinness(int userId, Empresa business)
        {
            var user = await _unitOfWork.UserRepository.GetById(_currentUser.ResolveUserId(userId));
            if(user.Acceso != Roles.Root)
            {
                throw new Exception("Esta cuenta no puede crear empresas.");
            }
            business.Contrasena = _secretProtector.Protect(business.Contrasena);
            business.Habilitado = true;
            business.AsistenteHabilitado ??= true;
            await _unitOfWork.BusinessRepository.Add(business);
            await _unitOfWork.SaveChangeAsync();
            return business;
        }

        public async Task<bool> UpdateBusiness(int userId, Empresa business)
        {
            userId = _currentUser.ResolveUserId(userId);
            if(userId <= 0)
            {
                throw new Exception("Se requiere un usuario válido para realizar la operación.");
            }
            var user = await _unitOfWork.UserRepository.GetById(userId);
            if (user.Acceso != Roles.Root)
            {
                if (user.Acceso == Roles.Admin)
                {
                    if(business.Id != user.IdEmpresa)
                    {
                        throw new Exception("El usuario no tiene acceso a esta empresa.");
                    }
                }
                else
                {
                    throw new Exception("Esta cuenta no puede modificar esta empresa.");
                }
            }

            var existing = _unitOfWork.BusinessRepository.GetAll().FirstOrDefault(x => x.Id == business.Id);
            var assistantChanged = false;
            if (existing != null)
            {
                // The mail password is never returned to the client: an empty value keeps the stored one.
                business.Contrasena = string.IsNullOrEmpty(business.Contrasena)
                    ? existing.Contrasena
                    : _secretProtector.Protect(business.Contrasena);
                if (user.Acceso != Roles.Root)
                {
                    // The user limit, the enabled flag and the assistant are only managed by ROOT.
                    business.Limit = existing.Limit;
                    business.Habilitado = existing.Habilitado;
                    business.AsistenteHabilitado = existing.AsistenteHabilitado;
                }
                // A client that does not send it leaves it as it is.
                business.AsistenteHabilitado ??= existing.AsistenteHabilitado;
                assistantChanged = business.AsistenteHabilitado != existing.AsistenteHabilitado;
            }
            _unitOfWork.BusinessRepository.Update(business);
            await _unitOfWork.SaveChangeAsync();
            // Only once it is saved, and only when it really changed.
            if (assistantChanged) await _notices.AssistantChanged(business.Id);

            return true;
        }

        // Whether the company of the signed-in person has the assistant, read now: the token may be older than the last change.
        public async Task<bool> IsAssistantEnabled()
        {
            var business = await _unitOfWork.BusinessRepository.GetById(_currentUser.CompanyId);
            return business?.AsistenteHabilitado == true;
        }

        public async Task<Empresa> GetById(int businessId)
        {
            return await _unitOfWork.BusinessRepository.GetById(businessId);
        }
    }
}
