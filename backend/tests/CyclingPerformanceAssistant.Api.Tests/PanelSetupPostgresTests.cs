using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Npgsql;

namespace CyclingPerformanceAssistant.Api.Tests;

[Collection(PanelSetupPostgresCollection.Name)]
public sealed class PanelSetupPostgresTests(PanelSetupPostgresFixture postgres)
{
    private static async Task<string> SetupTableAsync(NpgsqlConnection connection)
    {
        await using var command = new NpgsqlCommand(
            """
            SELECT quote_ident(table_schema) || '.' || quote_ident(table_name)
            FROM information_schema.columns
            WHERE table_schema = 'public' AND column_name = 'owner_id'
            """, connection);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync(), "The migration must create the panel setup table.");
        var table = reader.GetString(0);
        Assert.False(await reader.ReadAsync(), "Only one panel setup table is expected.");
        return table;
    }

    private static async Task<JsonElement> ReadRowAsync(NpgsqlConnection connection, string table)
    {
        await using var command = new NpgsqlCommand($"SELECT row_to_json(panel) FROM {table} AS panel", connection);
        await using var reader = await command.ExecuteReaderAsync();
        Assert.True(await reader.ReadAsync());
        using var document = JsonDocument.Parse(reader.GetString(0));
        var row = document.RootElement.Clone();
        Assert.False(await reader.ReadAsync(), "Concurrent saves must not create duplicate owner rows.");
        return row;
    }

    [Fact]
    public async Task StartupAppliesMigrationsToAnEmptyPostgres16DatabaseWithoutCreatingASetup()
    {
        await using var host = await postgres.CreateHostAsync();
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var tables = new NpgsqlCommand(
            "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'", connection);
        Assert.Equal(0L, await tables.ExecuteScalarAsync());
        using var client = host.CreateClient();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(PanelSetupApiTests.Endpoint)).StatusCode);
        await using var version = new NpgsqlCommand("SHOW server_version_num", connection);
        Assert.InRange(int.Parse((string)(await version.ExecuteScalarAsync())!), 160000, 169999);
        await using var history = new NpgsqlCommand("SELECT count(*) FROM \"__EFMigrationsHistory\"", connection);
        Assert.True((long)(await history.ExecuteScalarAsync())! > 0);
        var table = await SetupTableAsync(connection);
        tables.CommandText = $"SELECT count(*) FROM {table}";
        Assert.Equal(0L, await tables.ExecuteScalarAsync());
    }

    [Fact]
    public async Task FirstSaveCreatesOneRowAndUpdatesPreserveItsIdAcrossHosts()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var first = await PanelSetupApiTests.ReadCommittedAsync(
            await client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, PanelSetupApiTests.ValidWrite()));
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        var firstRow = await ReadRowAsync(connection, table);
        Assert.Equal(first.GetProperty("id").GetString(), firstRow.GetProperty("id").GetString());
        Assert.Equal("default", firstRow.GetProperty("owner_id").GetString());
        Assert.Equal(PanelSetupApiTests.HandleId, firstRow.GetProperty("source_handle_id").GetString());
        Assert.Equal("authorized-activity.fit", firstRow.GetProperty("source_file_name").GetString());
        var write = PanelSetupApiTests.ValidWrite("Updated in PostgreSQL");
        write["width"] = 720;
        write["source"] = null;
        var updated = await PanelSetupApiTests.ReadCommittedAsync(
            await client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, write));
        var updatedRow = await ReadRowAsync(connection, table);
        Assert.Equal(firstRow.GetProperty("id").GetString(), updatedRow.GetProperty("id").GetString());
        Assert.Equal("Updated in PostgreSQL", updatedRow.GetProperty("title").GetString());
        Assert.Equal(720, updatedRow.GetProperty("width_px").GetInt32());
        Assert.Equal(JsonValueKind.Null, updatedRow.GetProperty("source_handle_id").ValueKind);
        Assert.Equal(JsonValueKind.Null, updatedRow.GetProperty("source_file_name").ValueKind);
        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restartedClient = restartedHost.CreateClient();
        var restored = await PanelSetupApiTests.ReadCommittedAsync(
            await restartedClient.GetAsync(PanelSetupApiTests.Endpoint));
        Assert.Equal(updated.ToString(), restored.ToString());
    }

    public static IEnumerable<object[]> InvalidStoredFields()
    {
        yield return ["id = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["title = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["title = repeat('a', 201)", PostgresErrorCodes.StringDataRightTruncation];
        yield return ["x_px = -1", PostgresErrorCodes.CheckViolation];
        yield return ["y_px = -1", PostgresErrorCodes.CheckViolation];
        yield return ["width_px = 199", PostgresErrorCodes.CheckViolation];
        yield return ["height_px = 199", PostgresErrorCodes.CheckViolation];
        yield return ["width_px = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["height_px = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["x_px = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["y_px = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["owner_id = NULL", PostgresErrorCodes.NotNullViolation];
        yield return ["source_file_name = NULL", PostgresErrorCodes.CheckViolation];
    }

    [Theory]
    [MemberData(nameof(InvalidStoredFields))]
    public async Task DatabaseConstraintsRejectInvalidFieldsWithoutDependingOnApiValidation(string assignment, string sqlState)
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        await PanelSetupApiTests.ReadCommittedAsync(
            await client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, PanelSetupApiTests.ValidWrite()));
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        var before = await ReadRowAsync(connection, table);
        await using var command = new NpgsqlCommand($"UPDATE {table} SET {assignment}", connection);
        var error = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync());
        Assert.Equal(sqlState, error.SqlState);
        Assert.Equal(before.ToString(), (await ReadRowAsync(connection, table)).ToString());
    }

    [Fact]
    public async Task DatabaseEnforcesUniqueOwnerAndPrimaryKey()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        await PanelSetupApiTests.ReadCommittedAsync(
            await client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, PanelSetupApiTests.ValidWrite()));
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        await using var command = new NpgsqlCommand(
            $"INSERT INTO {table} (id, owner_id, title, x_px, y_px, width_px, height_px) VALUES (@id, 'default', '', 0, 0, 200, 200)",
            connection);
        command.Parameters.AddWithValue("id", Guid.NewGuid());
        var ownerError = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, ownerError.SqlState);
        command.CommandText = $"INSERT INTO {table} SELECT * FROM {table}";
        var idError = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, idError.SqlState);
        command.CommandText = $"SELECT conname FROM pg_constraint WHERE contype = 'p' AND conrelid = '{table}'::regclass";
        Assert.Equal(await command.ExecuteScalarAsync(), idError.ConstraintName);
        await ReadRowAsync(connection, table);
    }

    [Fact]
    public async Task ConcurrentFirstSavesCreateOneIdentityAndTheLastCommittedUpdateWins()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(index =>
            client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, PanelSetupApiTests.ValidWrite($"Concurrent {index}"))));
        var saves = await Task.WhenAll(responses.Select(PanelSetupApiTests.ReadCommittedAsync));
        Assert.Single(saves.Select(save => save.GetProperty("id").GetString()).Distinct());
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        var row = await ReadRowAsync(connection, table);
        Assert.Contains(row.GetProperty("title").GetString(), saves.Select(save => save.GetProperty("title").GetString()));

        await using var transaction = await connection.BeginTransactionAsync();
        await using var lockRow = new NpgsqlCommand($"SELECT id FROM {table} FOR UPDATE", connection, transaction);
        await lockRow.ExecuteScalarAsync();
        var pending = client.PutAsJsonAsync(PanelSetupApiTests.Endpoint, PanelSetupApiTests.ValidWrite("Last committed"));
        try
        {
            await using var observer = new NpgsqlConnection(host.ConnectionString);
            await observer.OpenAsync();
            var waiting = false;
            for (var attempt = 0; attempt < 50; attempt++)
            {
                await using var query = new NpgsqlCommand(
                    "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
                    observer);
                if ((long)(await query.ExecuteScalarAsync())! > 0)
                {
                    waiting = true;
                    break;
                }
                await Task.Delay(50);
            }
            Assert.True(waiting, "The update must wait for the database lock rather than returning a conflict.");
        }
        finally
        {
            await transaction.CommitAsync();
        }
        var last = await PanelSetupApiTests.ReadCommittedAsync(await pending);
        var restored = await PanelSetupApiTests.ReadCommittedAsync(await client.GetAsync(PanelSetupApiTests.Endpoint));
        Assert.Equal("Last committed", restored.GetProperty("title").GetString());
        Assert.Equal(last.ToString(), restored.ToString());
        Assert.Equal(last.GetProperty("id").GetString(), (await ReadRowAsync(connection, table)).GetProperty("id").GetString());
    }
}
