using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using MiniErp.Messaging;
using Orders.Api.Data;
using Orders.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var dbConnection = builder.Configuration.GetConnectionString("OrdersDb");

builder.Services.AddDatabaseInitialiser<OrdersDbContext>();
builder.Services.AddDbContext<OrdersDbContext>(o => o.UseNpgsql(dbConnection));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddRabbitMq();
builder.Services.AddHostedService<OutboxPublisher>();

builder.Services.AddHttpClient<InventoryClient>(c =>
        c.BaseAddress = new Uri(builder.Configuration["Services:Inventory"] ?? "http://localhost:5101/"))
    .AddStandardResilienceHandler(); // retries, timeout and circuit breaker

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
