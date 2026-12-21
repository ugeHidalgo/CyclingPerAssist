using System.Text.Json;
using System.Text.Json.Serialization;
using System.Security.Cryptography;
using System.Text;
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
app.MapGet("/api/v1/panel-setups", async Task<Ok<PanelSetupCollectionResponse>> (
    IPanelSetupStore store, CancellationToken cancellationToken) =>
{
    return TypedResults.Ok(await store.GetAsync(cancellationToken));
}).WithName("GetPanelSetups").WithSummary("Get the default owner's saved panel setups")
    .ProducesProblem(503);

app.MapPut("/api/v1/panel-setups/{id}", async Task<IResult> (
    string id, HttpRequest httpRequest, HttpResponse httpResponse,
    IPanelSetupStore store, ILogger<Program> logger, CancellationToken cancellationToken) =>
{
    if (!Guid.TryParse(id, out var panelId) || panelId == Guid.Empty ||
        httpRequest.Headers["Idempotency-Key"].Count != 1 ||
        !Guid.TryParse(httpRequest.Headers["Idempotency-Key"][0], out var operationId) || operationId == Guid.Empty)
        throw new BadHttpRequestException("A valid panel ID and idempotency key are required.");
    var match = httpRequest.Headers.IfMatch;
    var noneMatch = httpRequest.Headers.IfNoneMatch;
    Guid? expectedRevision = null;
    string condition;
    if (noneMatch.Count == 1 && noneMatch[0] == "*" && match.Count == 0)
        condition = "If-None-Match: *";
    else if (match.Count == 1 && noneMatch.Count == 0 && match[0] is string value &&
             value.Length == 38 && value[0] == '"' && value[^1] == '"' &&
             Guid.TryParse(value[1..^1], out var revision) && revision != Guid.Empty)
    {
        expectedRevision = revision;
        condition = $"If-Match: {value}";
    }
    else
        throw new BadHttpRequestException("A valid revision precondition is required.");
    if (!httpRequest.HasJsonContentType())
        throw new BadHttpRequestException("JSON metadata is required.");
    using var reader = new StreamReader(httpRequest.Body, Encoding.UTF8);
    var body = await reader.ReadToEndAsync(cancellationToken);
    var request = JsonSerializer.Deserialize<UpdatePanelSetupRequest>(body, metadataJson)
        ?? throw new BadHttpRequestException("Panel setup metadata is required.");
    var errors = request.Validate();
    if (errors.Count > 0)
    {
        logger.LogWarning("Invalid panel setup metadata was rejected.");
        return TypedResults.ValidationProblem(errors);
    }
    var identity = JsonSerializer.Serialize(new[] { "PUT", panelId.ToString(), condition, body });
    var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(identity)));
    var result = await store.SaveAsync(panelId, operationId, expectedRevision, fingerprint, request, cancellationToken);
    if (result.Revision is Guid resultRevision)
        httpResponse.Headers.Append("Panel-Revision", resultRevision.ToString());
    return TypedResults.StatusCode(result.StatusCode);
}).WithName("SavePanelSetup").WithSummary("Create or replace identified panel setup metadata")
    .Accepts<UpdatePanelSetupRequest>("application/json").ProducesProblem(400).ProducesProblem(503);

app.MapDelete("/api/v1/panel-setups/{id}", async Task<IResult> (
    string id, HttpRequest request, IPanelSetupStore store, CancellationToken cancellationToken) =>
{
    if (!Guid.TryParse(id, out var panelId) || panelId == Guid.Empty ||
        request.Headers["Idempotency-Key"].Count != 1 ||
        !Guid.TryParse(request.Headers["Idempotency-Key"][0], out var operationId) || operationId == Guid.Empty)
        throw new BadHttpRequestException("A valid panel ID and idempotency key are required.");
    var match = request.Headers.IfMatch;
    if (request.Headers.IfNoneMatch.Count != 0 || match.Count != 1 || match[0] is not string value ||
        value.Length != 38 || value[0] != '"' || value[^1] != '"' ||
        !Guid.TryParse(value[1..^1], out var revision) || revision == Guid.Empty)
        throw new BadHttpRequestException("A valid revision precondition is required.");
    var identity = JsonSerializer.Serialize(new[] { "DELETE", panelId.ToString(), $"If-Match: {value}" });
    var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(identity)));
    var result = await store.DeleteAsync(panelId, operationId, revision, fingerprint, cancellationToken);
    return TypedResults.StatusCode(result.StatusCode);
}).WithName("DeletePanelSetup").WithSummary("Delete an identified panel setup")
    .ProducesProblem(400).ProducesProblem(503);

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
