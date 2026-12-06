export type ActivityStartTimeSource = "activity" | "first-timestamped-record";

export type AxisFieldIdentifier =
  | "timestamp"
  | "time128"
  | "position_lat"
  | "position_long"
  | "altitude"
  | "enhanced_altitude"
  | "distance"
  | "speed"
  | "enhanced_speed"
  | "speed_1s"
  | "compressed_speed_distance"
  | "grade"
  | "vertical_speed"
  | "time_from_course"
  | "cycle_length"
  | "cycle_length16"
  | "heart_rate"
  | "cadence"
  | "cadence256"
  | "fractional_cadence"
  | "power"
  | "accumulated_power"
  | "compressed_accumulated_power"
  | "left_right_balance"
  | "left_torque_effectiveness"
  | "right_torque_effectiveness"
  | "left_pedal_smoothness"
  | "right_pedal_smoothness"
  | "combined_pedal_smoothness"
  | "left_pco"
  | "right_pco"
  | "left_power_phase"
  | "right_power_phase"
  | "left_power_phase_peak"
  | "right_power_phase_peak"
  | "resistance"
  | "current_stress"
  | "vertical_oscillation"
  | "stance_time"
  | "stance_time_percent"
  | "stance_time_balance"
  | "vertical_ratio"
  | "step_length"
  | "stroke_type"
  | "zone"
  | "ball_speed"
  | "battery_soc"
  | "motor_power"
  | "ebike_travel_range"
  | "ebike_battery_level"
  | "ebike_assist_level_percent"
  | "ebike_assist_mode"
  | "grit"
  | "flow"
  | "absolute_pressure"
  | "depth"
  | "next_stop_depth"
  | "next_stop_time"
  | "time_to_surface"
  | "ndl_time"
  | "air_time_remaining"
  | "cns_load"
  | "n2_load"
  | "po2"
  | "pressure_sac"
  | "volume_sac"
  | "rmv"
  | "ascent_rate";

export type FieldValue =
  | { readonly kind: "number"; readonly value: number; readonly unit: string }
  | { readonly kind: "timestamp"; readonly value: Date }
  | { readonly kind: "category"; readonly value: string; readonly unit?: string }
  | {
      readonly kind: "component-array";
      readonly components: Readonly<Record<string, { readonly value: number; readonly unit: string } | null>>;
    }
  | { readonly kind: "missing" };

export interface AxisFieldDefinition {
  readonly id: AxisFieldIdentifier;
  readonly label: string;
  readonly unit?: string;
  readonly category: string;
  readonly valueKind: "number" | "timestamp" | "category" | "component-array";
}

export interface AxisSelection {
  readonly horizontalDataField: string | null;
  readonly verticalDataField: string | null;
}

export interface ActivityObservation {
  readonly recordIndex: number;
  readonly timestamp?: Date;
  readonly elapsedSeconds?: number;
  readonly distance?: number;
  readonly fields: Partial<Record<AxisFieldIdentifier, FieldValue>>;
  readonly pauseAfterRecord?: PauseInterval;
}

export interface ChartPoint {
  readonly horizontalValue: FieldValue;
  readonly verticalValue: FieldValue;
  readonly sourceRecordIndex: number;
  readonly gapBefore: boolean;
}

export interface SelectedActivity {
  readonly fileName: string;
  readonly startTime: Date;
  readonly startTimeSource: ActivityStartTimeSource;
  readonly observations: readonly SpeedObservation[];
  readonly records?: readonly ActivityObservation[];
  readonly pauseIntervals: readonly PauseInterval[];
  readonly warnings: readonly ActivityWarning[];
}

export interface AxisWarning {
  readonly field: string;
  readonly context?: "source" | "restoration";
}

export interface SpeedObservation {
  readonly elapsedSeconds: number;
  /** `null` means speed is missing; `0` is a recorded zero. */
  readonly speedMps: number | null;
}

export interface PauseInterval {
  readonly startElapsedSeconds: number;
  readonly endElapsedSeconds: number;
}

export type ActivityWarning =
  | {
      readonly type: "omitted-timestamp-less-records";
      readonly count: number;
    }
  | {
      readonly type: "missing-speed";
      readonly count: number;
    };
