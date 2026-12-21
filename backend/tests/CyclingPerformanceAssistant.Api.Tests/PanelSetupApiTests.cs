using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;

namespace CyclingPerformanceAssistant.Api.Tests;

[Collection(PanelSetupPostgresCollection.Name)]
public sealed class PanelSetupApiTests(PanelSetupPostgresFixture postgres)
{
    internal const string Endpoint = "/api/v1/panel-setups";
    internal const string HandleId = "d30a23ec-98fd-4a0a-bd9a-78b327702a70";

    internal static JsonObject ValidWrite(string title = "Morning ride") => new()
    {
        ["title"] = title, ["x"] = 12, ["y"] = 24, ["width"] = 640, ["height"] = 320,
        ["horizontalDataField"] = "distance", ["verticalDataField"] = "enhanced_speed",
        ["source"] = new JsonObject { ["fileName"] = "authorized-activity.fit", ["handleId"] = HandleId }
    };

    internal static async Task<JsonElement> ReadCommittedAsync(HttpClient client, Guid panelId)
    {
        var collection = await ReadCollectionAsync(client);
        var body = Assert.Single(collection.GetProperty("panels").EnumerateArray(),
            panel => panel.GetProperty("id").GetGuid() == panelId);
        Assert.Equal(
            new[] { "height", "horizontalDataField", "id", "ownerId", "revision", "source", "title",
                "verticalDataField", "width", "x", "y" },
            body.EnumerateObject().Select(property => property.Name).Order().ToArray());
        Assert.Equal("default", body.GetProperty("ownerId").GetString());
        Assert.True(Guid.TryParse(body.GetProperty("id").GetString(), out var id));
        Assert.NotEqual(Guid.Empty, id);
        return body;
    }

    internal static async Task<JsonElement> SaveAndReadAsync(
        HttpClient client, Guid panelId, JsonObject write, Guid? revision = null)
    {
        var newRevision = await ReadRevisionAsync(await SaveCollectionAsync(client, panelId, Guid.NewGuid(), write, revision));
        var committed = await ReadCommittedAsync(client, panelId);
        Assert.Equal(newRevision, committed.GetProperty("revision").GetGuid());
        return committed;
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
        for (var index = 0; index < 2; index++)
        {
            var collection = await ReadCollectionAsync(client);
            Assert.False(collection.GetProperty("initialized").GetBoolean());
            Assert.Empty(collection.GetProperty("panels").EnumerateArray());
        }
    }

