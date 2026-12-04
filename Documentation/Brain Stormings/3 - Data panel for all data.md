# Data Panel for All Data

## Purpose

This document records the initial direction for making the existing Data Panel generic.
It is brainstorming input for a future feature specification, not an implementation plan
or a request to change application code now.

The future SpecKit artifacts for this feature should be created under
`specs/003-generic-data-panel/`. Updating other project documents to reflect the generic
panel is part of the future feature work, not this brainstorming-only step.

## Product Context

The current Data Panel displays speed against elapsed time from a local activity file.
The new feature will allow the user to select a predefined data field for the
horizontal axis and another for the vertical axis, so that the panel can display
different relationships rather than only speed over time.

The existing panel, local file selection, setup persistence, privacy and error-recovery
behavior remain the starting point. See the [current Data Panel specification](../../specs/002-data-panel/spec.md)
and [Data Panel design brainstorming](./2-%20Data%20Panel%20Design.md). Where the earlier
brainstorming differs from the current specification, the current specification reflects
the implemented behavior.

## Available Axis Values

- The selectors use the fixed lists below. Show every listed option even when that field
  is absent from the selected file; do not inspect the file to build or filter the lists.
  The file must still be read to obtain the values needed for the chart.
- The vertical list is based on the fields currently listed in the **Individual records
  (Record)** category of the [FIT format description](../Activity%20files%20definition/fit_format_description_en.md#b-individual-records-record),
  except for the explicitly excluded fields documented below.
  Each identifier is a separate choice, including enhanced, compressed, array-valued and
  categorical fields. Session, lap, event, device and developer fields outside that
  inventory are not added automatically.
- The current activity model is focused on speed and elapsed time. The future feature must
  retain the information necessary to use the selected fields.
- Display meaningful field names and units. Do not silently change original measurements
  or treat missing values as zero. Points missing either selected value are omitted, and
  gaps in the data must remain visible rather than being silently connected.
- Allow a listed field to be selected even if the file has no data for it. If either
  selected field has no usable data, leave the chart blank and show a clear warning.

### Horizontal axis: fixed choices

1. `timestamp`
2. `time_from_course`
3. `distance`

### Vertical axis: fixed choices

Each included field below is a separate option. The **Vert.** dropdown displays them under the
same three subcategory headings used in the FIT format description. Headings are labels,
not selectable values; every field remains selectable regardless of file contents.

**Time, position and movement**

`timestamp`, `time128`, `position_lat`, `position_long`, `altitude`,
`enhanced_altitude`, `distance`, `speed`, `enhanced_speed`, `speed_1s`,
`compressed_speed_distance`, `grade`, `vertical_speed`, `time_from_course`,
`cycle_length`, `cycle_length16`.

**Cycling, sensors and physiological data**

`heart_rate`, `cadence`, `cadence256`, `fractional_cadence`, `power`,
`accumulated_power`, `compressed_accumulated_power`, `left_right_balance`,
`left_torque_effectiveness`, `right_torque_effectiveness`, `left_pedal_smoothness`,
`right_pedal_smoothness`, `combined_pedal_smoothness`, `left_pco`, `right_pco`,
`left_power_phase`, `right_power_phase`, `left_power_phase_peak`,
`right_power_phase_peak`, `resistance`, `current_stress`.

**Running, swimming, e-bike and other sport-specific fields**

`vertical_oscillation`, `stance_time`, `stance_time_percent`, `stance_time_balance`,
`vertical_ratio`, `step_length`, `stroke_type`, `zone`, `ball_speed`, `battery_soc`,
`motor_power`, `ebike_travel_range`, `ebike_battery_level`,
`ebike_assist_level_percent`, `ebike_assist_mode`, `grit`, `flow`, `absolute_pressure`,
`depth`, `next_stop_depth`, `next_stop_time`, `time_to_surface`, `ndl_time`,
`air_time_remaining`, `cns_load`, `n2_load`, `po2`, `pressure_sac`, `volume_sac`, `rmv`,
`ascent_rate`.

The FIT description explains these fields and their units. A future change to that
inventory requires an explicit review of this fixed vertical list.

### Excluded vertical fields for future consideration

The following Individual records fields are excluded from the **Vert.** dropdown for this
feature. They remain documented here and in the FIT format description for possible future
additions; they must not be offered as vertical choices in the initial implementation:

`gps_accuracy`, `cycles`, `total_cycles`, `activity_type`, `temperature`,
`core_temperature`, `calories`, `respiration_rate`, `enhanced_respiration_rate`,
`total_hemoglobin_conc`, `total_hemoglobin_conc_min`, `total_hemoglobin_conc_max`,
`saturated_hemoglobin_percent`, `saturated_hemoglobin_percent_min`,
`saturated_hemoglobin_percent_max`, `device_index`.

## Options Menu and Axis Values Dialog

- Add **Axis Values** immediately after **Open file picker** in the existing Options menu,
  before **Edit title** and **Save**.
- Disable **Axis Values** until a file has been selected. Selecting a file alone does not
  display a new graph until both axes are selected,
  except when the previous pair can be reused for a replacement file as described below.
- Selecting **Axis Values** opens a modal popup titled **Axis Values**. It contains two
  non-editable selection controls, labeled **Horiz.** and **Vert.**, showing their
  respective fixed choices regardless of which fields are present in the selected file.
  The **Vert.** choices are grouped under the three subcategory headings above.
- Place a **Save** button at the bottom, aligned to the left, and an icon-only **X** close
  button in the upper-right corner.
- Both fields must be selected before the dialog's Save can apply the selection. The chart
  must not change while the dialog is open.
- When reopening the dialog, show the currently selected fields. Saving valid selections
  closes the dialog, applies them to the current panel setup and refreshes the chart.
  Closing with **X** discards dialog changes and leaves the previous selection unchanged.
- While applying a changed selection and refreshing the chart, disable the application and
  display a loading indicator. Restore interaction when the operation completes, including
  when it fails; report failures clearly and allow the user to retry.

## File Selection and Restoration

- On the first selection of a file, keep the chart blank until the user has selected and
  saved both axis fields in the dialog.
- When replacing a file, reuse the current axis pair if both fields are available in the
  replacement. Otherwise require a new selection before showing a chart for that file.
- A failed file import must continue to preserve the last successfully loaded chart and
  its source, consistent with the existing panel behavior.
- When a saved setup already contains both axis fields and its source is available, restore
  the graph using that pair. If the file or browser-local permission is unavailable, retain
  the saved setup and follow the existing unavailable-source and recovery behavior.
- Existing saved setups created before this feature have no axis fields. They must require
  selection of both fields before displaying a chart; do not silently assign the former
  elapsed-time/speed defaults.

## Panel Setup and Persistence

- Add the selected fields to the panel setup and its database table under the names
  **HorizontalDataField** and **VerticalDataField**, respectively.
- The dialog's **Save** applies the fields to the current in-memory panel setup. It does
  not itself persist the setup to PostgreSQL.
- Persist the axes with the other setup fields only when the user chooses the existing
  Options menu **Save** and confirms it. Until then, axis changes are unsaved and
  participate in the existing unsaved-changes and close-confirmation behavior.
- Preserve the existing privacy boundary: the activity file is processed locally, and
  only the selected field identifiers and other approved setup metadata are persisted.
  Do not send activity contents, observations, browser handles or absolute paths to the API.

## Future Specification and Validation

The future feature specification should define observable scenarios for first file selection,
dialog save and cancellation, axis changes, replacement files with and without matching
fields, fixed choices independent of file contents, vertical dropdown grouping, selecting a field without data and its
blank-chart warning, existing setup migration, saving and restoring a configured panel, inaccessible
sources, and refresh failures. It should also cover keyboard operation and accessible names
for the dialog, dropdowns, close icon and loading state, and preserve the existing panel
layout and resizing behavior.

Update the relevant documentation during the future feature work so that it describes a
generic configurable Data Panel rather than a speed-only panel.

## Open Questions for Refinement

- How should field identifiers, labels and units be represented consistently across different
  supported source formats and equivalent fields?
- How should the allowed `timestamp` be displayed and distinguished from derived elapsed time?
- How should each listed categorical, compressed or array-valued field be decoded and
  represented on the vertical axis without silently changing its meaning?
- How should chart ordering, duplicate horizontal values, non-monotonic values and choosing
  the same field on both axes be presented?
- How should the warning identify selected fields with no usable data, including after a
  previously saved field becomes unavailable?
- How should pauses and gaps be displayed when the horizontal axis is not elapsed time?

## Next Step

Use this document to create the feature specification and other SpecKit artifacts in
`specs/003-generic-data-panel/`, resolving the remaining questions before implementation.
