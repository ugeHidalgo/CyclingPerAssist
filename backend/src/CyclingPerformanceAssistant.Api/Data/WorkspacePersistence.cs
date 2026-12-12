namespace CyclingPerformanceAssistant.Api.Data;

public sealed class WorkspaceInitialization
{
    public required string OwnerId { get; set; }
}

public sealed class PanelTombstone
{
    public Guid PanelId { get; set; }
    public required string OwnerId { get; set; }
}

public sealed class MutationReceipt
{
    public Guid OperationId { get; set; }
    public Guid PanelId { get; set; }
    public required string Method { get; set; }
    public required string RequestFingerprint { get; set; }
    public int StatusCode { get; set; }
    public Guid? ResultRevision { get; set; }
}
