using Inventory.Api.Services;
using Microsoft.AspNetCore.Mvc;
using MiniErp.Contracts;

namespace Inventory.Api.Controllers;

/// <summary>Item master + BOM in one response; read by the Planning service.</summary>
[ApiController]
[Route("api/master-data")]
public class MasterDataController(MasterDataCache cache) : ControllerBase
{
    [HttpGet]
    public Task<ItemMasterSnapshot> Get(CancellationToken ct) => cache.GetAsync(ct);
}
