import FitParser, { type ParsedFit } from "fit-file-parser";
import type {
  ActivityObservation,
  ActivityWarning,
  AxisFieldDefinition,
  FieldValue,
  SelectedActivity,
  SpeedObservation,
} from "../domain/activity.ts";
import { VERTICAL_AXIS_FIELDS } from "../domain/axisFields.ts";
import { ActivityImportError } from "../domain/importError.ts";
import { classifyFileContent } from "./fileContent.ts";

export type DecodedFitActivity = ParsedFit;
type ParsedRecord = NonNullable<
  NonNullable<ParsedFit["messages"]>["record"]
>[number];
type ParsedEvent = NonNullable<ParsedFit["activity"]["events"]>[number];

const TIMER_STOP_TYPES = new Set([
  "stop",
  "stop_all",
  "stop_disable",
  "stop_disable_all",
  "end_depreciated",
  "end_all_depreciated",
]);
const TIMER_START_TYPES = new Set(["start", "begin_depreciated"]);
const MISSING_FIELD: FieldValue = { kind: "missing" };
const POWER_PHASE_FIELDS = new Set([
  "left_power_phase", "right_power_phase", "left_power_phase_peak", "right_power_phase_peak",
]);
const STROKE_TYPES = new Set(["no_event", "other", "serve", "forehand", "backhand", "smash"]);

export class FitActivityDecodeError extends ActivityImportError {
  constructor(cause: unknown) {
    super("corrupt", { cause });
    this.name = "FitActivityDecodeError";
  }
}

function isValidDate(value: Date | undefined): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function isValidSpeed(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function getSpeed(record: ParsedRecord): number | null {
  if (isValidSpeed(record.enhanced_speed)) {
    return record.enhanced_speed;
  }
  if (isValidSpeed(record.speed)) {
    return record.speed;
  }
  return null;
}

function getFieldValue(record: ParsedRecord, field: AxisFieldDefinition): FieldValue {
  const raw: unknown = Reflect.get(record, field.id === "speed_1s" ? "speed1s" : field.id);
  if (field.id === "timestamp") {
    return raw instanceof Date && isValidDate(raw) ? { kind: "timestamp", value: raw } : MISSING_FIELD;
  }
  if (field.id === "left_right_balance") {
    if (typeof raw !== "object" || raw === null) return MISSING_FIELD;
    const value: unknown = Reflect.get(raw, "value");
    const right: unknown = Reflect.get(raw, "right");
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100 ||
        typeof right !== "boolean") return MISSING_FIELD;
    return {
      kind: "component-array",
      components: { [right ? "right_percent" : "left_percent"]: { value, unit: "%" } },
    };
  }
  if (field.id === "speed_1s" && Array.isArray(raw)) {
    const components: Record<string, { value: number; unit: string } | null> = {};
    for (const [index, value] of raw.entries()) {
      components[`sample_${index + 1}`] = typeof value === "number" && Number.isFinite(value)
        ? { value, unit: "m/s" } : null;
    }
    return Object.values(components).some((value) => value !== null)
      ? { kind: "component-array", components } : MISSING_FIELD;
  }
  if (field.id === "compressed_speed_distance" && Array.isArray(raw)) {
    const [low, high] = raw;
    if (Number.isInteger(low) && low >= 0 && low <= 255 &&
        Number.isInteger(high) && high >= 0 && high <= 255) {
      return {
        kind: "component-array",
        components: {
          speed: { value: (low | ((high & 0x0f) << 8)) / 100, unit: "m/s" },
          // Compressed distance needs an accumulator; its low bits alone are not an absolute distance.
          distance: null,
        },
      };
    }
    return MISSING_FIELD;
  }
  if (POWER_PHASE_FIELDS.has(field.id) && Array.isArray(raw)) {
    const components: Record<string, { value: number; unit: string } | null> = {};
    for (const [index, name] of ["start", "end"].entries()) {
      const value: unknown = raw[index];
      components[name] = typeof value === "number" && Number.isFinite(value)
        ? { value, unit: "degrees" } : null;
    }
    return Object.values(components).some((value) => value !== null)
      ? { kind: "component-array", components } : MISSING_FIELD;
  }
  if (field.valueKind === "category") {
    if (field.id === "stroke_type" && typeof raw === "string" && STROKE_TYPES.has(raw)) {
      return { kind: "category", value: raw };
    }
    if (field.id === "zone" && typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < 255) {
      return { kind: "category", value: `Zone ${raw}` };
    }
    return MISSING_FIELD;
  }
  if (field.valueKind !== "number") return MISSING_FIELD;
  return typeof raw === "number" && Number.isFinite(raw)
    ? { kind: "number", value: raw, unit: field.unit ?? "unitless" } : MISSING_FIELD;
}

