using Inventory.Api.Domain;
using MiniErp.Contracts;

namespace Inventory.Api.Services;

public static class Mapping
{
    public static ItemDto ToDto(this Item i) => new(
        i.Id, i.Code, i.Name, i.Type.ToString(), i.Unit, i.LeadTimeWeeks, i.LotSize, i.OnHand, i.SafetyStock);
}
