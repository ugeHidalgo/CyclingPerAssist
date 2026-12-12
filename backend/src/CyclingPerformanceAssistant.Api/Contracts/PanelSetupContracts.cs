using System.Text.Json.Serialization;

namespace CyclingPerformanceAssistant.Api.Contracts;

/// <summary>Metadata for creating or replacing the default owner's panel setup.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePanelSetupRequest
{
    private static readonly HashSet<string> HorizontalFields = new(StringComparer.Ordinal)
    {
        "timestamp", "time_from_course", "distance"
    };

    private static readonly HashSet<string> VerticalFields = new(StringComparer.Ordinal)
    {
        "timestamp", "time128", "position_lat", "position_long", "altitude", "enhanced_altitude",
        "distance", "speed", "enhanced_speed", "speed_1s", "compressed_speed_distance", "grade",
        "vertical_speed", "time_from_course", "cycle_length", "cycle_length16",
        "heart_rate", "cadence", "cadence256", "fractional_cadence", "power", "accumulated_power",
        "compressed_accumulated_power", "left_right_balance", "left_torque_effectiveness",
        "right_torque_effectiveness", "left_pedal_smoothness", "right_pedal_smoothness",
        "combined_pedal_smoothness", "left_pco", "right_pco", "left_power_phase", "right_power_phase",
        "left_power_phase_peak", "right_power_phase_peak", "resistance", "current_stress",
        "vertical_oscillation", "stance_time", "stance_time_percent", "stance_time_balance",
        "vertical_ratio", "step_length", "stroke_type", "zone", "ball_speed", "battery_soc",
        "motor_power", "ebike_travel_range", "ebike_battery_level", "ebike_assist_level_percent",
        "ebike_assist_mode", "grit", "flow", "absolute_pressure", "depth", "next_stop_depth",
        "next_stop_time", "time_to_surface", "ndl_time", "air_time_remaining", "cns_load", "n2_load",
        "po2", "pressure_sac", "volume_sac", "rmv", "ascent_rate"
    };

    public required string Title { get; init; }
    public required int X { get; init; }
    public required int Y { get; init; }
    public required int Width { get; init; }
    public required int Height { get; init; }
    public string? HorizontalDataField { get; init; }
    public string? VerticalDataField { get; init; }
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
        if (HorizontalDataField is not null && !HorizontalFields.Contains(HorizontalDataField))
            errors["horizontalDataField"] = ["The horizontal data field is not supported."];
        if (VerticalDataField is not null && !VerticalFields.Contains(VerticalDataField))
            errors["verticalDataField"] = ["The vertical data field is not supported."];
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
    Guid Id, string OwnerId, string Title, int X, int Y, int Width, int Height,
    string? HorizontalDataField, string? VerticalDataField, SourceReference? Source);

public sealed record SavedPanelSetupResponse(
    Guid Id, string OwnerId, Guid Revision, string Title, int X, int Y, int Width, int Height,
    string? HorizontalDataField, string? VerticalDataField, SourceReference? Source);

public sealed record PanelSetupCollectionResponse(bool Initialized, IReadOnlyList<SavedPanelSetupResponse> Panels);
