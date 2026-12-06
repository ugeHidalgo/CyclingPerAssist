import { describe, expect, it } from "vitest";
import {
  EXCLUDED_AXIS_FIELDS,
  HORIZONTAL_AXIS_FIELDS,
  VERTICAL_AXIS_FIELDS,
} from "../../src/domain/axisFields.ts";

describe("fixed axis field inventories", () => {
  it("offers exactly the three horizontal fields", () => {
    expect(HORIZONTAL_AXIS_FIELDS.map(({ id }) => id)).toEqual([
      "timestamp", "time_from_course", "distance",
    ]);
  });

  it("offers the exact grouped vertical inventory and meaningful labels", () => {
    expect(VERTICAL_AXIS_FIELDS.map(({ id }) => id)).toEqual([
      "timestamp", "time128", "position_lat", "position_long", "altitude", "enhanced_altitude",
      "distance", "speed", "enhanced_speed", "speed_1s", "compressed_speed_distance", "grade",
      "vertical_speed", "time_from_course", "cycle_length", "cycle_length16",
      "heart_rate", "cadence", "cadence256", "fractional_cadence", "power", "accumulated_power",
      "compressed_accumulated_power", "left_right_balance", "left_torque_effectiveness",
      "right_torque_effectiveness", "left_pedal_smoothness", "right_pedal_smoothness",
      "combined_pedal_smoothness", "left_pco", "right_pco", "left_power_phase",
      "right_power_phase", "left_power_phase_peak", "right_power_phase_peak", "resistance",
      "current_stress", "vertical_oscillation", "stance_time", "stance_time_percent",
      "stance_time_balance", "vertical_ratio", "step_length", "stroke_type", "zone", "ball_speed",
      "battery_soc", "motor_power", "ebike_travel_range", "ebike_battery_level",
      "ebike_assist_level_percent", "ebike_assist_mode", "grit", "flow", "absolute_pressure",
      "depth", "next_stop_depth", "next_stop_time", "time_to_surface", "ndl_time", "air_time_remaining",
      "cns_load", "n2_load", "po2", "pressure_sac", "volume_sac", "rmv", "ascent_rate",
    ]);
    expect(VERTICAL_AXIS_FIELDS.every(({ label }) => label.length > 0)).toBe(true);
    expect(new Set(VERTICAL_AXIS_FIELDS.map(({ category }) => category))).toEqual(new Set([
      "Time, position and movement",
      "Cycling, sensors and physiological data",
      "Running, swimming, e-bike and other sport-specific fields",
    ]));
    expect(VERTICAL_AXIS_FIELDS.map(({ category }) => category)).toEqual([
      ...Array(16).fill("Time, position and movement"),
      ...Array(21).fill("Cycling, sensors and physiological data"),
      ...Array(31).fill("Running, swimming, e-bike and other sport-specific fields"),
    ]);
  });

  it("provides meaningful labels and units for the field definitions", () => {
    expect(HORIZONTAL_AXIS_FIELDS).toEqual([
      { id: "timestamp", label: "Record timestamp (raw)", category: "Horizontal", valueKind: "timestamp" },
      { id: "time_from_course", label: "Elapsed time (derived)", unit: "s", category: "Horizontal", valueKind: "number" },
      { id: "distance", label: "Distance", unit: "m", category: "Horizontal", valueKind: "number" },
    ]);

    const definitions = new Map(VERTICAL_AXIS_FIELDS.map((field) => [field.id, field]));
    for (const [id, label, unit, valueKind] of [
      ["timestamp", "Record timestamp (raw)", undefined, "timestamp"],
      ["time_from_course", "Elapsed time (derived)", "s", "number"],
      ["position_lat", "Latitude", "degrees", "number"],
      ["position_long", "Longitude", "degrees", "number"],
      ["speed", "Speed", "m/s", "number"],
      ["speed_1s", "Speed 1s", "m/s", "component-array"],
      ["heart_rate", "Heart Rate", "bpm", "number"],
      ["power", "Power", "W", "number"],
      ["left_right_balance", "Left/right balance", "%", "component-array"],
      ["left_pco", "Left platform center offset", "mm", "number"],
      ["compressed_speed_distance", "Compressed Speed Distance", "m/s, m", "component-array"],
      ["left_power_phase", "Left Power Phase", "degrees", "component-array"],
      ["stroke_type", "Stroke Type", undefined, "category"],
      ["ebike_assist_mode", "E-bike assist mode", undefined, "category"],
      ["ebike_assist_level_percent", "E-bike assist level", "%", "number"],
      ["absolute_pressure", "Absolute Pressure", "Pa", "number"],
      ["pressure_sac", "Pressure Sac", "bar/min", "number"],
      ["volume_sac", "Volume Sac", "L/min", "number"],
      ["rmv", "Respiratory minute volume", "L/min", "number"],
    ] as const) {
      expect(definitions.get(id)).toMatchObject({ label, valueKind });
      expect(definitions.get(id)?.unit).toBe(unit);
    }

    const fieldsByUnit: Record<string, readonly string[]> = {
      s: ["time128", "time_from_course", "next_stop_time", "time_to_surface", "ndl_time", "air_time_remaining"],
      degrees: ["position_lat", "position_long", "left_power_phase", "right_power_phase", "left_power_phase_peak", "right_power_phase_peak"],
      m: ["altitude", "enhanced_altitude", "distance", "cycle_length", "cycle_length16", "depth", "next_stop_depth"],
      "m/s": ["speed", "enhanced_speed", "speed_1s", "vertical_speed", "ball_speed", "ascent_rate"],
      "m/s, m": ["compressed_speed_distance"],
      "%": [
        "grade", "left_right_balance", "left_torque_effectiveness", "right_torque_effectiveness",
        "left_pedal_smoothness", "right_pedal_smoothness", "combined_pedal_smoothness",
        "stance_time_percent", "stance_time_balance", "vertical_ratio", "battery_soc",
        "ebike_battery_level", "ebike_assist_level_percent", "cns_load", "n2_load", "po2",
      ],
      bpm: ["heart_rate"],
      rpm: ["cadence", "cadence256", "fractional_cadence"],
      W: ["power", "accumulated_power", "compressed_accumulated_power", "motor_power"],
      mm: ["left_pco", "right_pco", "vertical_oscillation", "step_length"],
      ms: ["stance_time"],
      km: ["ebike_travel_range"],
      Pa: ["absolute_pressure"],
      "bar/min": ["pressure_sac"],
      "L/min": ["volume_sac", "rmv"],
    };
    for (const [unit, ids] of Object.entries(fieldsByUnit)) {
      for (const id of ids) {
        expect(VERTICAL_AXIS_FIELDS.find((field) => field.id === id)?.unit, id).toBe(unit);
      }
    }
  });

  it("keeps explicitly excluded fields out of both inventories", () => {
    const excluded = [
      "gps_accuracy", "cycles", "total_cycles", "activity_type", "temperature",
      "core_temperature", "calories", "respiration_rate", "enhanced_respiration_rate",
      "total_hemoglobin_conc", "total_hemoglobin_conc_min", "total_hemoglobin_conc_max",
      "saturated_hemoglobin_percent", "saturated_hemoglobin_percent_min",
      "saturated_hemoglobin_percent_max", "device_index",
    ];
    expect([...EXCLUDED_AXIS_FIELDS]).toEqual(excluded);
    const offered = new Set<string>([
      ...HORIZONTAL_AXIS_FIELDS.map(({ id }) => id),
      ...VERTICAL_AXIS_FIELDS.map(({ id }) => id),
    ]);
    for (const field of excluded) expect(offered.has(field)).toBe(false);
  });
});
