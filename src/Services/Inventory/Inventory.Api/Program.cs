using System.Text.Json.Serialization;
using Inventory.Api.Data;
using Inventory.Api.Services;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

var dbConnection = builder.Configuration.GetConnectionString("InventoryDb");
var redisConnection = builder.Configuration.GetConnectionString("Redis");

builder.Services.AddDatabaseInitialiser<InventoryDbContext>(SeedData.EnsureSeededAsync);
builder.Services.AddDbContext<InventoryDbContext>(o => o.UseNpgsql(dbConnection));

if (string.IsNullOrWhiteSpace(redisConnection))
    builder.Services.AddDistributedMemoryCache();
else
    builder.Services.AddStackExchangeRedisCache(o => { o.Configuration = redisConnection; o.InstanceName = "minierp:"; });

builder.Services.AddScoped<MasterDataCache>();
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var health = builder.Services.AddHealthChecks();
if (!string.IsNullOrWhiteSpace(dbConnection)) health.AddNpgSql(dbConnection, name: "postgres");

var app = builder.Build();

app.UseExceptionHandler();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.MapControllers();
app.MapHealthChecks("/health");

app.Run();

public partial class Program { }
