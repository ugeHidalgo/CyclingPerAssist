import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FitBaseType, FitEncoder, type FitEncoderField } from "fit-file-parser/encoder";
import { parseFitActivity } from "../../src/adapters/fitActivity.ts";
import { buildChartPoints, getUnavailableAxisFields } from "../../src/domain/timeline.ts";

async function loadFixture(name: string): Promise<ArrayBuffer> {
  const file = await readFile(resolve(process.cwd(), "tests/fixtures", name));
  const buffer = new ArrayBuffer(file.byteLength);
  new Uint8Array(buffer).set(file);
  return buffer;
}

function createGenericRecordFit(sessionStartOffsetSeconds?: number): ArrayBuffer {
  const encoder = new FitEncoder();
  const start = new Date("2024-01-01T00:00:00.000Z");
  const rows: {
    second: number;
    distance: number;
    speed?: number;
    enhancedSpeed?: number;
  }[] = [
    { second: 0, distance: 0, speed: 4_200, enhancedSpeed: 4_900 },
    { second: 1, distance: 1_250 },
    { second: 2, distance: 2_500, speed: 0, enhancedSpeed: 0 },
  ];

  for (const row of rows) {
    const fields: FitEncoderField[] = [
      {
        number: 253,
        size: 4,
        baseType: FitBaseType.Uint32,
        value: FitEncoder.toFitTimestamp(new Date(start.getTime() + row.second * 1000)),
      },
      { number: 3, size: 1, baseType: FitBaseType.Uint8, value: 255 },
      { number: 5, size: 4, baseType: FitBaseType.Uint32, value: row.distance },
    ];
    if (row.speed !== undefined) {
      fields.push(
        { number: 6, size: 2, baseType: FitBaseType.Uint16, value: row.speed },
        { number: 73, size: 4, baseType: FitBaseType.Uint32, value: row.enhancedSpeed ?? row.speed },
      );
    }
    encoder.writeMessage(20, fields);
  }

  if (sessionStartOffsetSeconds !== undefined) {
    encoder.writeMessage(18, [{
      number: 2, size: 4, baseType: FitBaseType.Uint32,
      value: FitEncoder.toFitTimestamp(new Date(start.getTime() + sessionStartOffsetSeconds * 1000)),
    }]);
  }

  const bytes = encoder.close();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function createFieldRepresentationsFit(): ArrayBuffer {
  const encoder = new FitEncoder();
  const start = new Date("2024-01-01T00:00:00.000Z");
  for (const [index, strokeType] of [3, 250, 1, 1].entries()) {
    const fields: FitEncoderField[] = [
      { number: 253, size: 4, baseType: FitBaseType.Uint32,
        value: FitEncoder.toFitTimestamp(new Date(start.getTime() + index * 1000)) },
      { number: 5, size: 4, baseType: FitBaseType.Uint32, value: index * 1000 },
      { number: 6, size: 2, baseType: FitBaseType.Uint16, value: 2500 },
      { number: 0, size: 4, baseType: FitBaseType.Sint32, value: 1073741824 },
      { number: 7, size: 2, baseType: FitBaseType.Uint16, value: 200 },
      { number: 29, size: 4, baseType: FitBaseType.Uint32, value: 1000 },
      { number: 30, size: 1, baseType: FitBaseType.Uint8, value: [178, 0, 110, 255][index] },
      { number: 52, size: 2, baseType: FitBaseType.Uint16, value: 23040 },
      { number: 91, size: 4, baseType: FitBaseType.Uint32, value: 101325 },
      { number: 117, size: 2, baseType: FitBaseType.Uint16, value: 42 },
      { number: 129, size: 1, baseType: FitBaseType.Uint8, value: 21 },
      { number: 11, size: 4, baseType: FitBaseType.Sint32, value: 45000 + index * 1000 },
      { number: 49, size: 1, baseType: FitBaseType.Enum, value: strokeType },
      { number: 50, size: 1, baseType: FitBaseType.Uint8, value: index === 0 ? 2 : 255 },
      { number: 119, size: 1, baseType: FitBaseType.Uint8, value: 3 },
    ];
    if (index === 0) {
      fields.push({
        number: 69, size: 2, baseType: FitBaseType.Uint8,
        value: new Uint8Array([64, 255]),
      }, {
        number: 8, size: 3, baseType: FitBaseType.Byte,
        value: new Uint8Array([255, 255, 255]),
      }, {
        number: 17, size: 3, baseType: FitBaseType.Uint8,
        value: new Uint8Array([16, 255, 0]),
      });
    } else {
      fields.push({
        number: 8, size: 3, baseType: FitBaseType.Byte,
        value: new Uint8Array(index === 1 ? [44, 1, 16] : index === 2 ? [0, 0, 255] : [1, 255, 1]),
      });
    }
    encoder.writeMessage(20, fields);
  }
  const bytes = encoder.close();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

describe("FIT activity adapter", () => {
  it("accepts a valid activity and preserves known elapsed-time and m/s values", async () => {
    const activity = await parseFitActivity(
      "valid-activity.fit",
      await loadFixture("valid-activity.fit"),
    );

    expect(activity.fileName).toBe("valid-activity.fit");
    expect(activity.startTime).toEqual(new Date("2024-01-01T00:00:00.000Z"));
    expect(activity.startTimeSource).toBe("activity");
    expect(activity.observations.slice(0, 5)).toEqual([
      { elapsedSeconds: 0, speedMps: 4.423 },
      { elapsedSeconds: 1, speedMps: 5.244 },
      { elapsedSeconds: 4, speedMps: 5.542 },
      { elapsedSeconds: 11, speedMps: 5.841 },
      { elapsedSeconds: 16, speedMps: 6 },
    ]);
    expect(activity.records?.slice(0, 3).map((record) => record.fields.time_from_course)).toEqual([
      { kind: "number", value: 0, unit: "s" },
      { kind: "number", value: 1, unit: "s" },
      { kind: "number", value: 4, unit: "s" },
    ]);
    expect(activity.warnings).toContainEqual({
      type: "missing-speed",
      count: 48,
    });
  });

  it("rejects a FIT file with a corrupted checksum", async () => {
    const original = await loadFixture("valid-activity.fit");
    const corrupted = original.slice(0);
    const lastByte = corrupted.byteLength - 1;
    const view = new DataView(corrupted);
    view.setUint8(lastByte, view.getUint8(lastByte) ^ 0xff);

    await expect(
      parseFitActivity("corrupt-crc.fit", corrupted),
    ).rejects.toThrow();
  });

  it("rejects malformed structure even when the file CRC is valid", async () => {
    const malformed = await loadFixture("valid-activity.fit");
    const view = new DataView(malformed);
    const headerSize = view.getUint8(0);
    view.setUint8(headerSize + 5, 255);
    const checksum = FitEncoder.calculateCRC(
      new Uint8Array(malformed, 0, malformed.byteLength - 2),
    );
    view.setUint16(malformed.byteLength - 2, checksum, true);

    await expect(
      parseFitActivity("malformed-structure.fit", malformed),
    ).rejects.toThrow();
  });

  it("loads a valid activity with no speed and retains its timestamp fields", async () => {
    const activity = await parseFitActivity("no-speed.fit", await loadFixture("no-speed.fit"));
    expect(activity.records).toHaveLength(2);
    expect(activity.records?.[0].fields.timestamp).toEqual({
      kind: "timestamp", value: new Date("2024-01-01T00:00:00.000Z"),
    });
    expect(getUnavailableAxisFields(activity.records ?? [], {
      horizontalDataField: "timestamp", verticalDataField: "speed",
    })).toEqual(["speed"]);
  });

  it("omits timestamp-less records and preserves timestamped missing speed as a gap", async () => {
    const activity = await parseFitActivity(
      "incomplete-data.fit",
      await loadFixture("incomplete-data.fit"),
    );

    expect(activity.observations).toEqual([
      { elapsedSeconds: 0, speedMps: 1.5 },
      { elapsedSeconds: 1, speedMps: null },
      { elapsedSeconds: 3, speedMps: 0 },
    ]);
    expect(activity.warnings).toEqual(
      expect.arrayContaining([
        { type: "omitted-timestamp-less-records", count: 1 },
        { type: "missing-speed", count: 1 },
      ]),
    );
    expect(activity.records).toHaveLength(4);
    expect(activity.records?.[2]).toMatchObject({
      recordIndex: 2,
      fields: { speed: { kind: "number", value: 2.5, unit: "m/s" } },
    });
    expect(activity.records?.[2].timestamp).toBeUndefined();
    expect(activity.records?.[2].elapsedSeconds).toBeUndefined();
    expect(activity.records?.[2].fields.time_from_course).toEqual({ kind: "missing" });
  });

  it("preserves recorded zero speeds and falls back to the first timestamp", async () => {
    const activity = await parseFitActivity(
      "recorded-zero.fit",
      await loadFixture("recorded-zero.fit"),
    );

    expect(activity.startTime).toEqual(new Date("2024-01-01T00:00:00.000Z"));
    expect(activity.startTimeSource).toBe("first-timestamped-record");
    expect(activity.observations).toEqual([
      { elapsedSeconds: 0, speedMps: 0 },
      { elapsedSeconds: 1, speedMps: 1.5 },
      { elapsedSeconds: 2, speedMps: 0 },
    ]);
  });

  it("represents a timer pause as an interval without inventing a zero speed", async () => {
    const activity = await parseFitActivity(
      "recorded-pause.fit",
      await loadFixture("recorded-pause.fit"),
    );

    expect(activity.observations).toEqual([
      { elapsedSeconds: 0, speedMps: 2 },
      { elapsedSeconds: 13, speedMps: 3 },
    ]);
    expect(activity.pauseIntervals).toEqual([
      { startElapsedSeconds: 10, endElapsedSeconds: 13 },
    ]);
    expect(activity.observations).not.toContainEqual(
      expect.objectContaining({ speedMps: 0 }),
    );
    expect(buildChartPoints(activity.records ?? [], {
      horizontalDataField: "time_from_course", verticalDataField: "speed",
    })).toMatchObject([
      { horizontalValue: { kind: "number", value: 0, unit: "s" }, gapBefore: false },
      { horizontalValue: { kind: "number", value: 13, unit: "s" }, gapBefore: true },
    ]);
  });

  it("derives elapsed seconds from session start when it predates the first record", async () => {
    const activity = await parseFitActivity("session-start.fit", createGenericRecordFit(-5));
    expect(activity.startTimeSource).toBe("activity");
    expect(activity.records?.map((record) => record.fields.time_from_course)).toEqual([
      { kind: "number", value: 5, unit: "s" },
      { kind: "number", value: 6, unit: "s" },
      { kind: "number", value: 7, unit: "s" },
    ]);
  });

  it("extracts generic record values while distinguishing raw timestamps, elapsed time, and missing fields", async () => {
    const activity = await parseFitActivity("generic-records.fit", createGenericRecordFit());
    const records = Reflect.get(activity, "records");

    expect(records).toHaveLength(3);
    expect(records).toMatchObject([
      {
        recordIndex: 0,
        timestamp: new Date("2024-01-01T00:00:00.000Z"),
        elapsedSeconds: 0,
        distance: 0,
        fields: {
          timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:00.000Z") },
          distance: { kind: "number", value: 0, unit: "m" },
          speed: { kind: "number", value: 4.2, unit: "m/s" },
          enhanced_speed: { kind: "number", value: 4.9, unit: "m/s" },
        },
      },
      {
        recordIndex: 1,
        timestamp: new Date("2024-01-01T00:00:01.000Z"),
        elapsedSeconds: 1,
        distance: 12.5,
        fields: {
          speed: { kind: "missing" },
          enhanced_speed: { kind: "missing" },
        },
      },
      {
        recordIndex: 2,
        timestamp: new Date("2024-01-01T00:00:02.000Z"),
        elapsedSeconds: 2,
        distance: 25,
        fields: {
          speed: { kind: "number", value: 0, unit: "m/s" },
          enhanced_speed: { kind: "number", value: 0, unit: "m/s" },
        },
      },
    ]);
  });

  it("associates a timer pause with generic observations without adding a sample", async () => {
    const activity = await parseFitActivity(
      "recorded-pause.fit",
      await loadFixture("recorded-pause.fit"),
    );
    const records = Reflect.get(activity, "records");
    expect(records).toHaveLength(2);
    expect(records).toEqual(expect.arrayContaining([
      expect.objectContaining({
        pauseAfterRecord: {
          startElapsedSeconds: 10,
          endElapsedSeconds: 13,
        },
      }),
    ]));
  });

  it("reports available zero-valued fields and fields with no usable values", async () => {
    const activity = await parseFitActivity("generic-records.fit", createGenericRecordFit());
    expect(activity.records).toBeDefined();
    if (!activity.records) throw new Error("Generic activity records were not produced");

    expect(getUnavailableAxisFields([activity.records[2]], {
      horizontalDataField: "distance", verticalDataField: "enhanced_speed",
    })).toEqual([]);
    expect(getUnavailableAxisFields(activity.records, {
      horizontalDataField: "distance", verticalDataField: "heart_rate",
    })).toEqual(["heart_rate"]);
    expect(activity.records[0].fields.heart_rate).toEqual({ kind: "missing" });
    expect(activity.records[1].fields.enhanced_speed).toEqual({ kind: "missing" });
    expect(activity.records[2].fields.enhanced_speed).toEqual({ kind: "number", value: 0, unit: "m/s" });
  });

  it("uses derived elapsed seconds for either axis instead of the FIT course-relative field", async () => {
    const activity = await parseFitActivity("field-representations.fit", createFieldRepresentationsFit());
    expect(activity.records).toBeDefined();
    expect(activity.records?.[1]).toMatchObject({
      timestamp: new Date("2024-01-01T00:00:01.000Z"),
      elapsedSeconds: 1,
      fields: {
        timestamp: { kind: "timestamp", value: new Date("2024-01-01T00:00:01.000Z") },
        time_from_course: { kind: "number", value: 1, unit: "s" },
        position_lat: { kind: "number", value: 90, unit: "degrees" },
        power: { kind: "number", value: 200, unit: "W" },
        accumulated_power: { kind: "number", value: 1000, unit: "W" },
        cadence256: { kind: "number", value: 90, unit: "rpm" },
        absolute_pressure: { kind: "number", value: 101325, unit: "Pa" },
        ebike_travel_range: { kind: "number", value: 42, unit: "km" },
        po2: { kind: "number", value: 0.21, unit: "%" },
      },
    });
    const records = activity.records ?? [];
    expect(buildChartPoints(records, {
      horizontalDataField: "time_from_course", verticalDataField: "time_from_course",
    }).map(({ horizontalValue, verticalValue }) => [horizontalValue, verticalValue])).toEqual(
      [0, 1, 2, 3].map((value) => [
        { kind: "number", value, unit: "s" },
        { kind: "number", value, unit: "s" },
      ]),
    );
  });

  it("retains documented category labels and missing array components without inventing values", async () => {
    const activity = await parseFitActivity("field-representations.fit", createFieldRepresentationsFit());
    expect(activity.records).toBeDefined();
    if (!activity.records) throw new Error("Generic activity records were not produced");

    expect(activity.records[0].fields.stroke_type).toEqual({ kind: "category", value: "forehand" });
    expect(activity.records[1].fields.stroke_type).toEqual({ kind: "missing" });
    expect(activity.records[0].fields.zone).toEqual({ kind: "category", value: "Zone 2" });
    expect(activity.records[1].fields.zone).toEqual({ kind: "missing" });
    expect(activity.records[0].fields.ebike_assist_mode).toEqual({ kind: "missing" });
    expect(activity.records[0].fields.left_right_balance).toEqual({
      kind: "component-array",
      components: { right_percent: { value: 50, unit: "%" } },
    });
    expect(activity.records[1].fields.left_right_balance).toEqual({
      kind: "component-array",
      components: { left_percent: { value: 0, unit: "%" } },
    });
    expect(activity.records[2].fields.left_right_balance).toEqual({ kind: "missing" });
    const phase = activity.records[0].fields.left_power_phase;
    expect(phase?.kind).toBe("component-array");
    if (phase?.kind !== "component-array") throw new Error("Power phase was not decoded into components");
    const components = Object.values(phase.components).filter((component) => component !== null);
    expect(components).toHaveLength(1);
    expect(components[0]).toMatchObject({ value: expect.any(Number), unit: "degrees" });
    expect(components[0]?.value).toBeCloseTo(90, 2);
    expect(activity.records[1].fields.left_power_phase).toEqual({ kind: "missing" });
    expect(activity.records[0].fields.compressed_speed_distance).toEqual({ kind: "missing" });
    expect(activity.records[0].fields.speed_1s).toEqual({
      kind: "component-array",
      components: {
        sample_1: { value: 1, unit: "m/s" },
        sample_2: null,
        sample_3: { value: 0, unit: "m/s" },
      },
    });
    expect(activity.records[1].fields.compressed_speed_distance).toEqual({
      kind: "component-array",
      components: { speed: { value: 3, unit: "m/s" }, distance: null },
    });
    expect(activity.records[2].fields.compressed_speed_distance).toEqual({
      kind: "component-array",
      components: { speed: { value: 0, unit: "m/s" }, distance: null },
    });
    expect(activity.records[3].fields.compressed_speed_distance).toEqual({ kind: "missing" });
  });
});
