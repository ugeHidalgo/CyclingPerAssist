# Tasks: Generic Data Panel

**Input**: Design documents from `/specs/003-generic-data-panel/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Test tasks are included because the project constitution requires test-first coverage for parsing and calculations.

**Organization**: Tasks are grouped by user story to support independent implementation and testing.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the feature workspace and prepare shared files.

- [X] T001 Create or confirm the feature source structure in `src/domain/`, `src/adapters/`, `src/components/DataPanel/`, `src/services/`, and `tests/unit/`, `tests/integration/`, `tests/e2e/`
- [X] T002 Review the existing panel and chart conventions in `src/components/DataPanel/DataPanel.tsx`, `src/components/DataPanel/OptionsPanel.tsx`, `src/components/SpeedChart.tsx`, and `src/app/ActivityScreen.tsx`
- [X] T003 [P] Review setup contract conventions in `backend/src/CyclingPerformanceAssistant.Api/Contracts/PanelSetupContracts.cs`, `backend/src/CyclingPerformanceAssistant.Api/Data/AppDbContext.cs`, and `backend/src/CyclingPerformanceAssistant.Api/Data/PanelSetupStore.cs`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared domain and persistence types required by every user story.

**CRITICAL**: No user story implementation starts until this phase is complete.

- [X] T004 Add the fixed AxisFieldIdentifier, AxisFieldDefinition, FieldValue, AxisSelection, ActivityObservation, and ChartPoint types from `data-model.md` in `src/domain/activity.ts`
- [X] T005 Add exact horizontal and grouped vertical field inventories, labels, units, categories, and exclusions to `src/domain/axisFields.ts`
- [X] T006 [P] Extend `src/domain/panelSetup.ts` with nullable `AxisSelection.horizontalDataField` and `AxisSelection.verticalDataField` constrained as data-model.md `AxisSelection.horizontalDataField`/`AxisSelection.verticalDataField` and include both fields in dirty-state comparison
- [X] T007 [P] Extend generic chart projection helpers in `src/domain/timeline.ts` to omit points missing either selected value and preserve source/gap information from data-model.md `ChartPoint.horizontalValue`, `ChartPoint.verticalValue`, `ChartPoint.sourceRecordIndex`, and `ChartPoint.gapBefore`
- [X] T008 [P] Add failing unit coverage for exact axis inventories and exclusions in `tests/unit/axisFields.test.ts`
- [X] T009 [P] Add failing unit coverage for chart point projection, missing-value omission, gaps, duplicate values, and same-field axes in `tests/unit/timeline.test.ts`
- [X] T010 [P] Extend API request/response parsing in `src/services/panelSetupApi.ts` for the nullable `PanelSetup.horizontalDataField` and `PanelSetup.verticalDataField` fields from `data-model.md`
- [X] T011 [P] Extend backend setup contracts in `backend/src/CyclingPerformanceAssistant.Api/Contracts/PanelSetupContracts.cs` for `HorizontalDataField` and `VerticalDataField` validation, legacy null values, unknown identifiers, and privacy boundaries
- [X] T012 [P] Extend `backend/src/CyclingPerformanceAssistant.Api/Data/PanelSetup.cs` and `backend/src/CyclingPerformanceAssistant.Api/Data/AppDbContext.cs` with nullable `horizontal_data_field` and `vertical_data_field` columns
- [X] T013 Create an EF migration in `backend/src/CyclingPerformanceAssistant.Api/Migrations/` for nullable horizontal and vertical axis columns and update the model snapshot
- [X] T014 [P] Extend setup API unit tests in `tests/unit/panelSetupApi.test.ts` for accepted null/valid axes, invalid/unknown/excluded identifiers, and privacy-safe payload shape
- [X] T015 [P] Extend backend API tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupApiTests.cs` for nullable legacy axes, valid axes, excluded/unknown identifiers, restoration, and unchanged privacy fields

**Checkpoint**: Shared axis inventories, generic observation types, setup fields, and persistence contracts are ready.

---

## Phase 3: User Story 1 - Choose Horizontal and Vertical Data (Priority: P1) 🎯 MVP

**Goal**: Let a cyclist open the Axis Values dialog, select both fields, and apply the relationship without changing the chart while drafting.

**Independent Test**: Load a file, open Axis Values, change and cancel selections, save a valid pair, and verify that only the saved pair refreshes the chart.

### Tests for User Story 1

