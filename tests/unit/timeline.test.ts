import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { buildChartPoints, buildTimeline } from "../../src/domain/timeline.ts";

async function loadActivity(name: string) {
  const file = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const data = new ArrayBuffer(file.byteLength);
  new Uint8Array(data).set(file);
  return parseFitActivity(name, data);
}

describe("activity timeline", () => {
  it("uses the first timestamped record as the fallback start and converts units", async () => {
    const activity = await loadActivity("recorded-zero.fit");

    expect(activity.startTimeSource).toBe("first-timestamped-record");
    expect(buildTimeline(activity)).toEqual([
      { elapsedMinutes: 0, speedKmh: 0 },
      { elapsedMinutes: 1 / 60, speedKmh: 5.4 },
      { elapsedMinutes: 2 / 60, speedKmh: 0 },
    ]);
  });

  describe("generic chart projection", () => {
    const observations = [
      {
        recordIndex: 0,
        timestamp: new Date("2024-01-01T00:00:00Z"),
        fields: {
          distance: { kind: "number" as const, value: 0, unit: "m" },
          enhanced_speed: { kind: "number" as const, value: 5, unit: "m/s" },
        },
      },
      {
        recordIndex: 1,
        timestamp: new Date("2024-01-01T00:00:01Z"),
        fields: {
          distance: { kind: "number" as const, value: 10, unit: "m" },
          enhanced_speed: { kind: "missing" as const },
        },
      },
      {
        recordIndex: 2,
        timestamp: new Date("2024-01-01T00:00:02Z"),
        fields: {
          distance: { kind: "number" as const, value: 10, unit: "m" },
          enhanced_speed: { kind: "number" as const, value: 7, unit: "m/s" },
        },
      },
      {
        recordIndex: 3,
        timestamp: new Date("2024-01-01T00:00:03Z"),
        fields: {
          distance: { kind: "number" as const, value: 8, unit: "m" },
          enhanced_speed: { kind: "number" as const, value: 6, unit: "m/s" },
        },
        pauseAfterRecord: { startElapsedSeconds: 2, endElapsedSeconds: 3 },
      },
      {
        recordIndex: 4,
        fields: {
          distance: { kind: "number" as const, value: 9, unit: "m" },
          enhanced_speed: { kind: "number" as const, value: 8, unit: "m/s" },
        },
      },
    ];

    it("omits records missing either axis while preserving source order and visible gaps", () => {
      expect(buildChartPoints(observations, {
        horizontalDataField: "distance",
        verticalDataField: "enhanced_speed",
      })).toEqual([
        {
          horizontalValue: { kind: "number", value: 0, unit: "m" },
          verticalValue: { kind: "number", value: 5, unit: "m/s" },
          sourceRecordIndex: 0,
          gapBefore: false,
        },
        {
          horizontalValue: { kind: "number", value: 10, unit: "m" },
          verticalValue: { kind: "number", value: 7, unit: "m/s" },
          sourceRecordIndex: 2,
          gapBefore: true,
        },
        {
          horizontalValue: { kind: "number", value: 8, unit: "m" },
          verticalValue: { kind: "number", value: 6, unit: "m/s" },
          sourceRecordIndex: 3,
          gapBefore: false,
        },
        {
          horizontalValue: { kind: "number", value: 9, unit: "m" },
          verticalValue: { kind: "number", value: 8, unit: "m/s" },
          sourceRecordIndex: 4,
          gapBefore: true,
        },
      ]);
    });

    it("represents duplicate and non-monotonic values and permits the same field on both axes", () => {
      const sameFieldObservations = observations.slice(0, 4).map((observation, index) =>
        index === 1 ? {
          ...observation,
          fields: {
            ...observation.fields,
            distance: { kind: "number" as const, value: 10, unit: "m" },
          },
        } : observation);
      const points = buildChartPoints(sameFieldObservations, {
        horizontalDataField: "distance",
        verticalDataField: "distance",
      });
      expect(points.map(({ horizontalValue, verticalValue }) => [horizontalValue, verticalValue])).toEqual([
        [{ kind: "number", value: 0, unit: "m" }, { kind: "number", value: 0, unit: "m" }],
        [{ kind: "number", value: 10, unit: "m" }, { kind: "number", value: 10, unit: "m" }],
        [{ kind: "number", value: 10, unit: "m" }, { kind: "number", value: 10, unit: "m" }],
        [{ kind: "number", value: 8, unit: "m" }, { kind: "number", value: 8, unit: "m" }],
      ]);
      expect(points.map(({ sourceRecordIndex }) => sourceRecordIndex)).toEqual([0, 1, 2, 3]);
      expect(points[1].gapBefore).toBe(false);
    });

    it("omits missing horizontal, vertical and both values without inventing pause or boundary points", () => {
      const number = (value: number, unit: string) => ({ kind: "number" as const, value, unit });
      const missing = { kind: "missing" as const };
      const records = [
        { recordIndex: 0, fields: { distance: missing, speed: number(1, "m/s") } },
        { recordIndex: 1, fields: { distance: number(0, "m"), speed: number(0, "m/s") } },
        {
          recordIndex: 2,
          fields: { distance: number(1, "m"), speed: missing },
          pauseAfterRecord: { startElapsedSeconds: 2, endElapsedSeconds: 3 },
        },
        { recordIndex: 3, fields: { distance: missing, speed: missing } },
        { recordIndex: 4, fields: { distance: number(3, "m"), speed: number(4, "m/s") } },
        { recordIndex: 5, fields: { distance: number(3, "m"), speed: number(5, "m/s") } },
        { recordIndex: 6, fields: { distance: number(2, "m"), speed: number(6, "m/s") } },
        { recordIndex: 7, fields: { distance: number(4, "m"), speed: missing } },
      ];

      expect(buildChartPoints(records, {
        horizontalDataField: "distance",
        verticalDataField: "speed",
      })).toEqual([
        { horizontalValue: number(0, "m"), verticalValue: number(0, "m/s"), sourceRecordIndex: 1, gapBefore: false },
        { horizontalValue: number(3, "m"), verticalValue: number(4, "m/s"), sourceRecordIndex: 4, gapBefore: true },
        { horizontalValue: number(3, "m"), verticalValue: number(5, "m/s"), sourceRecordIndex: 5, gapBefore: false },
        { horizontalValue: number(2, "m"), verticalValue: number(6, "m/s"), sourceRecordIndex: 6, gapBefore: false },
      ]);
    });

    it("marks a pause between consecutive records without adding a synthetic observation", () => {
      const records = observations.slice(3, 5);
      expect(buildChartPoints(records, {
        horizontalDataField: "distance",
        verticalDataField: "enhanced_speed",
      })).toEqual([
        {
          horizontalValue: { kind: "number", value: 8, unit: "m" },
          verticalValue: { kind: "number", value: 6, unit: "m/s" },
          sourceRecordIndex: 3,
          gapBefore: false,
        },
        {
          horizontalValue: { kind: "number", value: 9, unit: "m" },
          verticalValue: { kind: "number", value: 8, unit: "m/s" },
          sourceRecordIndex: 4,
          gapBefore: true,
        },
      ]);
    });

    it("projects raw timestamps rather than substituting derived elapsed time", () => {
      const point = buildChartPoints([{
        recordIndex: 0,
        timestamp: new Date("2024-01-01T00:00:00Z"),
        elapsedSeconds: 12,
        fields: { enhanced_speed: { kind: "number", value: 5, unit: "m/s" } },
      }], {
        horizontalDataField: "timestamp",
        verticalDataField: "enhanced_speed",
      })[0];
      expect(point.horizontalValue).toEqual({ kind: "timestamp", value: new Date("2024-01-01T00:00:00Z") });
    });
  });

  it("omits timestamp-less records and keeps timestamped missing speeds as gaps", async () => {
    const activity = await loadActivity("incomplete-data.fit");

    expect(activity.warnings).toContainEqual({
      type: "omitted-timestamp-less-records",
      count: 1,
    });
    expect(buildTimeline(activity)).toEqual([
      { elapsedMinutes: 0, speedKmh: 5.4 },
      { elapsedMinutes: 1 / 60, speedKmh: null },
      { elapsedMinutes: 3 / 60, speedKmh: 0 },
    ]);
  });

  it("inserts a gap across a recorded pause without inventing a zero speed", async () => {
    const activity = await loadActivity("recorded-pause.fit");

    expect(buildTimeline(activity)).toEqual([
      { elapsedMinutes: 0, speedKmh: 7.2 },
      { elapsedMinutes: 10 / 60, speedKmh: null },
      { elapsedMinutes: 13 / 60, speedKmh: 10.8 },
    ]);
  });

  it("does not treat a zero recorded at the resume time as a pause sample", async () => {
    const activity = await loadActivity("recorded-pause.fit");
    const activityWithZeroAtResume = {
      ...activity,
      observations: [
        ...activity.observations.slice(0, 1),
        { elapsedSeconds: 13, speedMps: 0 },
      ],
    };

    expect(buildTimeline(activityWithZeroAtResume)).toEqual([
      { elapsedMinutes: 0, speedKmh: 7.2 },
      { elapsedMinutes: 10 / 60, speedKmh: null },
      { elapsedMinutes: 13 / 60, speedKmh: 0 },
    ]);
  });
});
