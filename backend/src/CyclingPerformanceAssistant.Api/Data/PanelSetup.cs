namespace CyclingPerformanceAssistant.Api.Data;

public sealed class PanelSetup
{
    public Guid Id { get; set; }
    public required string OwnerId { get; set; }
    public Guid Revision { get; set; }
    public required string Title { get; set; }
    public int XPx { get; set; }
    public int YPx { get; set; }
    public int WidthPx { get; set; }
    public int HeightPx { get; set; }
    public string? HorizontalDataField { get; set; }
    public string? VerticalDataField { get; set; }
    public Guid? SourceHandleId { get; set; }
    public string? SourceFileName { get; set; }
}
