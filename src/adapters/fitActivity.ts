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
  const raw: unknown = Reflect.get(record, field.id);
  if (field.id === "timestamp") {
    return raw instanceof Date && isValidDate(raw) ? { kind: "timestamp", value: raw } : MISSING_FIELD;
  }
  // FIT packs the balance and its side into a bit field, not a scalar measurement.
  if (field.id === "left_right_balance") return MISSING_FIELD;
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
    return typeof raw === "string" && raw.length > 0
      ? { kind: "category", value: raw } : MISSING_FIELD;
  }
  if (field.valueKind !== "number") return MISSING_FIELD;
  return typeof raw === "number" && Number.isFinite(raw)
    ? { kind: "number", value: raw, unit: field.unit ?? "" } : MISSING_FIELD;
}

function mapRecord(record: ParsedRecord, recordIndex: number, startTime: Date): ActivityObservation {
  const fields: ActivityObservation["fields"] = {};
  for (const field of VERTICAL_AXIS_FIELDS) {
    fields[field.id] = getFieldValue(record, field);
  }
  const timestamp = isValidDate(record.timestamp) ? record.timestamp : undefined;
  const distance = fields.distance;
  return {
    recordIndex,
    ...(timestamp ? {
      timestamp,
      elapsedSeconds: (timestamp.getTime() - startTime.getTime()) / 1000,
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
