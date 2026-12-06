# Feature Specification: Generic Data Panel

**Feature Branch**: `generic-data-panel`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Use the attached file as the source for the specification"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Choose Horizontal and Vertical Data (Priority: P1)

As a cyclist, I want to select a horizontal field and a vertical field for the chart so that I can view relationships between different activity measurements.

**Why this priority**: Configurable axes are the central capability of this feature and enable every other use of the generic Data Panel.

**Independent Test**: Open a Data Panel with a loaded file, open Axis Values, save a valid pair, and verify that the chart changes to the selected relationship.

**Acceptance Scenarios**:

1. **Given** no axis pair has been selected, **When** the user selects a file, **Then** the chart remains blank until both axis fields have been selected and saved.
2. **Given** both fields are selected, **When** the user opens the Axis Values dialog, **Then** the dialog shows the currently selected fields and fixed available choices.
3. **Given** the dialog is open, **When** the user changes selections but has not saved, **Then** the chart behind the dialog remains unchanged.
4. **Given** only one field is selected, **When** the user views the dialog Save control, **Then** Save is unavailable.
5. **Given** a valid pair is saved, **When** the panel applies it, **Then** the dialog closes and the chart refreshes using the selected fields.
6. **Given** valid selections are open in the dialog, **When** the user chooses X or closes the dialog, **Then** the dialog changes are discarded and the previous pair remains unchanged.

---

### User Story 2 - Replace and Restore Activity Sources (Priority: P1)

As a cyclist, I want replacement files and restored setups to retain compatible axis selections so that I do not need to reconfigure a usable chart unnecessarily.

**Why this priority**: Preserving a compatible pair during file replacement and setup restoration is essential to a reliable local activity workflow.

**Independent Test**: Load a file with the configured pair, replace it with a compatible file, replace it again with an incompatible file, and then restore the panel setup.

**Acceptance Scenarios**:

1. **Given** a file is replaced and the replacement contains usable values for both current fields, **When** import completes, **Then** the replacement chart uses the retained axis pair.
2. **Given** a file is replaced and the replacement lacks usable values for either current field, **When** import completes, **Then** the new source is loaded but no chart is displayed until the user saves a compatible pair.
3. **Given** an import fails, **When** the replacement finishes unsuccessfully, **Then** the last successfully loaded chart and source remain visible and a clear error identifies the failed import.
4. **Given** a saved setup contains both axes and its source is available, **When** the application opens, **Then** the chart restores using that pair.
5. **Given** a saved setup was created before axes were supported, **When** it is restored, **Then** the setup remains usable but neither former speed nor elapsed-time default is assigned and the chart stays blank until both fields are selected.
6. **Given** a saved setup's source is missing or access is unavailable, **When** the setup is restored, **Then** the saved setup and source identity remain retained and the existing unavailable-source recovery behavior is shown.

---

### User Story 3 - Persist Unsaved and Saved Axis Changes (Priority: P1)

As a cyclist, I want axis changes to follow the existing save and unsaved-change workflow so that I only persist choices when I explicitly save the panel.

**Why this priority**: Axis configuration must participate in persistence consistently and must never be saved by opening or changing the dialog alone.

**Independent Test**: Change axes, close the application before Save, confirm Save, and restore the setup.

**Acceptance Scenarios**:

1. **Given** the Axis Values dialog saves a valid pair, **When** no panel Save has been confirmed, **Then** the pair is in memory and marked unsaved.
2. **Given** unsaved axis changes exist, **When** the user chooses the existing Save and confirms it, **Then** HorizontalDataField and VerticalDataField are persisted with the other approved setup metadata.
3. **Given** unsaved axis changes exist, **When** the user declines Save confirmation or closes the application, **Then** the existing unsaved-change behavior remains in effect and previously saved axes remain unchanged.
4. **Given** a setup save fails, **When** the failure is reported, **Then** the selected in-memory pair remains available, the setup remains unsaved, and the user can retry.
5. **Given** a saved setup is restored, **When** both saved axes are available in the source, **Then** the configured relationship is restored without requiring a new selection.

---

### User Story 4 - Select from Fixed Axis Inventories (Priority: P2)

