using System.Data;
using CyclingPerformanceAssistant.Api.Contracts;
using Microsoft.EntityFrameworkCore;

namespace CyclingPerformanceAssistant.Api.Data;

public sealed record MutationResult(int StatusCode, Guid? Revision = null);

public interface IPanelSetupStore
{
    Task<PanelSetupCollectionResponse> GetAsync(CancellationToken cancellationToken);
    Task<MutationResult> SaveAsync(Guid panelId, Guid operationId, Guid? expectedRevision,
        string fingerprint, UpdatePanelSetupRequest request, CancellationToken cancellationToken);
    Task<MutationResult> DeleteAsync(Guid panelId, Guid operationId, Guid expectedRevision,
        string fingerprint, CancellationToken cancellationToken);
}

public sealed class PanelSetupStore(AppDbContext database) : IPanelSetupStore
{
    private const string Owner = "default";

    public async Task<PanelSetupCollectionResponse> GetAsync(CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(
            IsolationLevel.RepeatableRead, cancellationToken);
        var initialized = await database.WorkspaceInitializations.AsNoTracking()
            .AnyAsync(marker => marker.OwnerId == Owner, cancellationToken);
        var panels = await database.PanelSetups.AsNoTracking()
            .Where(panel => panel.OwnerId == Owner)
            .OrderBy(panel => panel.Id)
            .ToListAsync(cancellationToken);
        if (!initialized && panels.Count != 0)
            throw new InvalidOperationException("The workspace has saved panels but no initialization marker.");
        await transaction.CommitAsync(cancellationToken);
        return new PanelSetupCollectionResponse(initialized, panels.Select(panel => new SavedPanelSetupResponse(
            panel.Id, panel.OwnerId, panel.Revision, panel.Title, panel.XPx, panel.YPx, panel.WidthPx,
            panel.HeightPx, panel.HorizontalDataField, panel.VerticalDataField,
            panel.SourceFileName is null ? null : new SourceReference
            {
                FileName = panel.SourceFileName, HandleId = panel.SourceHandleId
            })).ToArray());
    }

    public async Task<MutationResult> SaveAsync(Guid panelId, Guid operationId, Guid? expectedRevision,
        string fingerprint, UpdatePanelSetupRequest request, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({'o' + operationId.ToString()}, 0))", cancellationToken);
        var receipt = await database.MutationReceipts.AsNoTracking()
            .SingleOrDefaultAsync(item => item.OperationId == operationId, cancellationToken);
        if (receipt is not null)
            return receipt.RequestFingerprint == fingerprint
                ? new MutationResult(receipt.StatusCode, receipt.ResultRevision)
                : new MutationResult(StatusCodes.Status409Conflict);

        await database.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({'p' + panelId.ToString()}, 0))", cancellationToken);
        var panel = await database.PanelSetups.SingleOrDefaultAsync(item => item.Id == panelId, cancellationToken);
        var deleted = await database.PanelTombstones.AsNoTracking()
            .AnyAsync(item => item.PanelId == panelId, cancellationToken);
        var valid = expectedRevision is null
            ? panel is null && !deleted
            : panel is not null && panel.OwnerId == Owner && panel.Revision == expectedRevision;
        var result = valid
            ? new MutationResult(StatusCodes.Status204NoContent, Guid.NewGuid())
            : new MutationResult(StatusCodes.Status412PreconditionFailed);
        if (valid)
        {
            if (panel is null)
            {
                panel = new PanelSetup { Id = panelId, OwnerId = Owner, Title = request.Title };
                database.PanelSetups.Add(panel);
            }
            panel.Revision = result.Revision!.Value;
            panel.Title = request.Title;
            panel.XPx = request.X;
            panel.YPx = request.Y;
            panel.WidthPx = request.Width;
            panel.HeightPx = request.Height;
            panel.HorizontalDataField = request.HorizontalDataField;
            panel.VerticalDataField = request.VerticalDataField;
            panel.SourceFileName = request.Source?.FileName;
            panel.SourceHandleId = request.Source?.HandleId;
            await database.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO workspace_initializations (owner_id) VALUES ({Owner}) ON CONFLICT (owner_id) DO NOTHING",
                cancellationToken);
        }
        database.MutationReceipts.Add(new MutationReceipt
        {
            OperationId = operationId, PanelId = panelId, Method = "PUT",
            RequestFingerprint = fingerprint, StatusCode = result.StatusCode, ResultRevision = result.Revision
        });
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return result;
    }

    public async Task<MutationResult> DeleteAsync(Guid panelId, Guid operationId, Guid expectedRevision,
        string fingerprint, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({'o' + operationId.ToString()}, 0))", cancellationToken);
        var receipt = await database.MutationReceipts.AsNoTracking()
            .SingleOrDefaultAsync(item => item.OperationId == operationId, cancellationToken);
        if (receipt is not null)
            return receipt.RequestFingerprint == fingerprint
                ? new MutationResult(receipt.StatusCode, receipt.ResultRevision)
                : new MutationResult(StatusCodes.Status409Conflict);

        await database.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({'p' + panelId.ToString()}, 0))", cancellationToken);
        var panel = await database.PanelSetups.SingleOrDefaultAsync(
            item => item.Id == panelId && item.OwnerId == Owner, cancellationToken);
        var status = panel is null ? StatusCodes.Status404NotFound
            : panel.Revision != expectedRevision ? StatusCodes.Status412PreconditionFailed
            : StatusCodes.Status204NoContent;
        if (status == StatusCodes.Status204NoContent)
        {
            database.PanelSetups.Remove(panel!);
            database.PanelTombstones.Add(new PanelTombstone { PanelId = panelId, OwnerId = Owner });
            await database.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO workspace_initializations (owner_id) VALUES ({Owner}) ON CONFLICT (owner_id) DO NOTHING",
                cancellationToken);
        }
        database.MutationReceipts.Add(new MutationReceipt
        {
            OperationId = operationId, PanelId = panelId, Method = "DELETE",
            RequestFingerprint = fingerprint, StatusCode = status
        });
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new MutationResult(status);
    }
}