- [X] T016 [P] [US1] Add FIT fixture-level unit coverage in `tests/unit/fitActivity.test.ts` for generic record-field extraction while retaining missing values and explicit data-model.md `ActivityObservation.timestamp`, `ActivityObservation.elapsedSeconds`, `ActivityObservation.distance`, `ActivityObservation.fields`, and `ActivityObservation.pauseAfterRecord`
- [X] T017 [P] [US1] Add dialog integration coverage in `tests/integration/axisValues.test.tsx` for menu placement, disabled state, draft behavior, Save enablement, X cancellation, and accessible names
- [X] T018 [P] [US1] Add generic chart integration coverage in `tests/integration/genericChart.test.tsx` for axis application, point omission, gap preservation, and same-field axes

### Implementation for User Story 1

- [X] T019 [P] [US1] Add `src/components/DataPanel/AxisValuesDialog.tsx` with draft horizontal/vertical state, fixed choices, grouped vertical categories, Save/X controls, modal focus behavior, and data-model.md `AxisSelection` fields
- [X] T020 [US1] Update `src/components/DataPanel/OptionsPanel.tsx` to place disabled-by-default Axis Values after Open file picker and before Edit title and Save
- [X] T021 [US1] Update `src/components/DataPanel/DataPanel.tsx` to open/close the Axis Values dialog and pass the current axis pair
- [X] T022 [US1] Update `src/app/ActivityScreen.tsx` to keep the draft pair dialog-only, apply it to in-memory setup only on dialog Save, and retain the prior chart until apply succeeds
- [X] T023 [US1] Update `src/components/SpeedChart.tsx` to render generic selected-axis values and label raw timestamp separately from derived elapsed time
- [X] T024 [US1] Update `src/domain/panelSetup.ts` to initialize and compare `AxisSelection.horizontalDataField` and `AxisSelection.verticalDataField` while preserving legacy null values
- [X] T025 [US1] Add axis warning and retry state integration to `src/app/ActivityScreen.tsx` for data-model.md `AxisWarning` and failed refresh recovery

**Checkpoint**: User Story 1 is independently usable: a loaded source can receive a valid axis pair and render a generic chart.

---

## Phase 4: User Story 2 - Replace and Restore Activity Sources (Priority: P1)

**Goal**: Reuse compatible axis pairs across replacements/restoration and require new selections for incompatible sources.

**Independent Test**: Replace a compatible file, replace an incompatible file, restore a configured setup, and restore a legacy setup.

### Tests for User Story 2

- [X] T026 [P] [US2] Add adapter tests in `tests/unit/fitActivity.test.ts` for field availability, no usable values, timestamp/elapsed-time distinction, and missing/compressed/categorical representations
- [X] T027 [P] [US2] Add replacement/restoration integration coverage in `tests/integration/panelSetupPersistence.test.tsx` for compatible pairs, incompatible pairs, unavailable sources, and legacy null axes
- [X] T028 [P] [US2] Add source-failure integration coverage in `tests/integration/activityErrors.test.tsx` for preserving the last successful chart/source and showing retryable errors

### Implementation for User Story 2

- [X] T029 [P] [US2] Extend `src/adapters/fitActivity.ts` to retain raw timestamp, derived elapsed seconds, distance, fields, and pause associations with explicit data-model.md `ActivityObservation.timestamp`, `ActivityObservation.elapsedSeconds`, `ActivityObservation.distance`, `ActivityObservation.fields`, and `ActivityObservation.pauseAfterRecord`
- [X] T030 [US2] Update `src/app/ActivityScreen.tsx` to reuse the current axis pair only if both data-model.md `AxisSelection.horizontalDataField` and `AxisSelection.verticalDataField` have usable replacement values
- [X] T031 [US2] Update replacement import logic in `src/app/ActivityScreen.tsx` to blank the chart and surface unavailable field warnings when either configured axis has no usable data
- [X] T032 [US2] Preserve the prior source and chart when replacement parsing/import fails in `src/app/ActivityScreen.tsx`
- [X] T033 [US2] Update saved-setup restoration in `src/app/ActivityScreen.tsx` to restore both axes only when source availability and usable fields allow it
- [X] T034 [US2] Update legacy setup restoration in `src/app/ActivityScreen.tsx` to keep both data-model.md `AxisSelection.horizontalDataField` and `AxisSelection.verticalDataField` null and remain blank

**Checkpoint**: User Story 2 is usable independently across compatible, incompatible, failed, and legacy source flows.

---

## Phase 5: User Story 3 - Persist Unsaved and Saved Axis Changes (Priority: P1)

**Goal**: Integrate axis fields with existing confirmed Save, unsaved-change, and close-confirmation behavior.

**Independent Test**: Change axes, confirm or decline Save, trigger save failure, retry, and restore the committed setup.

### Tests for User Story 3

