using System.Text.Json;
using System.Text.Json.Serialization;
using CyclingPerformanceAssistant.Api.Contracts;
using CyclingPerformanceAssistant.Api.Data;
using CyclingPerformanceAssistant.Api.Middleware;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(
    builder.Configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("The setup database connection is not configured."),
    postgres => postgres.SetPostgresVersion(16, 0)));
builder.Services.AddScoped<IPanelSetupStore, PanelSetupStore>();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddOpenApi();

var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
}

app.UseExceptionHandler();
app.UseStatusCodePages();
if (app.Environment.IsDevelopment())
    app.MapOpenApi();
app.UseDefaultFiles();
app.UseStaticFiles();

var metadataJson = new JsonSerializerOptions(JsonSerializerDefaults.Web)
{
    NumberHandling = JsonNumberHandling.Strict,
    PropertyNameCaseInsensitive = false,
    AllowDuplicateProperties = false
};
app.MapGet("/api/v1/panel-setup", async Task<Results<Ok<PanelSetupResponse>, NotFound>> (
    IPanelSetupStore store, CancellationToken cancellationToken) =>
{
    var setup = await store.GetAsync(cancellationToken);
    return setup is null ? TypedResults.NotFound() : TypedResults.Ok(setup);
}).WithName("GetPanelSetup").WithSummary("Get the default owner's saved panel setup")
    .ProducesProblem(503);

app.MapPut("/api/v1/panel-setup", async Task<Results<Ok<PanelSetupResponse>, ValidationProblem>> (
    HttpRequest httpRequest, IPanelSetupStore store, ILogger<Program> logger, CancellationToken cancellationToken) =>
{
    if (!httpRequest.HasJsonContentType())
        throw new BadHttpRequestException("JSON metadata is required.");
    var request = await httpRequest.ReadFromJsonAsync<UpdatePanelSetupRequest>(metadataJson, cancellationToken)
        ?? throw new BadHttpRequestException("Panel setup metadata is required.");
    var errors = request.Validate();
    if (errors.Count > 0)
    {
        logger.LogWarning("Invalid panel setup metadata was rejected.");
        return TypedResults.ValidationProblem(errors);
    }
    return TypedResults.Ok(await store.SaveAsync(request, cancellationToken));
}).WithName("SavePanelSetup").WithSummary("Create or replace committed panel setup metadata")
    .Accepts<UpdatePanelSetupRequest>("application/json").ProducesProblem(400).ProducesProblem(503);

app.MapGet("/health/live", (CancellationToken cancellationToken) => TypedResults.Ok())
    .WithName("GetLiveness").WithSummary("Check whether the API process is alive");
app.MapGet("/health/ready", async Task<Results<Ok, ProblemHttpResult>> (
    AppDbContext database, CancellationToken cancellationToken) =>
    await database.Database.CanConnectAsync(cancellationToken)
        ? TypedResults.Ok()
        : TypedResults.Problem(statusCode: 503, title: "Setup store unavailable"))
    .WithName("GetReadiness").WithSummary("Check API and PostgreSQL readiness");

var summaries = new[]
{
    "Freezing", "Bracing", "Chilly", "Cool", "Mild", "Warm", "Balmy", "Hot", "Sweltering", "Scorching"
};

app.MapGet("/weatherforecast", () =>
{
    var forecast =  Enumerable.Range(1, 5).Select(index =>
        new WeatherForecast
        (
            DateOnly.FromDateTime(DateTime.Now.AddDays(index)),
            Random.Shared.Next(-20, 55),
            summaries[Random.Shared.Next(summaries.Length)]
        ))
        .ToArray();
    return forecast;
});

app.Map("/api/{**path}", () => TypedResults.NotFound());
app.MapFallbackToFile("index.html");

app.Run();

record WeatherForecast(DateOnly Date, int TemperatureC, string? Summary)
{
    public int TemperatureF => 32 + (int)(TemperatureC / 0.5556);
}

public partial class Program { }