As a cyclist, I want to choose only from supported field lists and to understand missing or unusable data clearly.

**Why this priority**: A stable fixed inventory makes the interface predictable and prevents file contents from changing the available controls.

**Independent Test**: Open Axis Values for files with and without supported fields and verify the same fixed choices, grouping, labels, units, and warning behavior.

**Acceptance Scenarios**:

1. **Given** a file with no vertical fields from the inventory, **When** the dialog is opened, **Then** every fixed choice remains available.
2. **Given** the vertical inventory is displayed, **When** the dialog is viewed, **Then** the fields are grouped under Time, position and movement; Cycling, sensors and physiological data; and Running, swimming, e-bike and other sport-specific fields.
3. **Given** a selected field has no usable values, **When** refresh is complete, **Then** the chart is blank and a clear warning identifies the field or fields with no usable data.
4. **Given** points omit one or both selected values, **When** the chart is displayed, **Then** each incomplete point is omitted and gaps remain visible rather than being filled or connected across missing observations.
5. **Given** a field is decoded as a categorical, compressed or array-valued source value, **When** it is represented, **Then** categorical values use their documented labels or symbols, component arrays expose only documented components with their units, and unavailable components remain omitted rather than being displayed as zero or another unrelated value.

---

### User Story 5 - Operate the Axis Dialog Accessibly (Priority: P2)

As a cyclist using a keyboard or assistive technology, I want clear names and keyboard operation for axis selection and refresh feedback.

**Why this priority**: Axis configuration must be usable by all users and must clearly communicate a blocking refresh state.

**Independent Test**: Operate the dialog and loading state with keyboard-only controls and assistive-technology inspection.

**Acceptance Scenarios**:

1. **Given** the Axis Values dialog is open, **When** the user operates it by keyboard, **Then** the dialog, both dropdowns, Save and X can be reached and activated using keyboard controls.
2. **Given** the dialog is open, **When** assistive technology reads the interface, **Then** it receives accessible names for the dialog, Horiz. and Vert. controls, Save and X.
3. **Given** axis application starts, **When** the chart is refreshing, **Then** the application is disabled and a loading indicator is visible.
4. **Given** the refresh succeeds or fails, **When** the operation ends, **Then** the application is re-enabled and the loading state ends.
5. **Given** the refresh fails, **When** the failure is reported, **Then** the user receives a clear actionable error and can retry.

---

### Edge Cases

- A selected field may exist in the source format but contain no usable values; the chart is blank and no missing value is converted to zero.
- Missing values may occur on only one axis, or at the same point on both axes; points missing either selected value are omitted.
- A categorical field may have unknown or multiple source representations; labels must retain the source's documented meaning and must not silently invent measurements. Unknown categorical values must remain unidentified and must not be converted to numeric values.
- A compressed or array-valued field may require decoding; decoding must expose only documented components and must not alter the original meaning or create points for unavailable components. Unsupported nonnumeric representations must leave the chart blank and show the unavailable selected field warning.
- Horizontal values may be duplicate, non-monotonic or out of source order; chart behavior must avoid implying artificial interpolation and must keep gaps where observations are missing.
- Selecting timestamp and elapsed time must be distinguishable when both are meaningful; raw timestamp is not relabeled or treated as elapsed time.
- Selecting the same field for both axes must display a valid relationship between the field and itself rather than reset or suppress the selection.
- The application may be narrow or the Data Panel layout may change while an axis refresh is in progress; the panel and dialog must preserve the existing resizing behavior.
- Replacing a file may find neither, one or both configured fields; incompatible fields require a new axis selection before chart display.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The application MUST add Axis Values immediately after Open file picker in the existing Options menu and before Edit title and Save.
- **FR-002**: The application MUST disable Axis Values until a file has been selected.
- **FR-003**: Selecting Axis Values MUST open a modal popup titled Axis Values with non-editable controls labeled Horiz. and Vert.
- **FR-004**: The dialog MUST place a left-aligned Save button at the bottom and an icon-only X close button in the upper-right corner.
- **FR-005**: The dialog Save control MUST remain unavailable until both Horiz. and Vert. fields are selected.
- **FR-006**: The dialog MUST close and apply valid selections only after Save is activated.
- **FR-007**: Activating X or otherwise closing without saving MUST discard dialog changes and preserve the previously selected pair.
- **FR-008**: The chart MUST remain unchanged while the Axis Values dialog is open and no selection has been saved.
- **FR-009**: The horizontal selector MUST contain exactly timestamp, time_from_course and distance.
- **FR-010**: The vertical selector MUST contain exactly the following fields:
  - Time, position and movement: timestamp, time128, position_lat, position_long, altitude, enhanced_altitude, distance, speed, enhanced_speed, speed_1s, compressed_speed_distance, grade, vertical_speed, time_from_course, cycle_length, cycle_length16.
  - Cycling, sensors and physiological data: heart_rate, cadence, cadence256, fractional_cadence, power, accumulated_power, compressed_accumulated_power, left_right_balance, left_torque_effectiveness, right_torque_effectiveness, left_pedal_smoothness, right_pedal_smoothness, combined_pedal_smoothness, left_pco, right_pco, left_power_phase, right_power_phase, left_power_phase_peak, right_power_phase_peak, resistance, current_stress.
  - Running, swimming, e-bike and other sport-specific fields: vertical_oscillation, stance_time, stance_time_percent, stance_time_balance, vertical_ratio, step_length, stroke_type, zone, ball_speed, battery_soc, motor_power, ebike_travel_range, ebike_battery_level, ebike_assist_level_percent, ebike_assist_mode, grit, flow, absolute_pressure, depth, next_stop_depth, next_stop_time, time_to_surface, ndl_time, air_time_remaining, cns_load, n2_load, po2, pressure_sac, volume_sac, rmv, ascent_rate.
