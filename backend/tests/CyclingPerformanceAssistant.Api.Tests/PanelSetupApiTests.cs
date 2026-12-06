using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;

namespace CyclingPerformanceAssistant.Api.Tests;

[Collection(PanelSetupPostgresCollection.Name)]
public sealed class PanelSetupApiTests(PanelSetupPostgresFixture postgres)
{
    internal const string Endpoint = "/api/v1/panel-setup";
    internal const string HandleId = "d30a23ec-98fd-4a0a-bd9a-78b327702a70";

    internal static JsonObject ValidWrite(string title = "Morning ride") => new()
    {
        ["title"] = title, ["x"] = 12, ["y"] = 24, ["width"] = 640, ["height"] = 320,
        ["horizontalDataField"] = "distance", ["verticalDataField"] = "enhanced_speed",
        ["source"] = new JsonObject { ["fileName"] = "authorized-activity.fit", ["handleId"] = HandleId }
    };

    internal static async Task<JsonElement> ReadCommittedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(
            new[] { "height", "horizontalDataField", "id", "ownerId", "source", "title",
                "verticalDataField", "width", "x", "y" },
            body.EnumerateObject().Select(property => property.Name).Order().ToArray());
        Assert.Equal("default", body.GetProperty("ownerId").GetString());
        Assert.True(Guid.TryParse(body.GetProperty("id").GetString(), out var id));
        Assert.NotEqual(Guid.Empty, id);
        return body;
    }

    internal static async Task AssertProblemAsync(HttpResponseMessage response, HttpStatusCode status)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal((int)status, problem.GetProperty("status").GetInt32());
        Assert.False(string.IsNullOrWhiteSpace(problem.GetProperty("title").GetString()));
    }

    private static void AssertWriteMatches(JsonObject write, JsonElement response)
    {
        foreach (var property in write)
            Assert.True(JsonNode.DeepEquals(property.Value,
                JsonNode.Parse(response.GetProperty(property.Key).GetRawText())),
                $"The committed {property.Key} must match the submitted metadata.");
    }

    [Fact]
    public async Task OpeningTheApplicationDoesNotCreateASetup()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Endpoint)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Endpoint)).StatusCode);
    }

    [Fact]
    public async Task FirstSaveAndUpdateReturnCommittedMetadataWithStableServerIdentity()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var first = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, ValidWrite()));
        AssertWriteMatches(ValidWrite(), first);
        var update = ValidWrite("Evening ride");
        update["x"] = 30;
        update["source"] = null;
        var second = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, update));
        AssertWriteMatches(update, second);
        Assert.Equal(first.GetProperty("id").GetString(), second.GetProperty("id").GetString());
        Assert.Equal("Evening ride", second.GetProperty("title").GetString());
        Assert.Equal(30, second.GetProperty("x").GetInt32());
        Assert.Equal(JsonValueKind.Null, second.GetProperty("source").ValueKind);
        var restored = await ReadCommittedAsync(await client.GetAsync(Endpoint));
        Assert.Equal(second.ToString(), restored.ToString());
    }

    public static IEnumerable<object[]> InvalidWrites()
    {
        foreach (var (field, value) in new (string, JsonNode?)[]
        {
            ("title", JsonValue.Create(new string('a', 201))),
            ("title", null), ("x", JsonValue.Create(-1)), ("y", JsonValue.Create(-1)),
            ("width", JsonValue.Create(199)), ("height", JsonValue.Create(199)),
            ("x", JsonValue.Create(1.5)), ("height", JsonValue.Create("200")),
            ("horizontalDataField", JsonValue.Create("position_lat")),
            ("horizontalDataField", JsonValue.Create("unrecognized_field")),
            ("verticalDataField", JsonValue.Create("gps_accuracy")),
            ("verticalDataField", JsonValue.Create("unrecognized_field")),
            ("ownerId", JsonValue.Create("another-owner")),
            ("id", JsonValue.Create(Guid.NewGuid().ToString())),
            ("telemetry", new JsonArray(1, 2, 3))
        })
        {
            var write = ValidWrite();
            write[field] = value;
            yield return [write.ToJsonString()];
        }
        foreach (var field in new[] { "title", "x", "y", "width", "height", "source" })
        {
            var write = ValidWrite();
            write.Remove(field);
            yield return [write.ToJsonString()];
        }
        foreach (var source in new JsonObject[]
        {
            new() { ["handleId"] = HandleId },
            new() { ["fileName"] = "ride.fit" },
            new() { ["fileName"] = "", ["handleId"] = HandleId },
            new() { ["fileName"] = "ride.fit", ["handleId"] = "not-a-uuid" },
            new() { ["fileName"] = "ride.fit", ["handleId"] = HandleId, ["bytes"] = "sensitive" }
        })
        {
            var write = ValidWrite();
            write["source"] = source;
            yield return [write.ToJsonString()];
        }
    }

    [Theory]
    [MemberData(nameof(InvalidWrites))]
    public async Task InvalidContractsReturn400WithoutChangingTheSavedSetup(string json)
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var saved = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, ValidWrite()));
        using var content = new StringContent(json, System.Text.Encoding.UTF8, "application/json");
        await AssertProblemAsync(await client.PutAsync(Endpoint, content), HttpStatusCode.BadRequest);
        Assert.Equal(saved.ToString(), (await ReadCommittedAsync(await client.GetAsync(Endpoint))).ToString());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task EmptyTitleAndOptionalSourceAreAccepted(bool sessionOnlySource)
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var write = ValidWrite("");
        write["width"] = 200;
        write["height"] = 200;
        write["source"] = sessionOnlySource
            ? new JsonObject { ["fileName"] = "ride.fit", ["handleId"] = null }
            : null;
        var saved = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, write));
        Assert.Equal("", saved.GetProperty("title").GetString());
        Assert.Equal(200, saved.GetProperty("width").GetInt32());
        Assert.Equal(200, saved.GetProperty("height").GetInt32());
    }

    [Fact]
    public async Task LegacyNullAxesAreAcceptedAndRestoredWithoutInference()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var write = ValidWrite();
        write["horizontalDataField"] = null;
        write["verticalDataField"] = null;
        var saved = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, write));
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("horizontalDataField").ValueKind);
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("verticalDataField").ValueKind);
        var restored = await ReadCommittedAsync(await client.GetAsync(Endpoint));
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("horizontalDataField").ValueKind);
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("verticalDataField").ValueKind);
    }

    [Fact]
    public async Task SetupResponsesExposeOnlyApprovedMetadataIncludingAxisIdentifiers()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var saved = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, ValidWrite()));
        Assert.Equal("distance", saved.GetProperty("horizontalDataField").GetString());
        Assert.Equal("enhanced_speed", saved.GetProperty("verticalDataField").GetString());
        Assert.DoesNotContain("observations", saved.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("absolutePath", saved.ToString(), StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("PUT")]
    public async Task DatabaseFailureReturns503AndPreservesThePreviouslyCommittedSetup(string method)
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var saved = await ReadCommittedAsync(await client.PutAsJsonAsync(Endpoint, ValidWrite()));
        await host.SetDatabaseAvailableAsync(false);
        try
        {
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/live")).StatusCode);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.GetAsync("/health/ready")).StatusCode);
            var response = method == "GET"
                ? await client.GetAsync(Endpoint)
                : await client.PutAsJsonAsync(Endpoint, ValidWrite("Must not commit"));
            await AssertProblemAsync(response, HttpStatusCode.ServiceUnavailable);
            var body = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("authorized-activity.fit", body);
            Assert.DoesNotContain("Host=", body);
        }
        finally
        {
            await host.SetDatabaseAvailableAsync(true);
        }
        Assert.Equal(saved.ToString(), (await ReadCommittedAsync(await client.GetAsync(Endpoint))).ToString());
    }

    [Fact]
    public async Task DevelopmentOpenApiDocumentsSetupAndHealthEndpoints()
    {
        await using var host = await postgres.CreateHostAsync();
        await using var development = host.WithWebHostBuilder(builder => builder.UseEnvironment("Development"));
        using var client = development.CreateClient();
        var response = await client.GetAsync("/openapi/v1.json");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var document = await response.Content.ReadFromJsonAsync<JsonElement>();
        var paths = document.GetProperty("paths");
        Assert.True(paths.GetProperty(Endpoint).TryGetProperty("get", out _));
        Assert.True(paths.GetProperty(Endpoint).TryGetProperty("put", out _));
        Assert.True(paths.TryGetProperty("/health/live", out _));
        Assert.True(paths.TryGetProperty("/health/ready", out _));
    }
}
