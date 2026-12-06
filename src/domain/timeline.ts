import type {
  ActivityObservation,
  AxisSelection,
  ChartPoint,
  FieldValue,
  SelectedActivity,
  SpeedObservation,
} from "./activity.ts";

export interface TimelinePoint {
  readonly elapsedMinutes: number;
  readonly speedKmh: number | null;
}

export function buildTimeline(activity: SelectedActivity): TimelinePoint[] {
  const observations: SpeedObservation[] = [...activity.observations];

  for (const pause of activity.pauseIntervals) {
    if (pause.endElapsedSeconds <= pause.startElapsedSeconds) {
      continue;
    }

    const hasRecordedZero = activity.observations.some(
      (observation) =>
        observation.speedMps === 0 &&
        observation.elapsedSeconds >= pause.startElapsedSeconds &&
        observation.elapsedSeconds < pause.endElapsedSeconds,
    );
    if (hasRecordedZero) {
      continue;
    }

    const hasGapAtPauseStart = observations.some(
      (observation) =>
        observation.elapsedSeconds === pause.startElapsedSeconds &&
        observation.speedMps === null,
    );
    if (!hasGapAtPauseStart) {
      observations.push({
        elapsedSeconds: pause.startElapsedSeconds,
        speedMps: null,
      });
    }
  }

  return observations
    .sort((left, right) => left.elapsedSeconds - right.elapsedSeconds)
    .map(({ elapsedSeconds, speedMps }) => ({
      elapsedMinutes: elapsedSeconds / 60,
      speedKmh: speedMps === null ? null : speedMps * 3.6,
    }));
}

function isUsableValue(
  value: FieldValue | undefined,
): value is Exclude<FieldValue, { readonly kind: "missing" }> {
  if (value === undefined || value.kind === "missing") return false;
  if (value.kind === "number") return Number.isFinite(value.value);
  if (value.kind === "timestamp") return Number.isFinite(value.value.getTime());
  if (value.kind === "category") return value.value.length > 0;
  return Object.values(value.components).some((component) =>
    component !== null && Number.isFinite(component.value));
}

function isChartableValue(value: FieldValue | undefined): boolean {
  return isUsableValue(value) && value.kind !== "component-array";
}

function readField(observation: ActivityObservation, field: string): FieldValue | undefined {
  const fieldValue = observation.fields[field as keyof typeof observation.fields];
  if (fieldValue !== undefined) return fieldValue;
  if (field === "timestamp" && observation.timestamp !== undefined) {
    return { kind: "timestamp", value: observation.timestamp };
  }
  if (field === "distance" && observation.distance !== undefined) {
    return { kind: "number", value: observation.distance, unit: "m" };
  }
  return undefined;
}

export function getUnavailableAxisFields(
  observations: readonly ActivityObservation[],
  selection: AxisSelection,
): string[] {
  const selectedFields = [
    selection.horizontalDataField,
    selection.verticalDataField,
  ].filter((field): field is string => field !== null);

  return [...new Set(selectedFields)].filter((field) =>
    !observations.some((observation) => isChartableValue(readField(observation, field))));
}

export function buildChartPoints(
  observations: readonly ActivityObservation[],
  selection: AxisSelection,
): ChartPoint[] {
  if (selection.horizontalDataField === null || selection.verticalDataField === null) return [];

  const points: ChartPoint[] = [];
  let previousObservationIndex = -1;
  for (let index = 0; index < observations.length; index += 1) {
    const observation = observations[index];
    const horizontalValue = readField(observation, selection.horizontalDataField);
    const verticalValue = readField(observation, selection.verticalDataField);
    if (!isUsableValue(horizontalValue) || !isUsableValue(verticalValue)) continue;

    const hasGap = previousObservationIndex >= 0 && (
      observation.recordIndex > observations[previousObservationIndex].recordIndex + 1 ||
      observations.slice(previousObservationIndex, index).some((item) => item.pauseAfterRecord !== undefined)
    );
    points.push({
      horizontalValue,
      verticalValue,
      sourceRecordIndex: observation.recordIndex,
      gapBefore: hasGap,
    });
    previousObservationIndex = index;
  }
  return points;
}
