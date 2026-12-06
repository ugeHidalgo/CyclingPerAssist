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
  });

  it("keeps explicitly excluded fields out of both inventories", () => {
    const offered = new Set<string>([
      ...HORIZONTAL_AXIS_FIELDS.map(({ id }) => id),
      ...VERTICAL_AXIS_FIELDS.map(({ id }) => id),
    ]);
    expect([...EXCLUDED_AXIS_FIELDS].some((field) => offered.has(field))).toBe(false);
  });
});