- **FR-011**: The application MUST NOT offer the excluded fields gps_accuracy, cycles, total_cycles, activity_type, temperature, core_temperature, calories, respiration_rate, enhanced_respiration_rate, total_hemoglobin_conc, total_hemoglobin_conc_min, total_hemoglobin_conc_max, saturated_hemoglobin_percent, saturated_hemoglobin_percent_min, saturated_hemoglobin_percent_max or device_index as vertical choices in this feature.
- **FR-012**: The fixed lists MUST remain complete and unchanged regardless of fields present or absent in the selected file.
- **FR-013**: Each axis choice MUST display a meaningful field label and its unit or unit category where a unit is defined. `timestamp` is the raw FIT record date/time. On either axis, `time_from_course` is labeled "Elapsed time (derived)" and represents seconds between the record timestamp and the activity start, including pauses. The start is the session start time when available, otherwise the first valid record timestamp. A record without a valid timestamp has no elapsed value. The raw FIT course-relative field is not used for this selection.
- **FR-014**: The system MUST retain source-format-independent field identifiers and their source values needed to plot the selected fields.
- **FR-015**: The system MUST not silently convert missing values to zero, and MUST omit points missing either selected value.
- **FR-016**: The chart MUST preserve gaps and MUST not connect across omitted points or pauses.
- **FR-017**: When a field with no usable data is selected, the chart MUST be blank and the user MUST see a clear warning identifying the unavailable selected field or fields.
- **FR-018**: On first file selection, the chart MUST remain blank until both axes have been selected and saved.
- **FR-019**: Replacing a file MUST reuse the current pair only when both fields have usable values in the replacement.
- **FR-020**: Replacing a file without both usable configured fields MUST require a new valid pair before the chart displays for that file.
- **FR-021**: A failed file import MUST preserve the last successfully loaded chart and source and MUST show a clear import failure.
- **FR-022**: A saved setup containing both axes and an available source MUST restore the chart using that pair.
- **FR-023**: Existing setups with no axis fields MUST remain without an axis selection and MUST not infer former speed or elapsed-time defaults.
- **FR-024**: Saving the Axis Values dialog MUST update HorizontalDataField and VerticalDataField in the current in-memory panel setup only.
- **FR-025**: Axis fields MUST be persisted with the other setup metadata only through the existing confirmed Options menu Save workflow.
- **FR-026**: Unsaved axis changes MUST participate in the existing unsaved-changes and close-confirmation behavior.
- **FR-027**: Activity contents, browser file handles, absolute source paths and derived observations MUST not be persisted or sent to the API as part of setup metadata.
- **FR-028**: Applying changed axes and refreshing the chart MUST disable the application and display a loading indicator until the operation succeeds or fails.
- **FR-029**: On success or failure, the application MUST restore interaction; failures MUST provide a clear error and an available retry.
- **FR-030**: The Axis Values dialog and controls MUST support keyboard operation and MUST expose accessible names for the dialog, Horiz., Vert., Save and X. The dialog MUST reuse the existing application's modal accessibility behavior for focus containment, focus restoration, and Escape cancellation.
- **FR-031**: The generic panel MUST preserve the existing panel layout, title and options surfaces, movement, resizing, minimum and maximum dimensions, warnings, and source recovery behavior.
- **FR-032**: Chart ordering MUST preserve source observations while avoiding implied interpolation across missing points. Duplicate horizontal values, non-monotonic values and selecting the same field on both axes MUST remain representable without silently changing the values.

