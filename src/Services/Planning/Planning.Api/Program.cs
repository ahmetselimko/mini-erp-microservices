using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using MiniErp.Messaging;
using Planning.Api.Data;
using Planning.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var dbConnection = builder.Configuration.GetConnectionString("PlanningDb");

builder.Services.AddDatabaseInitialiser<PlanningDbContext>();
builder.Services.AddDbContext<PlanningDbContext>(o => o.UseNpgsql(dbConnection));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.Configure<MrpOptions>(builder.Configuration.GetSection("Mrp"));
builder.Services.AddScoped<MrpService>();

builder.Services.AddRabbitMq();
builder.Services.AddHostedService<OrderEventsSubscriber>();

builder.Services.AddHttpClient<InventoryClient>(c =>
        c.BaseAddress = new Uri(builder.Configuration["Services:Inventory"] ?? "http://localhost:5101/"))
    .AddStandardResilienceHandler();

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
