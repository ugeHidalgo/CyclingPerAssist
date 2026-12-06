import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AxisFieldDefinition,
  AxisSelection,
  ChartPoint,
  FieldValue,
  SelectedActivity,
} from "../domain/activity.ts";
import { HORIZONTAL_AXIS_FIELDS, VERTICAL_AXIS_FIELDS } from "../domain/axisFields.ts";
import { buildChartPoints } from "../domain/timeline.ts";

interface GenericDataChartProps {
  activity: SelectedActivity;
  selection: AxisSelection;
  points?: readonly ChartPoint[];
}

interface ChartDatum {
  readonly horizontalValue: FieldValue | null;
  readonly verticalValue: FieldValue | null;
  readonly horizontalScalar: number | string | null;
  readonly verticalScalar: number | string | null;
  readonly sourceRecordIndex: number | null;
  readonly gapBefore: boolean;
}

function toChartScalar(value: FieldValue): number | string | null {
  switch (value.kind) {
    case "number":
      return Number.isFinite(value.value) ? value.value : null;
    case "timestamp":
      return Number.isFinite(value.value.getTime()) ? value.value.getTime() : null;
    case "category":
      return value.value.length > 0 ? value.value : null;
    case "component-array":
    case "missing":
      return null;
  }
}

function axisLabel(fieldId: string, fields: readonly AxisFieldDefinition[]) {
  const field = fields.find((candidate) => candidate.id === fieldId);
  return field ? `${field.label}${field.unit ? ` (${field.unit})` : ""}` : fieldId;
}

export function GenericDataChart({ activity, selection, points }: GenericDataChartProps) {
  if (selection.horizontalDataField === null || selection.verticalDataField === null) return null;

  const horizontalField = HORIZONTAL_AXIS_FIELDS.find((field) => field.id === selection.horizontalDataField)
    ?? VERTICAL_AXIS_FIELDS.find((field) => field.id === selection.horizontalDataField);
  const verticalField = VERTICAL_AXIS_FIELDS.find((field) => field.id === selection.verticalDataField)
    ?? HORIZONTAL_AXIS_FIELDS.find((field) => field.id === selection.verticalDataField);
  const horizontalLabel = axisLabel(selection.horizontalDataField, [...HORIZONTAL_AXIS_FIELDS, ...VERTICAL_AXIS_FIELDS]);
  const verticalLabel = axisLabel(selection.verticalDataField, [...VERTICAL_AXIS_FIELDS, ...HORIZONTAL_AXIS_FIELDS]);
  const projected = points ?? buildChartPoints(activity.records ?? [], selection);
  const chartData: ChartDatum[] = [];
  let hasRenderedPoint = false;
  let skippedUnchartablePoint = false;

  for (const point of projected) {
    const horizontalScalar = toChartScalar(point.horizontalValue);
    const verticalScalar = toChartScalar(point.verticalValue);
    if (horizontalScalar === null || verticalScalar === null) {
      skippedUnchartablePoint = true;
      continue;
    }

    if (hasRenderedPoint && (point.gapBefore || skippedUnchartablePoint)) {
      chartData.push({
        horizontalValue: null,
        verticalValue: null,
        horizontalScalar: null,
        verticalScalar: null,
        sourceRecordIndex: null,
        gapBefore: true,
      });
    }
    chartData.push({
      ...point,
      horizontalScalar,
      verticalScalar,
    });
    hasRenderedPoint = true;
    skippedUnchartablePoint = false;
  }

  if (chartData.length === 0) return null;
  const horizontalIsCategory = horizontalField?.valueKind === "category";
  const verticalIsCategory = verticalField?.valueKind === "category";
  const horizontalIsTimestamp = horizontalField?.valueKind === "timestamp";
  const verticalIsTimestamp = verticalField?.valueKind === "timestamp";
  const formatTimestamp = (value: number) => new Date(value).toLocaleString();

  return (
    <figure className="speed-chart" aria-label={`${horizontalLabel} versus ${verticalLabel}: ${activity.fileName}`}>
      <div className="speed-chart__plot">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 16, right: 24, bottom: 32, left: 16 }}
          >
            <CartesianGrid
              stroke="var(--color-border-subtle)"
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="horizontalScalar"
              type={horizontalIsCategory ? "category" : "number"}
              axisLine={{ stroke: "var(--color-border)" }}
              tickLine={{ stroke: "var(--color-border)" }}
              tick={{ fill: "var(--color-text-muted)" }}
              tickFormatter={horizontalIsTimestamp ? formatTimestamp : undefined}
              label={{
                value: horizontalLabel,
                position: "insideBottom",
                offset: -16,
                fill: "var(--color-text)",
              }}
            />
            <YAxis
              dataKey="verticalScalar"
              type={verticalIsCategory ? "category" : "number"}
              axisLine={{ stroke: "var(--color-border)" }}
              tickLine={{ stroke: "var(--color-border)" }}
              tick={{ fill: "var(--color-text-muted)" }}
              tickFormatter={verticalIsTimestamp ? formatTimestamp : undefined}
              label={{
                value: verticalLabel,
                angle: -90,
                position: "insideLeft",
                fill: "var(--color-text)",
              }}
            />
            <Tooltip
              contentStyle={{
                border: "1px solid var(--color-border)",
                color: "var(--color-text)",
                backgroundColor: "var(--color-surface)",
              }}
            />
            <Line
              dataKey="verticalScalar"
              type="linear"
              connectNulls={false}
              dot={chartData.filter((point) => point.sourceRecordIndex !== null).length === 1}
              isAnimationActive={false}
              stroke="var(--color-accent)"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
