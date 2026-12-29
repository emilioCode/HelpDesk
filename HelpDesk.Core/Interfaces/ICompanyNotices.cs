using System.Threading.Tasks;

namespace HelpDesk.Core.Interfaces
{
    // What the people connected from a company are told at once. An implementation never fails: what was saved stays saved.
    public interface ICompanyNotices
    {
        /// <summary>The assistant of the company was switched on or off. The notice does not say which: whoever hears it asks.</summary>
        Task AssistantChanged(int companyId);
    }
}
