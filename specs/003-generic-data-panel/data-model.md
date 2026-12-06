# Data Model

## AxisFieldIdentifier

String identifier selected from one of two fixed inventories.

- Horizontal: `timestamp`, `time_from_course`, `distance`
- Vertical: the exact FR-010 inventory
- Validation: identifiers must belong to the corresponding inventory; excluded identifiers are invalid.
- On either axis, `time_from_course` identifies derived elapsed seconds since the activity
  start, including pauses, rather than the FIT course-relative field of the same name.
  The value is missing when the record timestamp is missing.

## AxisFieldDefinition

- `id`: AxisFieldIdentifier
- `label`: Meaningful display label
- `unit`: Unit or unit category, when defined
- `category`: Vertical subcategory or horizontal category
- `valueKind`: `number`, `timestamp`, `category`, or `component-array`

The lists are fixed and do not inspect source-file contents.

## AxisSelection

- `horizontalDataField: string | null`
- `verticalDataField: string | null`
- Both fields must be non-null to apply a chart.
- Legacy panel setups contain both fields as null.

## FieldValue

Format-independent value union:

- Numeric with explicit unit
- Timestamp with explicit timestamp representation
- Category with documented label or enum symbol
- Component array with documented component names and units

Missing or unavailable values are represented explicitly as missing, never as zero.

## ActivityObservation

- `recordIndex`: Stable source order
- `timestamp`: Optional raw timestamp
- `elapsedSeconds`: Optional seconds from session start, or the first valid record timestamp
  when the session start is unavailable
- `distance`: Optional normalized distance
- `fields`: Map of AxisFieldIdentifier to FieldValue
- `pauseAfterRecord`: Optional pause interval association

## ChartPoint

- `horizontalValue`: FieldValue or missing
- `verticalValue`: FieldValue or missing
- `sourceRecordIndex`: Source identity
- `gapBefore`: Whether a source record or pause gap separates this point from the previous plotted point
- Points are omitted when either selected value is missing.
- Gaps are retained through `gapBefore` without introducing synthetic observations or interpolation.

## PanelSetup

Existing fields:

- `title`
- `xPx`
- `yPx`
- `widthPx`
- `heightPx`
- `source.handleId`
- `source.fileName`

New fields:

- `horizontalDataField: string | null`
- `verticalDataField: string | null`

Dirty state compares all existing fields plus both axis fields.

## AxisWarning

- Identifier of each selected field with no usable data
- Optional source/restoration context
- Warning text is displayed in the existing warning mechanism

## Persistence and Privacy

PostgreSQL stores only the panel setup metadata and axis identifiers. Browser storage retains file handles. Activity observations and absolute file paths are never serialized with setup metadata.