### Key Entities *(include if feature involves data)*

- **Axis Selection**: The pair of field identifiers currently selected for the panel, named HorizontalDataField and VerticalDataField.
- **Horizontal Field**: One of timestamp, time_from_course or distance.
- **Vertical Field**: One of the fixed Individual-record fields listed in FR-010.
- **Activity Observation**: A source record containing field values needed to form chart points, with missing values and source pauses retained explicitly.
- **Panel Setup**: The existing saved panel configuration extended by the two axis field identifiers and preserving the existing privacy boundary.
- **Axis Warning**: A user-facing indication that one or both selected fields has no usable data or became unavailable after setup restoration.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In usability testing, at least 90% of users can select and apply a valid axis pair within 60 seconds on their first attempt.
- **SC-002**: With a selected file containing the configured fields, 100% of tested valid axis selections produce a visible chart with the correct relationship and restore normal interaction after refresh.
- **SC-003**: 100% of points missing either selected value are omitted, and no missing or unsupported value is displayed as zero under a universal rule applied to every supported field type.
- **SC-004**: The dialog inventory is complete in every test file and contains exactly the fixed horizontal fields, the fixed vertical fields, and no excluded vertical fields.
- **SC-005**: A replacement file that lacks either configured field leaves the chart blank and surfaces a clear field warning in 100% of tested cases.
- **SC-006**: A failed file import or axis refresh preserves the prior successful chart and source in 100% of tested cases.
- **SC-007**: Axis and setup changes remain unsaved until confirmation of the existing Save workflow and are restored accurately after a later successful confirmed save.
- **SC-008**: Keyboard-only testing can reach and operate the dialog, both dropdowns, Save and X without mouse input.
- **SC-009**: Existing setup migration displays a blank chart rather than silently applying speed or elapsed-time defaults in 100% of tested legacy setups.
- **SC-010**: At least 95% of tested users correctly understand missing-data warnings and can retry after a refresh failure.

## Assumptions

- The existing Data Panel, local file selection, setup persistence, privacy and recovery behavior remains the starting point.
- A field is available only when the source contains at least one usable value for that field.
- Usable data is defined objectively as follows: numeric values must be finite and valid for the field's documented unit; timestamps must be valid dates/times; categorical values must match a documented source label or enumeration; compressed and array values must contain at least one documented component with a valid value. Other, unknown or unavailable representations are unusable and are not converted to numeric zero or synthetic data.
- Horizontal chart ordering follows source record order by default, with raw values retained; the feature does not invent interpolation or remove legitimate duplicate or non-monotonic values.
- Source-format adapters expose fields through a common format-independent field inventory and documented unit metadata. The existing FIT adapter will be extended to provide this normalized representation; no separate adapter contract or external integration is introduced for this feature.
- Timestamp is displayed in an explicit timestamp format. The `time_from_course` selection uses derived elapsed seconds, not the FIT field of the same name; existing saved selections use this meaning when restored.
- Categorical fields use their documented source labels or symbols; compressed and array-valued fields are decoded only where a documented mapping exists, and unavailable components are omitted without zero substitution.
- Complex fields introduced by future source formats are not added unless explicitly reviewed as part of a fixed-list update.
- Performance targets remain consistent with the existing project constitution until representative activity-size measurements establish numeric load limits.
