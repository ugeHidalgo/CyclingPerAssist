using CyclingPerformanceAssistant.Api.Contracts;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;

namespace CyclingPerformanceAssistant.Api.Data;

public interface IPanelSetupStore
{
    Task<PanelSetupResponse?> GetAsync(CancellationToken cancellationToken);
    Task<PanelSetupResponse> SaveAsync(UpdatePanelSetupRequest request, CancellationToken cancellationToken);
}

public sealed class PanelSetupStore(AppDbContext database) : IPanelSetupStore
{
    public async Task<PanelSetupResponse?> GetAsync(CancellationToken cancellationToken)
    {
        var setup = await database.PanelSetups.AsNoTracking()
            .SingleOrDefaultAsync(panel => panel.OwnerId == "default", cancellationToken);
        return setup is null ? null : new PanelSetupResponse(
            setup.Id, setup.OwnerId, setup.Title, setup.XPx, setup.YPx, setup.WidthPx, setup.HeightPx,
            setup.HorizontalDataField, setup.VerticalDataField,
            setup.SourceFileName is null ? null : new SourceReference
            {
                FileName = setup.SourceFileName, HandleId = setup.SourceHandleId
            });
    }

    public async Task<PanelSetupResponse> SaveAsync(UpdatePanelSetupRequest request, CancellationToken cancellationToken)
    {
        await database.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            var connection = (NpgsqlConnection)database.Database.GetDbConnection();
            await using var command = new NpgsqlCommand(
                """
                INSERT INTO panel_setups
                    (id, owner_id, title, x_px, y_px, width_px, height_px,
                     horizontal_data_field, vertical_data_field, source_handle_id, source_file_name)
                VALUES (@id, 'default', @title, @x, @y, @width, @height,
                        @horizontal, @vertical, @handle, @filename)
                ON CONFLICT (owner_id) DO UPDATE SET
                    title = EXCLUDED.title, x_px = EXCLUDED.x_px, y_px = EXCLUDED.y_px,
                    width_px = EXCLUDED.width_px, height_px = EXCLUDED.height_px,
                    horizontal_data_field = EXCLUDED.horizontal_data_field,
                    vertical_data_field = EXCLUDED.vertical_data_field,
                    source_handle_id = EXCLUDED.source_handle_id, source_file_name = EXCLUDED.source_file_name
                RETURNING id, owner_id, title, x_px, y_px, width_px, height_px,
                          horizontal_data_field, vertical_data_field;
                """, connection);
            command.Parameters.AddWithValue("id", Guid.NewGuid());
            command.Parameters.AddWithValue("title", request.Title);
            command.Parameters.AddWithValue("x", request.X);
            command.Parameters.AddWithValue("y", request.Y);
            command.Parameters.AddWithValue("width", request.Width);
            command.Parameters.AddWithValue("height", request.Height);
            command.Parameters.Add(new NpgsqlParameter("horizontal", NpgsqlDbType.Text)
            {
                Value = (object?)request.HorizontalDataField ?? DBNull.Value
            });
            command.Parameters.Add(new NpgsqlParameter("vertical", NpgsqlDbType.Text)
            {
                Value = (object?)request.VerticalDataField ?? DBNull.Value
            });
            command.Parameters.Add(new NpgsqlParameter("handle", NpgsqlDbType.Uuid)
            {
                Value = (object?)request.Source?.HandleId ?? DBNull.Value
            });
            command.Parameters.Add(new NpgsqlParameter("filename", NpgsqlDbType.Text)
            {
                Value = (object?)request.Source?.FileName ?? DBNull.Value
            });
            PanelSetupResponse committed;
            await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
            {
                if (!await reader.ReadAsync(cancellationToken))
                    throw new InvalidOperationException("The setup upsert returned no committed row.");
                committed = new PanelSetupResponse(reader.GetGuid(0), reader.GetString(1), reader.GetString(2),
                    reader.GetInt32(3), reader.GetInt32(4), reader.GetInt32(5), reader.GetInt32(6),
                    reader.IsDBNull(7) ? null : reader.GetString(7),
                    reader.IsDBNull(8) ? null : reader.GetString(8),
                    request.Source);
            }
            return committed;
        }
        finally
        {
            await database.Database.CloseConnectionAsync();
        }
    }
}
