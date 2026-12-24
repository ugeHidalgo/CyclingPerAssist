using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CyclingPerformanceAssistant.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace CyclingPerformanceAssistant.Api.Tests;

[Collection(PanelSetupPostgresCollection.Name)]
public sealed class PanelSetupPostgresTests(PanelSetupPostgresFixture postgres)
{
    [Fact]
    public async Task IndependentSavesSurviveRestartAndFailedUpdateRollsBackAtomically()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();
        var first = await PanelSetupApiTests.SaveAndReadAsync(client, firstId, PanelSetupApiTests.ValidWrite("First"));
        var second = await PanelSetupApiTests.SaveAndReadAsync(client, secondId, PanelSetupApiTests.ValidWrite("Second"));
        var revision = first.GetProperty("revision").GetGuid();
        var operation = Guid.NewGuid();
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using (var block = new NpgsqlCommand(
            "ALTER TABLE panel_setups ADD CONSTRAINT reject_phase6_save CHECK (title <> 'Rejected update')", connection))
            await block.ExecuteNonQueryAsync();
        Assert.Equal(HttpStatusCode.ServiceUnavailable,
            (await PanelSetupApiTests.SaveCollectionAsync(client, firstId, operation,
                PanelSetupApiTests.ValidWrite("Rejected update"), revision)).StatusCode);
        Assert.Equal(first.ToString(), (await PanelSetupApiTests.ReadCommittedAsync(client, firstId)).ToString());
        Assert.Equal(second.ToString(), (await PanelSetupApiTests.ReadCommittedAsync(client, secondId)).ToString());
        await using (var unblock = new NpgsqlCommand(
            "ALTER TABLE panel_setups DROP CONSTRAINT reject_phase6_save", connection))
            await unblock.ExecuteNonQueryAsync();
        var updatedRevision = await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, firstId, operation,
                PanelSetupApiTests.ValidWrite("Rejected update"), revision));
        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restarted = restartedHost.CreateClient();
        var restored = await PanelSetupApiTests.ReadCollectionAsync(restarted);
        Assert.True(restored.GetProperty("initialized").GetBoolean());
        var panels = restored.GetProperty("panels").EnumerateArray().ToArray();
        Assert.Equal(2, panels.Length);
        var updated = Assert.Single(panels, panel => panel.GetProperty("id").GetGuid() == firstId);
        Assert.Equal("Rejected update", updated.GetProperty("title").GetString());
        Assert.Equal(updatedRevision, updated.GetProperty("revision").GetGuid());
        Assert.Equal(second.ToString(), Assert.Single(panels,
            panel => panel.GetProperty("id").GetGuid() == secondId).ToString());
    }

    [Fact]
    public async Task DeleteCreatesMinimalTombstoneAndPreventsDelayedMutations()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var saveKey = Guid.NewGuid();
        var body = PanelSetupApiTests.ValidWrite("Private setup title");
        var revision = await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, id, saveKey, body));
        var deleteKey = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.NoContent,
            (await PanelSetupApiTests.DeleteCollectionAsync(client, id, deleteKey, revision)).StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await PanelSetupApiTests.SaveCollectionAsync(client, id, Guid.NewGuid(), body, revision)).StatusCode);
        Assert.Equal(revision, await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, id, saveKey, body)));
        var collection = await PanelSetupApiTests.ReadCollectionAsync(client);
        Assert.True(collection.GetProperty("initialized").GetBoolean());
        Assert.Empty(collection.GetProperty("panels").EnumerateArray());
        await using (var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString))
        using (var restarted = restartedHost.CreateClient())
        {
            var afterRestart = await PanelSetupApiTests.ReadCollectionAsync(restarted);
            Assert.True(afterRestart.GetProperty("initialized").GetBoolean());
            Assert.Empty(afterRestart.GetProperty("panels").EnumerateArray());
            Assert.Equal(HttpStatusCode.NoContent,
                (await PanelSetupApiTests.DeleteCollectionAsync(restarted, id, deleteKey, revision)).StatusCode);
        }
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            "SELECT row_to_json(t)::text FROM panel_tombstones t UNION ALL SELECT row_to_json(r)::text FROM mutation_receipts r", connection);
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            Assert.DoesNotContain("Private setup title", reader.GetString(0));
            Assert.DoesNotContain("authorized-activity.fit", reader.GetString(0));
        }
    }

    [Fact]
    public async Task AbsentDeleteReplayDoesNotDeleteLaterCreatedPanel()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var key = Guid.NewGuid();
        var revision = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await PanelSetupApiTests.DeleteCollectionAsync(client, id, key, revision)).StatusCode);
        await PanelSetupApiTests.ReadRevisionAsync(await PanelSetupApiTests.SaveCollectionAsync(
            client, id, Guid.NewGuid(), PanelSetupApiTests.ValidWrite()));
        Assert.Equal(HttpStatusCode.NotFound, (await PanelSetupApiTests.DeleteCollectionAsync(client, id, key, revision)).StatusCode);
        Assert.Single((await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
    }

    [Fact]
    public async Task RacingDeleteAndUpdateHaveExactlyOneWinner()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var revision = await PanelSetupApiTests.ReadRevisionAsync(await PanelSetupApiTests.SaveCollectionAsync(
            client, id, Guid.NewGuid(), PanelSetupApiTests.ValidWrite()));
        var delete = PanelSetupApiTests.DeleteCollectionAsync(client, id, Guid.NewGuid(), revision);
        var save = PanelSetupApiTests.SaveCollectionAsync(client, id, Guid.NewGuid(),
            PanelSetupApiTests.ValidWrite("Concurrent"), revision);
        var responses = await Task.WhenAll(delete, save);
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.NoContent);
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.PreconditionFailed);
    }

    [Fact]
    public async Task FailedDeleteRollsBackAndCanBeRetried()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var revision = await PanelSetupApiTests.ReadRevisionAsync(await PanelSetupApiTests.SaveCollectionAsync(
            client, id, Guid.NewGuid(), PanelSetupApiTests.ValidWrite()));
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using (var setup = new NpgsqlCommand(
            "ALTER TABLE panel_tombstones ADD CONSTRAINT reject_deletion CHECK (false) NOT VALID", connection))
            await setup.ExecuteNonQueryAsync();
        var key = Guid.NewGuid();
        Assert.Equal(HttpStatusCode.ServiceUnavailable,
            (await PanelSetupApiTests.DeleteCollectionAsync(client, id, key, revision)).StatusCode);
        Assert.Single((await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray());
        await using (var cleanup = new NpgsqlCommand("ALTER TABLE panel_tombstones DROP CONSTRAINT reject_deletion", connection))
            await cleanup.ExecuteNonQueryAsync();
        Assert.Equal(HttpStatusCode.NoContent,
            (await PanelSetupApiTests.DeleteCollectionAsync(client, id, key, revision)).StatusCode);
    }

    private static async Task<string> SetupTableAsync(NpgsqlConnection connection)
    {
        await using var command = new NpgsqlCommand(
            """
            SELECT quote_ident(table_schema) || '.' || quote_ident(table_name)
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'panel_setups' AND column_name = 'owner_id'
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
        Assert.False((await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("initialized").GetBoolean());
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
        var id = Guid.NewGuid();
        var first = await PanelSetupApiTests.SaveAndReadAsync(client, id, PanelSetupApiTests.ValidWrite());
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        var firstRow = await ReadRowAsync(connection, table);
        Assert.Equal(first.GetProperty("id").GetString(), firstRow.GetProperty("id").GetString());
        Assert.Equal("default", firstRow.GetProperty("owner_id").GetString());
        Assert.Equal(PanelSetupApiTests.HandleId, firstRow.GetProperty("source_handle_id").GetString());
        Assert.Equal("authorized-activity.fit", firstRow.GetProperty("source_file_name").GetString());
        Assert.Equal("distance", firstRow.GetProperty("horizontal_data_field").GetString());
        Assert.Equal("enhanced_speed", firstRow.GetProperty("vertical_data_field").GetString());
        var write = PanelSetupApiTests.ValidWrite("Updated in PostgreSQL");
        write["width"] = 720;
        write["source"] = null;
        write["horizontalDataField"] = "timestamp";
        write["verticalDataField"] = "power";
        var updated = await PanelSetupApiTests.SaveAndReadAsync(client, id, write, first.GetProperty("revision").GetGuid());
        var updatedRow = await ReadRowAsync(connection, table);
        Assert.Equal(firstRow.GetProperty("id").GetString(), updatedRow.GetProperty("id").GetString());
        Assert.Equal("Updated in PostgreSQL", updatedRow.GetProperty("title").GetString());
        Assert.Equal(720, updatedRow.GetProperty("width_px").GetInt32());
        Assert.Equal("timestamp", updatedRow.GetProperty("horizontal_data_field").GetString());
        Assert.Equal("power", updatedRow.GetProperty("vertical_data_field").GetString());
        Assert.Equal(JsonValueKind.Null, updatedRow.GetProperty("source_handle_id").ValueKind);
        Assert.Equal(JsonValueKind.Null, updatedRow.GetProperty("source_file_name").ValueKind);
        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restartedClient = restartedHost.CreateClient();
        var restored = await PanelSetupApiTests.ReadCommittedAsync(restartedClient, id);
        Assert.Equal(updated.ToString(), restored.ToString());
        Assert.Equal("timestamp", restored.GetProperty("horizontalDataField").GetString());
        Assert.Equal("power", restored.GetProperty("verticalDataField").GetString());
    }

    [Fact]
    public async Task LegacyNullAxesRemainNullInPostgresAndAcrossRestart()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var write = PanelSetupApiTests.ValidWrite();
        write["horizontalDataField"] = null;
        write["verticalDataField"] = null;
        var id = Guid.NewGuid();
        var saved = await PanelSetupApiTests.SaveAndReadAsync(client, id, write);
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var row = await ReadRowAsync(connection, await SetupTableAsync(connection));
        Assert.Equal(JsonValueKind.Null, row.GetProperty("horizontal_data_field").ValueKind);
        Assert.Equal(JsonValueKind.Null, row.GetProperty("vertical_data_field").ValueKind);
        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restartedClient = restartedHost.CreateClient();
        var restored = await PanelSetupApiTests.ReadCommittedAsync(restartedClient, id);
        Assert.Equal(saved.ToString(), restored.ToString());
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("horizontalDataField").ValueKind);
        Assert.Equal(JsonValueKind.Null, restored.GetProperty("verticalDataField").ValueKind);
    }

    [Fact]
    public async Task FailedDatabaseWritePreservesBothCommittedAxesAndAllowsRetry()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var saved = await PanelSetupApiTests.SaveAndReadAsync(client, id, PanelSetupApiTests.ValidWrite());
        var revision = saved.GetProperty("revision").GetGuid();
        var operation = Guid.NewGuid();
        var update = PanelSetupApiTests.ValidWrite("Retry axes");
        update["horizontalDataField"] = "timestamp";
        update["verticalDataField"] = "power";
        await host.SetDatabaseAvailableAsync(false);
        try
        {
            await PanelSetupApiTests.AssertProblemAsync(
                await PanelSetupApiTests.SaveCollectionAsync(client, id, operation, update, revision), HttpStatusCode.ServiceUnavailable);
        }
        finally
        {
            await host.SetDatabaseAvailableAsync(true);
        }
        var retained = await PanelSetupApiTests.ReadCommittedAsync(client, id);
        Assert.Equal(saved.ToString(), retained.ToString());
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        var row = await ReadRowAsync(connection, table);
        Assert.Equal("distance", row.GetProperty("horizontal_data_field").GetString());
        Assert.Equal("enhanced_speed", row.GetProperty("vertical_data_field").GetString());
        await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, id, operation, update, revision));
        var retried = await PanelSetupApiTests.ReadCommittedAsync(client, id);
        Assert.Equal(saved.GetProperty("id").GetString(), retried.GetProperty("id").GetString());
        row = await ReadRowAsync(connection, table);
        Assert.Equal("timestamp", row.GetProperty("horizontal_data_field").GetString());
        Assert.Equal("power", row.GetProperty("vertical_data_field").GetString());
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
        await PanelSetupApiTests.SaveAndReadAsync(client, Guid.NewGuid(), PanelSetupApiTests.ValidWrite());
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
    public async Task DatabaseAllowsMultipleRowsPerOwnerAndEnforcesPrimaryKey()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        await PanelSetupApiTests.SaveAndReadAsync(client, Guid.NewGuid(), PanelSetupApiTests.ValidWrite());
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        await using var command = new NpgsqlCommand(
            $"INSERT INTO {table} (id, owner_id, revision, title, x_px, y_px, width_px, height_px) VALUES (@id, 'default', @revision, '', 0, 0, 200, 200)",
            connection);
        command.Parameters.AddWithValue("id", Guid.NewGuid());
        command.Parameters.AddWithValue("revision", Guid.NewGuid());
        Assert.Equal(1, await command.ExecuteNonQueryAsync());
        command.CommandText = $"INSERT INTO {table} SELECT * FROM {table}";
        var idError = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, idError.SqlState);
        command.CommandText = $"SELECT conname FROM pg_constraint WHERE contype = 'p' AND conrelid = '{table}'::regclass";
        Assert.Equal(await command.ExecuteScalarAsync(), idError.ConstraintName);
        command.CommandText = $"SELECT count(*) FROM {table}";
        Assert.Equal(2L, await command.ExecuteScalarAsync());
    }

    [Fact]
    public async Task ConcurrentPanelSavesRemainIndependentAndUpdatesWaitForRowLocks()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var horizontalFields = new[] { "timestamp", "distance", "time_from_course" };
        var verticalFields = new[] { "power", "speed", "heart_rate" };
        var writes = Enumerable.Range(0, 6).Select(index =>
        {
            var write = PanelSetupApiTests.ValidWrite($"Concurrent {index}");
            write["horizontalDataField"] = horizontalFields[index % horizontalFields.Length];
            write["verticalDataField"] = verticalFields[index % verticalFields.Length];
            return write;
        }).ToArray();
        var ids = Enumerable.Range(0, writes.Length).Select(_ => Guid.NewGuid()).ToArray();
        var responses = await Task.WhenAll(writes.Select((write, index) =>
            PanelSetupApiTests.SaveCollectionAsync(client, ids[index], Guid.NewGuid(), write)));
        var revisions = await Task.WhenAll(responses.Select(PanelSetupApiTests.ReadRevisionAsync));
        var saves = (await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("panels").EnumerateArray().ToArray();
        Assert.Equal(ids.Length, saves.Length);
        for (var index = 0; index < saves.Length; index++)
        {
            var saved = Assert.Single(saves, panel => panel.GetProperty("id").GetGuid() == ids[index]);
            Assert.Equal(writes[index]["horizontalDataField"]!.GetValue<string>(), saved.GetProperty("horizontalDataField").GetString());
            Assert.Equal(writes[index]["verticalDataField"]!.GetValue<string>(), saved.GetProperty("verticalDataField").GetString());
        }
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var table = await SetupTableAsync(connection);
        await using var transaction = await connection.BeginTransactionAsync();
        await using var lockRow = new NpgsqlCommand($"SELECT id FROM {table} WHERE id = @id FOR UPDATE", connection, transaction);
        lockRow.Parameters.AddWithValue("id", ids[0]);
        await lockRow.ExecuteScalarAsync();
        var lastWrite = PanelSetupApiTests.ValidWrite("Last committed");
        lastWrite["horizontalDataField"] = "timestamp";
        lastWrite["verticalDataField"] = "power";
        var pending = PanelSetupApiTests.SaveCollectionAsync(client, ids[0], Guid.NewGuid(), lastWrite, revisions[0]);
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
        var lastRevision = await PanelSetupApiTests.ReadRevisionAsync(await pending);
        var restored = await PanelSetupApiTests.ReadCommittedAsync(client, ids[0]);
        Assert.Equal("Last committed", restored.GetProperty("title").GetString());
        Assert.Equal("timestamp", restored.GetProperty("horizontalDataField").GetString());
        Assert.Equal("power", restored.GetProperty("verticalDataField").GetString());
        Assert.Equal(lastRevision, restored.GetProperty("revision").GetGuid());
        Assert.Equal(ids.Length, (await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("panels").GetArrayLength());
    }

    [Fact]
    public async Task CollectionMigrationPreservesLegacyMetadataAndAllowsMultiplePanelsForOwner()
    {
        await using var host = await postgres.CreateHostAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(host.ConnectionString).Options;
        await using (var legacy = new AppDbContext(options))
            await legacy.Database.GetService<IMigrator>().MigrateAsync("20261206090900_AddPanelSetupAxisFields");

        var legacyId = Guid.NewGuid();
        await using (var connection = new NpgsqlConnection(host.ConnectionString))
        {
            await connection.OpenAsync();
            await using var seed = new NpgsqlCommand(
                """
                INSERT INTO panel_setups
                  (id, owner_id, title, x_px, y_px, width_px, height_px,
                   horizontal_data_field, vertical_data_field, source_file_name, source_handle_id)
                VALUES (@id, 'default', 'Legacy ride', 12, 24, 640, 320,
                        'distance', 'enhanced_speed', 'authorized-activity.fit', @handle)
                """, connection);
            seed.Parameters.AddWithValue("id", legacyId);
            seed.Parameters.AddWithValue("handle", Guid.Parse(PanelSetupApiTests.HandleId));
            await seed.ExecuteNonQueryAsync();
        }

        using var client = host.CreateClient();
        var collection = await PanelSetupApiTests.ReadCollectionAsync(client);
        Assert.True(collection.GetProperty("initialized").GetBoolean());
        var legacyPanel = Assert.Single(collection.GetProperty("panels").EnumerateArray());
        Assert.Equal(legacyId, legacyPanel.GetProperty("id").GetGuid());
        Assert.NotEqual(Guid.Empty, legacyPanel.GetProperty("revision").GetGuid());
        Assert.Equal("Legacy ride", legacyPanel.GetProperty("title").GetString());
        Assert.Equal(12, legacyPanel.GetProperty("x").GetInt32());
        Assert.Equal(24, legacyPanel.GetProperty("y").GetInt32());
        Assert.Equal(640, legacyPanel.GetProperty("width").GetInt32());
        Assert.Equal(320, legacyPanel.GetProperty("height").GetInt32());
        Assert.Equal("distance", legacyPanel.GetProperty("horizontalDataField").GetString());
        Assert.Equal("enhanced_speed", legacyPanel.GetProperty("verticalDataField").GetString());
        Assert.Equal("authorized-activity.fit", legacyPanel.GetProperty("source").GetProperty("fileName").GetString());
        Assert.Equal(PanelSetupApiTests.HandleId, legacyPanel.GetProperty("source").GetProperty("handleId").GetString());

        await PanelSetupApiTests.ReadRevisionAsync(await PanelSetupApiTests.SaveCollectionAsync(
            client, Guid.NewGuid(), Guid.NewGuid(), PanelSetupApiTests.ValidWrite("Second")));
        Assert.Equal(2, (await PanelSetupApiTests.ReadCollectionAsync(client)).GetProperty("panels").GetArrayLength());
        await using var verify = new NpgsqlConnection(host.ConnectionString);
        await verify.OpenAsync();
        await using var ownerIndex = new NpgsqlCommand(
            """
            SELECT EXISTS (
              SELECT 1 FROM pg_index i
              JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
              WHERE i.indrelid = 'panel_setups'::regclass
                AND a.attname = 'owner_id' AND NOT i.indisunique AND i.indisvalid
            )
            """, verify);
        Assert.Equal(true, await ownerIndex.ExecuteScalarAsync());
    }

    [Fact]
    public async Task EmptyLegacyDatabaseRemainsUninitializedAfterCollectionMigration()
    {
        await using var host = await postgres.CreateHostAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(host.ConnectionString).Options;
        await using (var legacy = new AppDbContext(options))
            await legacy.Database.GetService<IMigrator>().MigrateAsync("20261206090900_AddPanelSetupAxisFields");
        using var client = host.CreateClient();
        var collection = await PanelSetupApiTests.ReadCollectionAsync(client);
        Assert.False(collection.GetProperty("initialized").GetBoolean());
        Assert.Empty(collection.GetProperty("panels").EnumerateArray());
    }

    [Fact]
    public async Task MutationReceiptsSurviveRestartWithoutStoringSetupSnapshots()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var key = Guid.NewGuid();
        var write = PanelSetupApiTests.ValidWrite("Private setup title");
        var revision = await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, id, key, write));

        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        var auxiliaryTables = new List<string>();
        await using (var command = new NpgsqlCommand(
            """
            SELECT quote_ident(table_schema) || '.' || quote_ident(table_name)
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
              AND table_name NOT IN ('panel_setups', '__EFMigrationsHistory')
            """, connection))
        await using (var reader = await command.ExecuteReaderAsync())
            while (await reader.ReadAsync()) auxiliaryTables.Add(reader.GetString(0));
        foreach (var table in auxiliaryTables)
        {
            await using var command = new NpgsqlCommand($"SELECT row_to_json(item)::text FROM {table} AS item", connection);
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                var stored = reader.GetString(0);
                Assert.DoesNotContain("Private setup title", stored, StringComparison.Ordinal);
                Assert.DoesNotContain("authorized-activity.fit", stored, StringComparison.Ordinal);
            }
        }

        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restarted = restartedHost.CreateClient();
        Assert.Equal(revision, await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(restarted, id, key, write)));
        Assert.Single((await PanelSetupApiTests.ReadCollectionAsync(restarted)).GetProperty("panels").EnumerateArray());
    }

    [Fact]
    public async Task StoredTombstoneAndSaveReceiptSurviveRestart()
    {
        await using var host = await postgres.CreateHostAsync();
        using var client = host.CreateClient();
        var id = Guid.NewGuid();
        var saveKey = Guid.NewGuid();
        var write = PanelSetupApiTests.ValidWrite("Private setup title");
        var revision = await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(client, id, saveKey, write));
        await using (var seedConnection = new NpgsqlConnection(host.ConnectionString))
        {
            await seedConnection.OpenAsync();
            await using var transaction = await seedConnection.BeginTransactionAsync();
            await using var delete = new NpgsqlCommand("DELETE FROM panel_setups WHERE id = @id", seedConnection, transaction);
            delete.Parameters.AddWithValue("id", id);
            Assert.Equal(1, await delete.ExecuteNonQueryAsync());
            await using var marker = new NpgsqlCommand(
                "INSERT INTO panel_tombstones (panel_id, owner_id) VALUES (@id, 'default')", seedConnection, transaction);
            marker.Parameters.AddWithValue("id", id);
            await marker.ExecuteNonQueryAsync();
            await transaction.CommitAsync();
        }

        await using var restartedHost = new PanelSetupTestHost(host.ConnectionString,
            new NpgsqlConnectionStringBuilder(host.ConnectionString).Database!, host.ConnectionString);
        using var restarted = restartedHost.CreateClient();
        var collection = await PanelSetupApiTests.ReadCollectionAsync(restarted);
        Assert.True(collection.GetProperty("initialized").GetBoolean());
        Assert.Empty(collection.GetProperty("panels").EnumerateArray());
        Assert.Equal(revision, await PanelSetupApiTests.ReadRevisionAsync(
            await PanelSetupApiTests.SaveCollectionAsync(restarted, id, saveKey, write)));
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await PanelSetupApiTests.SaveCollectionAsync(restarted, id, Guid.NewGuid(), write)).StatusCode);
        Assert.Empty((await PanelSetupApiTests.ReadCollectionAsync(restarted)).GetProperty("panels").EnumerateArray());

        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT quote_ident(table_schema) || '.' || quote_ident(table_name)
            FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
              AND table_name NOT IN ('panel_setups', '__EFMigrationsHistory')
            """, connection);
        var tables = new List<string>();
        await using (var reader = await command.ExecuteReaderAsync())
            while (await reader.ReadAsync()) tables.Add(reader.GetString(0));
        foreach (var table in tables)
        {
            await using var rows = new NpgsqlCommand($"SELECT row_to_json(item)::text FROM {table} AS item", connection);
            await using var reader = await rows.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                var stored = reader.GetString(0);
                Assert.DoesNotContain("Private setup title", stored, StringComparison.Ordinal);
                Assert.DoesNotContain("authorized-activity.fit", stored, StringComparison.Ordinal);
            }
        }

    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task WorkspaceSchemaMigratesLegacyDataAndInitialization(bool hasLegacyRow)
    {
        await using var host = await postgres.CreateHostAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(host.ConnectionString).Options;
        await using var database = new AppDbContext(options);
        var migrator = database.Database.GetService<IMigrator>();
        await migrator.MigrateAsync("20261206090900_AddPanelSetupAxisFields");
        var id = Guid.NewGuid();
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        if (hasLegacyRow)
        {
            await using var seed = new NpgsqlCommand(
                """
                INSERT INTO panel_setups (id, owner_id, title, x_px, y_px, width_px, height_px)
                VALUES (@id, 'default', 'Preserved', 1, 2, 300, 200)
                """, connection);
            seed.Parameters.AddWithValue("id", id);
            await seed.ExecuteNonQueryAsync();
        }
        await migrator.MigrateAsync();
        await using var marker = new NpgsqlCommand("SELECT count(*) FROM workspace_initializations", connection);
        Assert.Equal(hasLegacyRow ? 1L : 0L, await marker.ExecuteScalarAsync());
        await using var rows = new NpgsqlCommand("SELECT id, title, revision FROM panel_setups", connection);
        await using (var reader = await rows.ExecuteReaderAsync())
        {
            Assert.Equal(hasLegacyRow, await reader.ReadAsync());
            if (hasLegacyRow)
            {
                Assert.Equal(id, reader.GetGuid(0));
                Assert.Equal("Preserved", reader.GetString(1));
                Assert.NotEqual(Guid.Empty, reader.GetGuid(2));
                Assert.False(await reader.ReadAsync());
            }
        }
        await using var tables = new NpgsqlCommand(
            "SELECT to_regclass('mutation_receipts') IS NOT NULL AND to_regclass('panel_tombstones') IS NOT NULL",
            connection);
        Assert.Equal(true, await tables.ExecuteScalarAsync());
    }
}
