import type { AxisFieldDefinition, AxisFieldIdentifier } from "./activity.ts";

type VerticalCategory =
  | "Time, position and movement"
  | "Cycling, sensors and physiological data"
  | "Running, swimming, e-bike and other sport-specific fields";

const horizontalIds = ["timestamp", "time_from_course", "distance"] as const;

const verticalGroups = [
  {
    category: "Time, position and movement",
    ids: [
      "timestamp", "time128", "position_lat", "position_long", "altitude", "enhanced_altitude",
      "distance", "speed", "enhanced_speed", "speed_1s", "compressed_speed_distance", "grade",
      "vertical_speed", "time_from_course", "cycle_length", "cycle_length16",
    ],
  },
  {
    category: "Cycling, sensors and physiological data",
    ids: [
      "heart_rate", "cadence", "cadence256", "fractional_cadence", "power", "accumulated_power",
      "compressed_accumulated_power", "left_right_balance", "left_torque_effectiveness",
      "right_torque_effectiveness", "left_pedal_smoothness", "right_pedal_smoothness",
      "combined_pedal_smoothness", "left_pco", "right_pco", "left_power_phase",
      "right_power_phase", "left_power_phase_peak", "right_power_phase_peak", "resistance",
      "current_stress",
    ],
  },
  {
    category: "Running, swimming, e-bike and other sport-specific fields",
    ids: [
      "vertical_oscillation", "stance_time", "stance_time_percent", "stance_time_balance",
      "vertical_ratio", "step_length", "stroke_type", "zone", "ball_speed", "battery_soc",
      "motor_power", "ebike_travel_range", "ebike_battery_level", "ebike_assist_level_percent",
      "ebike_assist_mode", "grit", "flow", "absolute_pressure", "depth", "next_stop_depth",
      "next_stop_time", "time_to_surface", "ndl_time", "air_time_remaining", "cns_load",
      "n2_load", "po2", "pressure_sac", "volume_sac", "rmv", "ascent_rate",
    ],
  },
] as const satisfies readonly { readonly category: VerticalCategory; readonly ids: readonly AxisFieldIdentifier[] }[];

const labels: Partial<Record<AxisFieldIdentifier, string>> = {
  timestamp: "Record timestamp (raw)",
  time_from_course: "Elapsed time (derived)",
  position_lat: "Latitude",
  position_long: "Longitude",
  left_right_balance: "Left/right balance",
  left_pco: "Left platform center offset",
  right_pco: "Right platform center offset",
  cns_load: "CNS load",
  n2_load: "N2 load",
  po2: "PO2",
  rmv: "Respiratory minute volume",
  ebike_assist_level_percent: "E-bike assist level",
  ebike_assist_mode: "E-bike assist mode",
};

const units: Partial<Record<AxisFieldIdentifier, string>> = {
  time_from_course: "s",
  time128: "s",
  position_lat: "degrees",
  position_long: "degrees",
  altitude: "m",
  enhanced_altitude: "m",
  distance: "m",
  speed: "m/s",
  enhanced_speed: "m/s",
  speed_1s: "m/s",
  compressed_speed_distance: "m/s, m",
  grade: "%",
  vertical_speed: "m/s",
  cycle_length: "m",
  cycle_length16: "m",
  heart_rate: "bpm",
  cadence: "rpm",
  cadence256: "rpm",
  fractional_cadence: "rpm",
  power: "W",
  accumulated_power: "W",
  compressed_accumulated_power: "W",
  left_right_balance: "%",
  left_torque_effectiveness: "%",
  right_torque_effectiveness: "%",
  left_pedal_smoothness: "%",
  right_pedal_smoothness: "%",
  combined_pedal_smoothness: "%",
  left_pco: "mm",
  right_pco: "mm",
  left_power_phase: "degrees",
  right_power_phase: "degrees",
  left_power_phase_peak: "degrees",
  right_power_phase_peak: "degrees",
  vertical_oscillation: "mm",
  stance_time: "ms",
  stance_time_percent: "%",
  stance_time_balance: "%",
  vertical_ratio: "%",
  step_length: "mm",
  ball_speed: "m/s",
  battery_soc: "%",
  motor_power: "W",
  ebike_travel_range: "km",
  ebike_battery_level: "%",
  ebike_assist_level_percent: "%",
  absolute_pressure: "Pa",
  depth: "m",
  next_stop_depth: "m",
  next_stop_time: "s",
  time_to_surface: "s",
  ndl_time: "s",
  air_time_remaining: "s",
  cns_load: "%",
  n2_load: "%",
  po2: "%",
  pressure_sac: "bar/min",
  volume_sac: "L/min",
  rmv: "L/min",
  ascent_rate: "m/s",
};

const categories = new Set<AxisFieldIdentifier>([
  "stroke_type", "zone", "ebike_assist_mode",
]);
const componentArrays = new Set<AxisFieldIdentifier>([
  "speed_1s", "compressed_speed_distance", "compressed_accumulated_power", "left_right_balance",
  "left_power_phase", "right_power_phase", "left_power_phase_peak", "right_power_phase_peak",
]);

function valueKind(id: AxisFieldIdentifier): AxisFieldDefinition["valueKind"] {
  if (id === "timestamp") return "timestamp";
  if (categories.has(id)) return "category";
  if (componentArrays.has(id)) return "component-array";
  return "number";
}

function labelFor(id: AxisFieldIdentifier): string {
  return labels[id] ?? id.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const HORIZONTAL_AXIS_FIELDS = horizontalIds.map((id) => ({
  id,
  label: labelFor(id),
  ...(units[id] === undefined ? {} : { unit: units[id] }),
  category: "Horizontal",
  valueKind: valueKind(id),
})) satisfies readonly AxisFieldDefinition[];

export const VERTICAL_AXIS_FIELDS = verticalGroups.flatMap(({ category, ids }) =>
  ids.map((id) => ({
    id,
    label: labelFor(id),
    ...(units[id] === undefined ? {} : { unit: units[id] }),
    category,
    valueKind: valueKind(id),
  } satisfies AxisFieldDefinition)),
);

export const EXCLUDED_AXIS_FIELDS = [
  "gps_accuracy", "cycles", "total_cycles", "activity_type", "temperature",
  "core_temperature", "calories", "respiration_rate", "enhanced_respiration_rate",
  "total_hemoglobin_conc", "total_hemoglobin_conc_min", "total_hemoglobin_conc_max",
  "saturated_hemoglobin_percent", "saturated_hemoglobin_percent_min",
  "saturated_hemoglobin_percent_max", "device_index",
] as const;