    [Fact]
    public async Task FirstSaveAndUpdateReturnCommittedMetadataWithStableServerIdentity()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var first = await SaveAndReadAsync(client, id, ValidWrite());
        AssertWriteMatches(ValidWrite(), first);
        var update = ValidWrite("Evening ride");
        update["x"] = 30;
        update["source"] = null;
        var second = await SaveAndReadAsync(client, id, update, first.GetProperty("revision").GetGuid());
        AssertWriteMatches(update, second);
        Assert.Equal(first.GetProperty("id").GetString(), second.GetProperty("id").GetString());
        Assert.Equal("Evening ride", second.GetProperty("title").GetString());
        Assert.Equal(30, second.GetProperty("x").GetInt32());
        Assert.Equal(JsonValueKind.Null, second.GetProperty("source").ValueKind);
        var restored = await ReadCommittedAsync(client, id);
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
        var id = Guid.NewGuid();
        var saved = await SaveAndReadAsync(client, id, ValidWrite());
        using var request = new HttpRequestMessage(HttpMethod.Put, $"{Endpoint}/{id}")
        {
            Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json")
        };
        request.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        request.Headers.TryAddWithoutValidation("If-Match", $"\"{saved.GetProperty("revision").GetGuid()}\"");
        await AssertProblemAsync(await client.SendAsync(request), HttpStatusCode.BadRequest);
        Assert.Equal(saved.ToString(), (await ReadCommittedAsync(client, id)).ToString());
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
        var saved = await SaveAndReadAsync(client, Guid.NewGuid(), write);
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
        var id = Guid.NewGuid();
        var saved = await SaveAndReadAsync(client, id, write);
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("horizontalDataField").ValueKind);
        Assert.Equal(JsonValueKind.Null, saved.GetProperty("verticalDataField").ValueKind);
        var restored = await ReadCommittedAsync(client, id);
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("horizontalDataField").ValueKind);
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("verticalDataField").ValueKind);
    }

    [Fact]
    public async Task SetupResponsesExposeOnlyApprovedMetadataIncludingAxisIdentifiers()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var saved = await SaveAndReadAsync(client, Guid.NewGuid(), ValidWrite());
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
        var id = Guid.NewGuid();
        var saved = await SaveAndReadAsync(client, id, ValidWrite());
        await host.SetDatabaseAvailableAsync(false);
        try
        {
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/live")).StatusCode);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.GetAsync("/health/ready")).StatusCode);
            var response = method == "GET"
                ? await client.GetAsync(Endpoint)
                : await SaveCollectionAsync(client, id, Guid.NewGuid(), ValidWrite("Must not commit"),
                    saved.GetProperty("revision").GetGuid());
            await AssertProblemAsync(response, HttpStatusCode.ServiceUnavailable);
            var body = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("authorized-activity.fit", body);
            Assert.DoesNotContain("Host=", body);
        }
        finally
        {
            await host.SetDatabaseAvailableAsync(true);
        }
        Assert.Equal(saved.ToString(), (await ReadCommittedAsync(client, id)).ToString());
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
        Assert.True(paths.GetProperty($"{Endpoint}/{{id}}").TryGetProperty("put", out _));
        Assert.True(paths.TryGetProperty("/health/live", out _));
        Assert.True(paths.TryGetProperty("/health/ready", out _));
    }

    internal const string CollectionEndpoint = "/api/v1/panel-setups";

    internal static async Task<HttpResponseMessage> SaveCollectionAsync(
        HttpClient client, Guid panelId, Guid operationId, JsonObject write, Guid? revision = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, $"{CollectionEndpoint}/{panelId}")
        {
            Content = JsonContent.Create(write)
        };
        request.Headers.Add("Idempotency-Key", operationId.ToString());
        request.Headers.TryAddWithoutValidation(
            revision is null ? "If-None-Match" : "If-Match",
            revision is null ? "*" : $"\"{revision}\"");
        return await client.SendAsync(request);
    }

    internal static async Task<Guid> ReadRevisionAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("", await response.Content.ReadAsStringAsync());
        Assert.True(response.Headers.TryGetValues("Panel-Revision", out var values));
        Assert.True(Guid.TryParse(Assert.Single(values), out var revision));
        Assert.NotEqual(Guid.Empty, revision);
        return revision;
    }

    internal static async Task<HttpResponseMessage> DeleteCollectionAsync(
        HttpClient client, Guid panelId, Guid operationId, Guid revision)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"{CollectionEndpoint}/{panelId}");
        request.Headers.Add("Idempotency-Key", operationId.ToString());
        request.Headers.TryAddWithoutValidation("If-Match", $"\"{revision}\"");
        return await client.SendAsync(request);
    }

    internal static async Task<JsonElement> ReadCollectionAsync(HttpClient client)
    {
        using var response = await client.GetAsync(CollectionEndpoint);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task DeleteIsVersionedOwnerScopedAndIdempotent()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var revision = await ReadRevisionAsync(await SaveCollectionAsync(client, first, Guid.NewGuid(), ValidWrite()));
        await ReadRevisionAsync(await SaveCollectionAsync(client, second, Guid.NewGuid(), ValidWrite("Other")));
        var conflict = Guid.NewGuid();
        var stale = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.PreconditionFailed, (await DeleteCollectionAsync(client, first, conflict, stale)).StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed, (await DeleteCollectionAsync(client, first, conflict, stale)).StatusCode);
        var key = Guid.NewGuid();
        var deleted = await DeleteCollectionAsync(client, first, key, revision);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal("", await deleted.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteCollectionAsync(client, first, key, revision)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await DeleteCollectionAsync(client, second, key, revision)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteCollectionAsync(client, first, Guid.NewGuid(), revision)).StatusCode);
        var remaining = Assert.Single((await ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
        Assert.Equal(second, remaining.GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task DeleteRejectsInvalidIdentityAndPreconditions()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        foreach (var (id, key, condition) in new[] {
            ("invalid", Guid.NewGuid().ToString(), $"\"{Guid.NewGuid()}\""),
            (Guid.NewGuid().ToString(), "invalid", $"\"{Guid.NewGuid()}\""),
            (Guid.NewGuid().ToString(), Guid.NewGuid().ToString(), "*"),
        })
        {
            using var request = new HttpRequestMessage(HttpMethod.Delete, $"{CollectionEndpoint}/{id}");
            request.Headers.TryAddWithoutValidation("Idempotency-Key", key);
            request.Headers.TryAddWithoutValidation("If-Match", condition);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.SendAsync(request)).StatusCode);
        }
    }

    [Fact]
    public async Task DeleteCannotRemoveAnotherOwnersPanel()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var revision = await ReadRevisionAsync(await SaveCollectionAsync(client, id, Guid.NewGuid(), ValidWrite()));
        await using var connection = new Npgsql.NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var move = new Npgsql.NpgsqlCommand("UPDATE panel_setups SET owner_id = 'other-owner' WHERE id = @id", connection);
        move.Parameters.AddWithValue("id", id);
        await move.ExecuteNonQueryAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteCollectionAsync(client, id, Guid.NewGuid(), revision)).StatusCode);
        await using var query = new Npgsql.NpgsqlCommand("SELECT count(*) FROM panel_setups WHERE id = @id", connection);
        query.Parameters.AddWithValue("id", id);
        Assert.Equal(1L, await query.ExecuteScalarAsync());
    }

    [Fact]
    public async Task AbsentDeleteIsReplayedAndOperationKeyCannotBeReusedForSave()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var key = Guid.NewGuid();
        var revision = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteCollectionAsync(client, id, key, revision)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await DeleteCollectionAsync(client, id, key, revision)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await SaveCollectionAsync(client, id, key, ValidWrite())).StatusCode);
        Assert.False((await ReadCollectionAsync(client)).GetProperty("initialized").GetBoolean());
    }

    [Fact]
    public async Task CollectionDistinguishesFirstUseAndKeepsPanelIdsAndRevisionsIndependent()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var empty = await ReadCollectionAsync(client);
        Assert.False(empty.GetProperty("initialized").GetBoolean());
        Assert.Empty(empty.GetProperty("panels").EnumerateArray());

        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();
        var firstRevision = await ReadRevisionAsync(await SaveCollectionAsync(
            client, firstId, Guid.NewGuid(), ValidWrite("First")));
        var secondRevision = await ReadRevisionAsync(await SaveCollectionAsync(
            client, secondId, Guid.NewGuid(), ValidWrite("Second")));
        var collection = await ReadCollectionAsync(client);
        Assert.True(collection.GetProperty("initialized").GetBoolean());
        var panels = collection.GetProperty("panels").EnumerateArray().ToArray();
        Assert.Equal(2, panels.Length);
        var first = Assert.Single(panels, panel => panel.GetProperty("id").GetGuid() == firstId);
        var second = Assert.Single(panels, panel => panel.GetProperty("id").GetGuid() == secondId);
        Assert.Equal("default", first.GetProperty("ownerId").GetString());
        Assert.Equal(firstRevision, first.GetProperty("revision").GetGuid());
        Assert.Equal(secondRevision, second.GetProperty("revision").GetGuid());
        Assert.Equal("First", first.GetProperty("title").GetString());
        Assert.Equal("Second", second.GetProperty("title").GetString());
    }

    [Fact]
    public async Task CollectionSaveRequiresCurrentRevisionAndReplaysBeforeCheckingIt()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var createKey = Guid.NewGuid();
        var initial = ValidWrite();
        var firstRevision = await ReadRevisionAsync(await SaveCollectionAsync(client, id, createKey, initial));
        var updatedRevision = await ReadRevisionAsync(await SaveCollectionAsync(
            client, id, Guid.NewGuid(), ValidWrite("Updated"), firstRevision));
        Assert.NotEqual(firstRevision, updatedRevision);
        var replay = await SaveCollectionAsync(client, id, createKey, initial);
        Assert.Equal(firstRevision, await ReadRevisionAsync(replay));
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await SaveCollectionAsync(client, id, Guid.NewGuid(), ValidWrite("Stale"), firstRevision)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,
            (await SaveCollectionAsync(client, id, createKey, ValidWrite("Different"))).StatusCode);
        var panel = Assert.Single((await ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
        Assert.Equal("Updated", panel.GetProperty("title").GetString());
        Assert.Equal(updatedRevision, panel.GetProperty("revision").GetGuid());
    }

    [Fact]
    public async Task CollectionSaveRejectsMissingPreconditionsAndPrivateMetadata()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        using var missing = new HttpRequestMessage(HttpMethod.Put, $"{CollectionEndpoint}/{id}")
        {
            Content = JsonContent.Create(ValidWrite())
        };
        missing.Headers.Add("Idempotency-Key", Guid.NewGuid().ToString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.SendAsync(missing)).StatusCode);
        var privateWrite = ValidWrite();
        privateWrite["observations"] = new JsonArray(1, 2, 3);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await SaveCollectionAsync(client, id, Guid.NewGuid(), privateWrite)).StatusCode);
        var collection = await ReadCollectionAsync(client);
        Assert.False(collection.GetProperty("initialized").GetBoolean());
        Assert.Empty(collection.GetProperty("panels").EnumerateArray());
    }

    [Fact]
    public async Task CollectionRejectsMalformedIdentityAndMutationHeadersWithoutWriting()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        foreach (var (target, key, condition) in new[]
        {
            ("not-a-uuid", Guid.NewGuid().ToString(), "*"),
            (id.ToString(), "not-a-uuid", "*"),
            (id.ToString(), "", "*"),
            (id.ToString(), Guid.NewGuid().ToString(), "invalid"),
        })
        {
            using var request = new HttpRequestMessage(HttpMethod.Put, $"{CollectionEndpoint}/{target}")
            {
                Content = JsonContent.Create(ValidWrite())
            };
            if (key.Length > 0) request.Headers.TryAddWithoutValidation("Idempotency-Key", key);
            request.Headers.TryAddWithoutValidation("If-None-Match", condition);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.SendAsync(request)).StatusCode);
        }
        var invalid = ValidWrite();
        invalid["width"] = 199;
        Assert.Equal(HttpStatusCode.BadRequest,
            (await SaveCollectionAsync(client, id, Guid.NewGuid(), invalid)).StatusCode);
        var collection = await ReadCollectionAsync(client);
        Assert.False(collection.GetProperty("initialized").GetBoolean());
        Assert.Empty(collection.GetProperty("panels").EnumerateArray());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task CollectionAcceptsNullSourceOrNonemptyFilename(bool withSource)
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var write = ValidWrite();
        write["source"] = withSource
            ? new JsonObject { ["fileName"] = "ride.fit", ["handleId"] = null }
            : null;
        var id = Guid.NewGuid();
        await ReadRevisionAsync(await SaveCollectionAsync(client, id, Guid.NewGuid(), write));
        var panel = Assert.Single((await ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
        Assert.True(JsonNode.DeepEquals(write["source"], JsonNode.Parse(panel.GetProperty("source").GetRawText())));
        Assert.DoesNotContain("observations", panel.ToString(), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("absolutePath", panel.ToString(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task CollectionRejectsEmptyFilenameWithoutChangingSavedSetup()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var revision = await ReadRevisionAsync(await SaveCollectionAsync(client, id, Guid.NewGuid(), ValidWrite()));
        var before = await ReadCollectionAsync(client);
        var invalid = ValidWrite("Must not be saved");
        invalid["source"] = new JsonObject { ["fileName"] = "", ["handleId"] = null };
        Assert.Equal(HttpStatusCode.BadRequest,
            (await SaveCollectionAsync(client, id, Guid.NewGuid(), invalid, revision)).StatusCode);
        Assert.Equal(before.ToString(), (await ReadCollectionAsync(client)).ToString());
    }

    [Fact]
    public async Task CollectionDoesNotExposeOrUpdateAnotherOwnersSetup()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var ownId = Guid.NewGuid();
        await ReadRevisionAsync(await SaveCollectionAsync(client, ownId, Guid.NewGuid(), ValidWrite("Own")));
        var otherId = Guid.NewGuid();
        var otherRevision = await ReadRevisionAsync(
            await SaveCollectionAsync(client, otherId, Guid.NewGuid(), ValidWrite("Other owner")));
        await using var connection = new Npgsql.NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var seed = new Npgsql.NpgsqlCommand(
            "UPDATE panel_setups SET owner_id = 'other-owner' WHERE id = @id", connection);
        seed.Parameters.AddWithValue("id", otherId);
        Assert.Equal(1, await seed.ExecuteNonQueryAsync());
        var visible = (await ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray().ToArray();
        Assert.Single(visible);
        Assert.Equal(ownId, visible[0].GetProperty("id").GetGuid());
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await SaveCollectionAsync(client, otherId, Guid.NewGuid(), ValidWrite("Intrusion"), otherRevision)).StatusCode);
        await using var query = new Npgsql.NpgsqlCommand("SELECT title FROM panel_setups WHERE id = @id", connection);
        query.Parameters.AddWithValue("id", otherId);
        Assert.Equal("Other owner", await query.ExecuteScalarAsync());
    }

    [Fact]
    public async Task CollectionConcurrentRetriesApplyOnceAndRacingUpdatesHaveOneWinner()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var operation = Guid.NewGuid();
        var creates = await Task.WhenAll(Enumerable.Range(0, 4)
            .Select(_ => SaveCollectionAsync(client, id, operation, ValidWrite("Created"))));
        var revisions = await Task.WhenAll(creates.Select(ReadRevisionAsync));
        var initial = Assert.Single(revisions.Distinct());
        var keys = Enumerable.Range(0, 4).Select(_ => Guid.NewGuid()).ToArray();
        var updates = await Task.WhenAll(keys.Select((key, index) =>
            SaveCollectionAsync(client, id, key, ValidWrite($"Racing {index}"), initial)));
        Assert.Single(updates, response => response.StatusCode == HttpStatusCode.NoContent);
        Assert.Equal(3, updates.Count(response => response.StatusCode == HttpStatusCode.PreconditionFailed));
        var loser = Array.FindIndex(updates, response => response.StatusCode == HttpStatusCode.PreconditionFailed);
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await SaveCollectionAsync(client, id, keys[loser], ValidWrite($"Racing {loser}"), initial)).StatusCode);
        Assert.Single((await ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
    }
}
