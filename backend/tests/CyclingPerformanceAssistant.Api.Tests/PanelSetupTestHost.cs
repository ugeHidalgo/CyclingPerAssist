using System.Diagnostics;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Npgsql;

namespace CyclingPerformanceAssistant.Api.Tests;

[CollectionDefinition(Name)]
public sealed class PanelSetupPostgresCollection : ICollectionFixture<PanelSetupPostgresFixture>
{
    public const string Name = "Panel setup PostgreSQL 16";
}

public sealed class PanelSetupPostgresFixture : IAsyncLifetime
{
    private readonly string containerName = $"cycling-panel-tests-{Guid.NewGuid():N}";
    private string connectionString = "";
    private bool started;

    public async Task InitializeAsync()
    {
        await DockerAsync("run", "--detach", "--name", containerName,
            "--publish", "127.0.0.1::5432", "--env", "POSTGRES_HOST_AUTH_METHOD=trust",
            "postgres:16-bookworm");
        started = true;
        try
        {
            var ready = false;
            for (var attempt = 0; attempt < 30; attempt++)
            {
                var result = await DockerAsync(false, "exec", containerName, "pg_isready", "-h", "127.0.0.1", "-U", "postgres");
                if (result.ExitCode == 0)
                {
                    ready = true;
                    break;
                }
                await Task.Delay(1000);
            }
            if (!ready)
                throw new InvalidOperationException("The isolated PostgreSQL 16 container did not become ready.");

            var port = (await DockerAsync("port", containerName, "5432/tcp")).Trim().Split(':').Last();
            connectionString = $"Host=127.0.0.1;Port={port};Username=postgres;Database=postgres;Pooling=false;Timeout=2;Command Timeout=5";
        }
        catch
        {
            await DisposeAsync();
            throw;
        }
    }

    public async Task<PanelSetupTestHost> CreateHostAsync()
    {
        var database = $"panel_tests_{Guid.NewGuid():N}";
        await ExecuteAdminAsync($"CREATE DATABASE \"{database}\"");
        var builder = new NpgsqlConnectionStringBuilder(connectionString) { Database = database };
        return new PanelSetupTestHost(builder.ConnectionString, database, connectionString);
    }

    private async Task ExecuteAdminAsync(string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    public async Task DisposeAsync()
    {
        if (started)
        {
            await DockerAsync("rm", "--force", containerName);
            started = false;
        }
    }

    private static async Task<string> DockerAsync(params string[] arguments)
    {
        return (await DockerAsync(true, arguments)).Output;
    }

    private static async Task<(int ExitCode, string Output)> DockerAsync(bool requireSuccess, params string[] arguments)
    {
        var info = new ProcessStartInfo("docker")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false
        };
        foreach (var argument in arguments)
            info.ArgumentList.Add(argument);
        using var process = Process.Start(info)
            ?? throw new InvalidOperationException("Docker could not be started.");
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        try
        {
            await process.WaitForExitAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            throw;
        }
        var text = await output + await error;
        if (requireSuccess && process.ExitCode != 0)
            throw new InvalidOperationException($"Docker {arguments[0]} failed: {text}");
        return (process.ExitCode, text);
    }
}

public sealed class PanelSetupTestHost : WebApplicationFactory<Program>
{
    private readonly string database;
    private readonly string adminConnectionString;
    public string ConnectionString { get; }

    public PanelSetupTestHost(string connectionString, string database, string adminConnectionString)
    {
        ConnectionString = connectionString;
        this.database = database;
        this.adminConnectionString = adminConnectionString;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = ConnectionString
            }));
    }

    public async Task SetDatabaseAvailableAsync(bool available)
    {
        await using var connection = new NpgsqlConnection(adminConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            $"ALTER DATABASE \"{database}\" ALLOW_CONNECTIONS {(available ? "true" : "false")}", connection);
        await command.ExecuteNonQueryAsync();
        if (!available)
        {
            command.CommandText = "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = @database";
            command.Parameters.AddWithValue("database", database);
            await command.ExecuteNonQueryAsync();
        }
    }
}
