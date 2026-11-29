using System.Text.Json.Serialization;

namespace CyclingPerformanceAssistant.Api.Contracts;

/// <summary>Metadata for creating or replacing the default owner's panel setup.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePanelSetupRequest
{
    public required string Title { get; init; }
    public required int X { get; init; }
    public required int Y { get; init; }
    public required int Width { get; init; }
    public required int Height { get; init; }
    public required SourceReference? Source { get; init; }

    public Dictionary<string, string[]> Validate()
    {
        var errors = new Dictionary<string, string[]>();
        if (Title is null || Title.Length > 200)
            errors["title"] = ["A title of at most 200 characters is required; it may be empty."];
        if (X < 0) errors["x"] = ["Position must be non-negative."];
        if (Y < 0) errors["y"] = ["Position must be non-negative."];
        if (Width < 200) errors["width"] = ["Width must be at least 200 CSS pixels."];
        if (Height < 200) errors["height"] = ["Height must be at least 200 CSS pixels."];
        if (Source is not null &&
            (string.IsNullOrEmpty(Source.FileName) ||
             Source.FileName.IndexOfAny(['/', '\\']) >= 0 ||
             (Source.FileName.Length >= 2 && char.IsAsciiLetter(Source.FileName[0]) && Source.FileName[1] == ':')))
            errors["source"] = ["A source filename without a filesystem path is required."];
        return errors;
    }
}

/// <summary>Display filename and optional opaque browser-local handle identifier.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SourceReference
{
    public required string FileName { get; init; }
    public required Guid? HandleId { get; init; }
}

/// <summary>The setup metadata returned only after persistence has committed.</summary>
public sealed record PanelSetupResponse(
    Guid Id, string OwnerId, string Title, int X, int Y, int Width, int Height, SourceReference? Source);