- [X] T035 [P] [US3] Extend `tests/integration/panelSetupPersistence.test.tsx` for unsaved axis dirtiness, confirmed persistence, declined Save, retry, and restoration
- [X] T036 [P] [US3] Extend `tests/unit/panelSetup.test.ts` to verify data-model.md `PanelSetup.horizontalDataField` and `PanelSetup.verticalDataField` participate in dirty-state and legacy setup behavior
- [X] T037 [P] [US3] Extend backend PostgreSQL tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs` for axis columns across first save, update, restart, concurrency, and database failure

### Implementation for User Story 3

- [X] T038 [US3] Update `src/services/panelSetupApi.ts` metadata parsing/serialization for `PanelSetup.horizontalDataField` and `PanelSetup.verticalDataField` without activity contents or absolute paths
- [X] T039 [US3] Update `src/app/ActivityScreen.tsx` Save confirmation flow so axis draft changes become unsaved in-memory setup values and do not persist until confirmation
- [X] T040 [US3] Update `src/app/ActivityScreen.tsx` confirmed Save and retry handling to keep the prior committed axes unchanged on failure
- [X] T041 [US3] Update `backend/src/CyclingPerformanceAssistant.Api/Data/PanelSetupStore.cs` insert/upsert/read logic for nullable axis columns and stable setup identity
- [X] T042 [US3] Update setup API validation in `backend/src/CyclingPerformanceAssistant.Api/Contracts/PanelSetupContracts.cs` to reject unknown/excluded fields while accepting nulls for legacy migration

**Checkpoint**: User Story 3 is independently functional across unsaved, confirmed, declined, failed, retried, and restored states.

---

## Phase 6: User Story 4 - Select from Fixed Axis Inventories (Priority: P2)

**Goal**: Make fixed independent lists, grouping, labels, units, missing-data behavior, and gap rendering predictable.

**Independent Test**: Open the dialog with files that do and do not contain inventory fields and inspect fixed choices, warnings, and omitted/gapped values.

### Tests for User Story 4

- [X] T043 [P] [US4] Add unit coverage in `tests/unit/axisFields.test.ts` for exact horizontal/vertical inventories, labels, units, categories, and all excluded fields
- [X] T044 [P] [US4] Add unit coverage in `tests/unit/timeline.test.ts` for omitted pairs, pause gaps, same-field axes, duplicate/non-monotonic values, and no synthetic observations
- [X] T045 [P] [US4] Add integration coverage in `tests/integration/axisValues.test.tsx` for fixed choices independent of file contents and vertical category headings

### Implementation for User Story 4

- [X] T046 [P] [US4] Finalize `src/domain/axisFields.ts` with the exact fixed inventory and field metadata from data-model.md `AxisFieldIdentifier` and `AxisFieldDefinition.id`, `AxisFieldDefinition.label`, `AxisFieldDefinition.unit`, `AxisFieldDefinition.category`, and `AxisFieldDefinition.valueKind`
- [X] T047 [US4] Finalize `src/adapters/fitActivity.ts` normalization for numeric, timestamp, category, and component-array values according to data-model.md `FieldValue`
- [X] T048 [US4] Rename `src/components/SpeedChart.tsx` to `src/components/GenericDataChart.tsx` and update imports to preserve gaps and display axis labels/units without inferred interpolation
- [X] T049 [US4] Update `src/app/ActivityScreen.tsx` and existing warning UI to identify unavailable data-model.md `AxisWarning` fields and leave the chart blank

**Checkpoint**: Fixed inventories and missing-data/gap behavior are independently reviewable.

---

## Phase 7: User Story 5 - Operate the Axis Dialog Accessibly (Priority: P2)

**Goal**: Provide keyboard, screen-reader, loading, failure, and retry behavior for Axis Values.

**Independent Test**: Navigate the dialog entirely by keyboard and verify accessible names, focus behavior, loading, failure recovery, and retries.

### Tests for User Story 5

- [X] T050 [P] [US5] Add accessibility integration coverage in `tests/integration/accessibility.test.tsx` for dialog role/name, dropdown names, X/Save names, keyboard controls, focus containment, and loading state
- [X] T051 [P] [US5] Add refresh-failure integration coverage in `tests/integration/activityLoading.test.tsx` for inert application, loading indicator, restored interaction, and retry action

### Implementation for User Story 5

- [X] T052 [P] [US5] Implement keyboard and focus management in `src/components/DataPanel/AxisValuesDialog.tsx` for Tab, Escape, dropdown operation, Save, X, and focus restoration
- [X] T053 [US5] Extend `src/app/ActivityScreen.tsx` to apply an axis refresh under the existing inert/loading pattern and restore interaction on success/failure
- [X] T054 [US5] Update `src/styles/theme.css` for Axis Values modal, control, focus, disabled, and loading-state presentation consistent with existing data-panel styles
- [X] T055 [US5] Update `src/app/ActivityScreen.tsx` failure reporting to expose a clear field/refresh error and available retry

**Checkpoint**: User Story 5 is independently accessible and recoverable.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentation, full validation, cleanup, and consistency across the feature.

- [X] T056 [P] Update relevant Data Panel documentation in `Documentation/` to describe the generic configurable panel instead of a speed-only panel
- [X] T057 [P] Update fixture documentation and privacy guidance in `tests/fixtures/README.md` for generic axis and missing-field fixtures
- [X] T058 [P] Review and update existing activity/chart tests in `tests/integration/speedChart.test.tsx`, `tests/unit/timeline.test.ts`, and `tests/unit/fitActivity.test.ts` for renamed generic behavior
- [X] T059 Run `npm test` and resolve frontend unit/integration failures
- [X] T060 Run `npm run build` and resolve TypeScript/build failures
- [X] T061 Run `npm run test:e2e` and resolve generic panel, accessibility, and persistence scenarios
- [X] T062 Run `dotnet test backend/CyclingPerformanceAssistant.sln` and resolve API/PostgreSQL migration failures
- [X] T063 Run all relevant scenarios in `specs/003-generic-data-panel/quickstart.md`
- [X] T064 Re-review `specs/003-generic-data-panel/checklists/generic-data-panel.md` for requirements-quality gaps and leave its checkbox markers reviewer-owned
- [X] T065 [P] Add generic-panel layout and recovery regression coverage in `tests/integration/accessibility.test.tsx`, `tests/integration/panelSetupPersistence.test.tsx`, and `tests/e2e/activity.spec.ts` for title height, options height, movement, resizing, minimum dimensions, warnings, and unavailable-source recovery from data-model.md `AxisWarning`

---

## Dependencies & Execution Order

### Phase Dependencies

- Setup (Phase 1) has no dependencies.
- Foundational (Phase 2) depends on Setup and blocks every user story.
- User Stories 1-5 depend on Foundational completion.
- Phase 8 depends on all desired user stories.

### User Story Dependencies

- **US1 (P1)**: No dependency on later stories.
- **US2 (P1)**: Integrates with US1 generic chart state but remains independently testable.
- **US3 (P1)**: Depends on shared setup foundations and should integrate with US1 axis state.
- **US4 (P2)**: Depends on shared inventories and generic observations.
- **US5 (P2)**: Depends on the Axis Values dialog and refresh state from US1.

### Within Each User Story

- Tests are written before implementation.
- Domain types and inventories precede adapters and UI.
- Adapter/UI behavior precedes story integration.
- Each phase ends at an independently testable checkpoint.

---

## Parallel Opportunities

- Setup review tasks and foundational test/API tasks can run in separate files.
- US1 model/dialog, menu, and chart tests can proceed in parallel after foundations.
- US2 FIT adapter and integration test tasks can proceed in parallel.
- US3 frontend persistence and backend migration tasks can proceed in parallel.
- US4 inventory, timeline, and adapter work can proceed in parallel.
- US5 accessibility and loading tests can proceed in parallel.

---

## Parallel Example: User Story 1

```text
T016, T017, and T018: write independent adapter/dialog/chart tests
T019 and T023: implement dialog and generic chart in separate files
T020 and T021: integrate menu and panel components separately
```

## Parallel Example: User Story 2

```text
T026, T027, and T028: write independent replacement/restoration/failure tests
T029 and T030: prepare adapter availability and replacement reuse logic
T033 and T034: implement configured and legacy restoration in separate branches of state logic
```

## Parallel Example: User Story 3

```text
T035, T036, and T037: add frontend and backend persistence tests
T038 and T041: update frontend serialization and backend storage separately
T039 and T040: implement confirmed Save and failure handling in the existing screen
```

## Implementation Strategy

### MVP First (User Story 1)

1. Complete Phase 1 Setup.
2. Complete Phase 2 Foundational.
3. Complete Phase 3 User Story 1.
4. Stop and validate the independent MVP using the axis dialog and generic chart.

### Incremental Delivery

1. Add shared foundations.
2. Add US1 axis selection and generic chart MVP.
3. Add US2 replacement/restoration behavior.
4. Add US3 persistence.
5. Add US4 fixed inventories/gap handling.
6. Add US5 accessibility/loading behavior.
7. Finish documentation and full validation.

---

## Notes

- [P] tasks use different files or independent work streams.
- [USx] labels appear only in user-story phases.
- Constrained fields cite `data-model.md` by entity and field name.
- Each user story is independently testable at its checkpoint.
- Format validation: every task starts with `- [ ]`, followed by a sequential task ID and, for story tasks, `[USx]`.
