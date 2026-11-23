using System.Net;
using System.Net.Http.Json;
using MiniErp.Contracts;

namespace Inventory.Api.Tests;

public class ItemsApiTests : IClassFixture<InventoryApiFactory>
{
    private readonly HttpClient _client;

    public ItemsApiTests(InventoryApiFactory factory) => _client = factory.CreateClient();

    private static object NewItem(string code, decimal onHand = 0) => new
    {
        code, name = "Test " + code, type = "Component", unit = "pcs",
        leadTimeWeeks = 1, lotSize = 0, onHand, safetyStock = 0,
    };

    [Fact]
    public async Task Seeded_bicycle_has_bom()
    {
        var items = await _client.GetFromJsonAsync<List<ItemDto>>("/api/items");
        var bike = Assert.Single(items!, i => i.Code == "BIKE-CITY");

        var bom = await _client.GetFromJsonAsync<List<BomLineDtoView>>($"/api/items/{bike.Id}/bom");
        Assert.Contains(bom!, l => l.ChildCode == "WHEEL-28" && l.QuantityPer == 2);
    }

    [Fact]
    public async Task Create_then_get_item()
    {
        var created = await _client.PostAsJsonAsync("/api/items", NewItem("bolt-m6", 10));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var dto = await created.Content.ReadFromJsonAsync<ItemDto>();
        Assert.Equal("BOLT-M6", dto!.Code); // codes are normalised to upper case

        var fetched = await _client.GetFromJsonAsync<ItemDto>($"/api/items/{dto.Id}");
        Assert.Equal(10, fetched!.OnHand);
    }

    [Fact]
    public async Task Duplicate_code_is_rejected()
    {
        await _client.PostAsJsonAsync("/api/items", NewItem("DUP-1"));
        var second = await _client.PostAsJsonAsync("/api/items", NewItem("DUP-1"));
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
    }

    [Fact]
    public async Task Stock_cannot_go_negative()
    {
        var dto = await (await _client.PostAsJsonAsync("/api/items", NewItem("NUT-1", 5))).Content.ReadFromJsonAsync<ItemDto>();
        var response = await _client.PostAsJsonAsync($"/api/items/{dto!.Id}/stock-adjustments", new { quantity = -6, reason = "issue" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }

    [Fact]
    public async Task Bom_cycle_is_rejected()
    {
        var a = await (await _client.PostAsJsonAsync("/api/items", NewItem("CYC-A"))).Content.ReadFromJsonAsync<ItemDto>();
        var b = await (await _client.PostAsJsonAsync("/api/items", NewItem("CYC-B"))).Content.ReadFromJsonAsync<ItemDto>();

        var first = await _client.PostAsJsonAsync($"/api/items/{a!.Id}/bom", new { childItemId = b!.Id, quantityPer = 1 });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var cycle = await _client.PostAsJsonAsync($"/api/items/{b.Id}/bom", new { childItemId = a.Id, quantityPer = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, cycle.StatusCode);
    }

    [Fact]
    public async Task Master_data_contains_items_and_bom_lines()
    {
        var snapshot = await _client.GetFromJsonAsync<ItemMasterSnapshot>("/api/master-data");
        Assert.NotEmpty(snapshot!.Items);
        Assert.NotEmpty(snapshot.BomLines);
    }

    private sealed record BomLineDtoView(int Id, int ChildItemId, string ChildCode, string ChildName, decimal QuantityPer, string Unit);
}
