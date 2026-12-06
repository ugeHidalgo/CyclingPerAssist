# Phase 0: Research

## Decision: Generic activity observations

**Chosen**: Replace the speed-only chart input with a format-independent activity model containing field identifiers, typed values and unit metadata for every usable record field, while retaining timestamps, elapsed time and pause intervals.

**Rationale**: The chart and UI do not need FIT-specific record names or parser internals. Retaining every selected field through a common domain shape supports horizontal and vertical choices and future adapters.

**Alternatives considered**:
- Keep separate speed and elapsed-time fields: rejected because it cannot support arbitrary axes.
- Store raw parsed FIT records in application state: rejected because it leaks format-specific concerns into the UI.

## Decision: Axis field inventory

**Chosen**: Define immutable lists in domain code for the three horizontal choices and the grouped vertical choices from the specification. Labels and units are metadata beside each identifier.

**Rationale**: The inventory must remain independent of source contents and exclude fields not approved for the initial feature.

**Alternatives considered**:
- Derive dropdown choices from the parsed file: rejected because absent fields must remain selectable.
- Add session/lap/developer fields: rejected because the specification limits choices to approved Individual record fields.

## Decision: FIT extraction

**Chosen**: Read predefined field properties from each parsed record, normalize numeric and categorical values, and preserve missing components. Derive elapsed time from the existing start-time resolution. Keep the record timestamp as a raw timestamp value rather than renaming it elapsed time.

**Rationale**: This uses the existing fit-file-parser integration and retains documented units through explicit field metadata. Pauses remain source-derived intervals.

The `time_from_course` axis identifier represents derived elapsed seconds from the activity
start, including pauses, on both axes. It does not expose the raw FIT field of the same name;
records without valid timestamps have no elapsed value.

**Alternatives considered**:
- Parse FIT binary manually: rejected as a new parser when the project already has a tested FIT adapter.
- Convert every field to a number: rejected because categorical and array/compressed fields require documented representations.

## Decision: Compressed, array and categorical fields

**Chosen**: Represent each field through a domain value union: numeric, string/category, or component array where the FIT profile provides a documented decode. Do not infer a value for missing components and do not use numeric zero as a fallback.

**Rationale**: It preserves meaning and makes omissions explicit. Rendering requires a numeric chart scale only for numeric fields; unsupported categorical representation is displayed as its documented label without inventing measurements.

**Alternatives considered**:
- Generic `number | null` for all fields: rejected because it would silently lose categorical/compressed meaning.
- Generic object serialization of parser output: rejected because parser shapes vary and leak implementation details.

## Decision: Chart projection

**Chosen**: Project selected observations into `{horizontal, vertical}` points. Omit points missing either side, keep null gaps in line data, and sort or order points according to source observation order only enough to avoid implied interpolation. Render labels and units from axis metadata.

**Rationale**: This satisfies missing-value and gap requirements and prevents the chart from suggesting a continuous measurement across omitted records.

**Alternatives considered**:
- Sort all points on the horizontal axis: rejected because non-monotonic and duplicate values may represent valid source observations.
- Connect null values: rejected because `connectNulls=false` is required.

## Decision: Persistence

**Chosen**: Add nullable `HorizontalDataField` and `VerticalDataField` to the setup domain and API contract. Persist them only in confirmed Save operations. Add matching database columns and migration. Legacy rows remain nullable and restore without inferred defaults.

**Rationale**: Null axis values cleanly represent legacy/unconfigured setups and allow migration without silently choosing the former defaults.

**Alternatives considered**:
- Store numeric enumerations: rejected because identifiers are more stable for API validation and source-format-independent interpretation.
- Default legacy rows to elapsed-time/speed: explicitly rejected by the specification.

## Decision: Refresh and dialog state

**Chosen**: Keep a draft pair only in the Axis Values dialog. Apply to panel setup and rebuild chart state only on dialog Save. Reuse the existing application inert/loading pattern while projection or file refresh runs. Preserve the prior chart/source on failure.

**Rationale**: It separates dialog preview state from committed in-memory setup and matches existing save and failure behavior.

**Alternatives considered**:
- Update the chart on every dropdown change: rejected because it would change the chart while the dialog is open.
- Persist axes on dialog Save: rejected because only the panel Save workflow persists setup metadata.
