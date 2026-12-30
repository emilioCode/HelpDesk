using HelpDesk.Core.Entities;
using HelpDesk.Core.Interfaces;
using HelpDesk.Core.Services;
using HelpDesk.Hubs;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;
using Moq;
using NUnit.Framework;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace HelpDesk.Tests.Services
{
    public class AssistantNoticeSendingTests
    {
        private readonly Mock<IUnitOfWork> _unitOfWork = new Mock<IUnitOfWork>();
        private readonly Mock<ICompanyNotices> _notices = new Mock<ICompanyNotices>();

        private BusinessService Service(string role)
        {
            var users = new Mock<IUserRepository>();
            users.Setup(r => r.GetById(1)).ReturnsAsync(new Usuario { Id = 1, IdEmpresa = 1, Acceso = role });
            var businesses = new Mock<IRepository<Empresa>>();
            businesses.Setup(r => r.GetAll()).Returns(new List<Empresa> { new Empresa { Id = 1, AsistenteHabilitado = true } });
            _unitOfWork.Setup(u => u.UserRepository).Returns(users.Object);
            _unitOfWork.Setup(u => u.BusinessRepository).Returns(businesses.Object);
            var current = Mock.Of<ICurrentUser>(u => u.IsAuthenticated == true && u.Id == 1);
            return new BusinessService(_unitOfWork.Object, current, Mock.Of<ISecretProtector>(), _notices.Object);
        }

        private static Empresa Off() => new Empresa { Id = 1, AsistenteHabilitado = false };

        [Test]
        public async Task TheNotice_IsSentAfterTheSave()
        {
            var order = new List<string>();
            _unitOfWork.Setup(u => u.SaveChangeAsync()).Returns(() => { order.Add("saved"); return Task.CompletedTask; });
            _notices.Setup(n => n.AssistantChanged(1)).Returns(() => { order.Add("told"); return Task.CompletedTask; });

            await Service("ROOT").UpdateBusiness(1, Off());

            Assert.That(order, Is.EqualTo(new[] { "saved", "told" }));
        }

        [Test]
        public void NoNotice_WhenTheSaveFails()
        {
            _unitOfWork.Setup(u => u.SaveChangeAsync()).ThrowsAsync(new InvalidOperationException());

            Assert.ThrowsAsync<InvalidOperationException>(() => Service("ROOT").UpdateBusiness(1, Off()));

            _notices.Verify(n => n.AssistantChanged(It.IsAny<int>()), Times.Never);
        }

        [Test]
        public async Task NoNotice_WhenSomebodyElseThanRootSendsAChange()
        {
            await Service("ADMINISTRADOR").UpdateBusiness(1, Off());

            _notices.Verify(n => n.AssistantChanged(It.IsAny<int>()), Times.Never);
        }

        [Test]
        public void ANoticeThatCannotBeSent_IsOnlyLogged()
        {
            var group = new Mock<IClientProxy>();
            group.Setup(g => g.SendCoreAsync(HubCompanyNotices.AssistantEvent, It.IsAny<object[]>(), It.IsAny<CancellationToken>()))
                .ThrowsAsync(new InvalidOperationException());
            var hub = new Mock<IHubContext<HelpDeskHub>>();
            hub.Setup(h => h.Clients.Group("empresa-7")).Returns(group.Object);
            var logger = new Mock<ILogger<HubCompanyNotices>>();

            Assert.DoesNotThrowAsync(() => new HubCompanyNotices(hub.Object, logger.Object).AssistantChanged(7));

            Assert.That(logger.Invocations.Single().Arguments[0], Is.EqualTo(LogLevel.Warning));
        }
    }
}
