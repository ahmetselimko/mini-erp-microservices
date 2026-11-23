using System.Net;
using MiniErp.Contracts;

namespace Orders.Api.Services;

public class InventoryClient(HttpClient http)
{
    public async Task<ItemDto?> GetItemAsync(int id, CancellationToken ct)
    {
        using var response = await http.GetAsync($"api/items/{id}", ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<ItemDto>(cancellationToken: ct);
    }
}