function mapRecord(record: ParsedRecord, recordIndex: number, startTime: Date): ActivityObservation {
  const timestamp = isValidDate(record.timestamp) ? record.timestamp : undefined;
  const elapsedSeconds = timestamp ? (timestamp.getTime() - startTime.getTime()) / 1000 : undefined;
  const fields: ActivityObservation["fields"] = {};
  for (const field of VERTICAL_AXIS_FIELDS) {
    if (field.id !== "time_from_course") fields[field.id] = getFieldValue(record, field);
  }
  fields.time_from_course = elapsedSeconds === undefined
    ? MISSING_FIELD : { kind: "number", value: elapsedSeconds, unit: "s" };
  const distance = fields.distance;
  return {
    recordIndex,
    ...(timestamp ? {
      timestamp,
      elapsedSeconds,
    } : {}),
    ...(distance?.kind === "number" ? { distance: distance.value } : {}),
    fields,
  };
}

function associatePauses(
  records: ActivityObservation[],
  pauses: SelectedActivity["pauseIntervals"],
): ActivityObservation[] {
  for (const pause of pauses) {
    let previousIndex = -1;
    let previousElapsed = -Infinity;
    for (const [index, record] of records.entries()) {
      if (record.elapsedSeconds !== undefined &&
          record.elapsedSeconds <= pause.startElapsedSeconds &&
          record.elapsedSeconds >= previousElapsed) {
        previousIndex = index;
        previousElapsed = record.elapsedSeconds;
      }
    }
    if (previousIndex >= 0) records[previousIndex] = { ...records[previousIndex], pauseAfterRecord: pause };
  }
  return records;
}

function mapPauseIntervals(
  events: readonly ParsedEvent[],
  startTime: Date,
): SelectedActivity["pauseIntervals"] {
  const timerEvents = events
    .filter(
      (event): event is ParsedEvent & { timestamp: Date } =>
        event.event === "timer" && isValidDate(event.timestamp),
    )
    .sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime());
  const pauses: SelectedActivity["pauseIntervals"][number][] = [];
  let pauseStart: Date | undefined;

  for (const event of timerEvents) {
    if (TIMER_STOP_TYPES.has(String(event.event_type))) {
      pauseStart ??= event.timestamp;
      continue;
    }

    if (
      pauseStart &&
      TIMER_START_TYPES.has(String(event.event_type)) &&
      event.timestamp.getTime() > pauseStart.getTime()
    ) {
      pauses.push({
        startElapsedSeconds: (pauseStart.getTime() - startTime.getTime()) / 1000,
        endElapsedSeconds: (event.timestamp.getTime() - startTime.getTime()) / 1000,
      });
      pauseStart = undefined;
    }
  }

  return pauses;
}

export async function decodeFitActivity(
  data: ArrayBuffer,
): Promise<DecodedFitActivity> {
  try {
    return await new FitParser({
      force: false,
      strict: true,
      mode: "cascade",
      speedUnit: "m/s",
    }).parseAsync(data);
  } catch (cause) {
    throw new FitActivityDecodeError(cause);
  }
}

export async function parseFitActivity(
  fileName: string,
  data: ArrayBuffer,
): Promise<SelectedActivity> {
  const contentKind = classifyFileContent(data);
  if (contentKind === "gpx") {
    throw new ActivityImportError("gpx");
  }
  if (contentKind === "empty") {
    throw new ActivityImportError("empty");
  }
  if (contentKind === "unsupported") {
    throw new ActivityImportError("unsupported");
  }

  const decoded = await decodeFitActivity(data);
  const records = decoded.messages?.record ?? [];
  const firstRecordTimestamp = records.find((record) =>
    isValidDate(record.timestamp),
  )?.timestamp;
  const sessionStartTime = (
    decoded.activity.sessions ??
    decoded.messages?.session ??
    []
  ).find((session) => isValidDate(session.start_time))?.start_time;
  const startTime = sessionStartTime ?? firstRecordTimestamp;

  if (!startTime) {
    throw new ActivityImportError("invalid");
  }

  const warnings: ActivityWarning[] = [];
  let omittedTimestampCount = 0;
  let missingSpeedCount = 0;
  const observations: SpeedObservation[] = [];

  for (const record of records) {
    if (!isValidDate(record.timestamp)) {
      omittedTimestampCount += 1;
      continue;
    }

    const speedMps = getSpeed(record);
    if (speedMps === null) {
      missingSpeedCount += 1;
    }

    observations.push({
      elapsedSeconds: (record.timestamp.getTime() - startTime.getTime()) / 1000,
      speedMps,
    });
  }

  if (omittedTimestampCount > 0) {
    warnings.push({
      type: "omitted-timestamp-less-records",
      count: omittedTimestampCount,
    });
  }
  if (missingSpeedCount > 0) {
    warnings.push({ type: "missing-speed", count: missingSpeedCount });
  }

  const events = decoded.activity.events ?? decoded.messages?.event ?? [];
  const pauseIntervals = mapPauseIntervals(events, startTime);

  return {
    fileName,
    startTime,
    startTimeSource: sessionStartTime
      ? "activity"
      : "first-timestamped-record",
    observations,
    records: associatePauses(records.map((record, index) => mapRecord(record, index, startTime)), pauseIntervals),
    pauseIntervals,
    warnings,
  };
}
