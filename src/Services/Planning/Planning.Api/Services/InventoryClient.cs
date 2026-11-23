using MiniErp.Contracts;

namespace Planning.Api.Services;

public class InventoryClient(HttpClient http)
{
    public async Task<ItemMasterSnapshot> GetMasterDataAsync(CancellationToken ct)
        => await http.GetFromJsonAsync<ItemMasterSnapshot>("api/master-data", ct)
           ?? throw new InvalidOperationException("Inventory returned no master data.");
}
