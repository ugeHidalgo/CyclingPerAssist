---
description: "Implementation tasks for multiple independent Data Panels"
---

# Tasks: Multiple Data Panels

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: The specification defines independently testable scenarios and the plan and
contracts require migration, API, isolation, accessibility and privacy tests. Add focused
tests before implementing the covered behavior.

**Format**: `[ID] [P?] [Story?] Description` — `[P]` denotes tasks that may run in parallel
after their stated prerequisites and touch separate files. Story tasks carry `[USn]`.
All paths are relative to the repository root.

## Phase 1: Setup

**Purpose**: Verify existing tools and use isolated data; do not modify shared volumes.

- [X] T001 Verify the prerequisites, existing application state and isolated database instructions in `specs/004-multiple-panels/quickstart.md`; record baseline failures without changing shared data.

  Baseline (2026-12-12): Node and npm are not on the default shell PATH; Node 24.14.1 and
  npm 11.17.0 are available under `$HOME/.nvm/versions/node/v24.14.1/bin`. Frontend tests:
  137 passed. The existing application is healthy but occupies port 8080. The proposed
  isolated Compose project has no containers or volumes; do not start its documented
  port-8080 configuration until a safe, non-conflicting port is arranged. No shared data was
  changed.

## Phase 2: Foundational — Blocking Prerequisites

**Purpose**: Establish stable identity, collection persistence and isolated panel controllers
while retaining existing first-use and single-panel functionality. Complete before story work.

### Tests

- [ ] T002 [P] Add migration tests to `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs` for legacy row preservation and initial revisions, empty legacy database, owner index changes, initialization marker backfill and durable minimal receipt and tombstone storage.
- [ ] T003 [P] Add collection GET/PUT, revision preconditions, bodyless save responses and replay, invalid input, owner isolation, conflicting key reuse and metadata privacy tests to `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupApiTests.cs` using `specs/004-multiple-panels/contracts/panel-setups-api.md`; verify null source and a valid filename are accepted, and an empty filename is rejected without modifying a setup.
- [ ] T004 [P] Add workspace-state tests to `tests/unit/workspaceState.test.ts` for stable UUIDs and labels, selection, stacking invariants, first-use baseline and dirty aggregation.
- [ ] T005 [P] Add client and browser-local journal tests to `tests/unit/panelSetupApi.test.ts` and `tests/unit/pendingPanelMutations.test.ts` for valid and invalid responses, including null source, a valid filename and rejection of an empty filename, bodyless save and `Panel-Revision` handling, separate journal entries for concurrent operations, first-use versus initialized empty, journal errors, reload recovery, unproven `503` outcomes and reuse of the operation key, precondition and exact request on uncertain retries.
- [ ] T006 [P] Add panel-isolation regression tests to `tests/integration/panelIsolation.test.tsx` covering independent import requests, chart projections, title drafts, source warnings and late async completion after unmount.

### Implementation

- [ ] T007 Update EF mapping in `backend/src/CyclingPerformanceAssistant.Api/Data/AppDbContext.cs` and add a migration under `backend/src/CyclingPerformanceAssistant.Api/Migrations/` to replace the unique owner index, preserve legacy rows with initial revisions, backfill the marker and create minimal durable receipts and tombstones. Implement `Saved Panel Setup.id`, `Saved Panel Setup.ownerId`, `Saved Panel Setup.revision`, `Deleted Panel Tombstone.panelId`, `Deleted Panel Tombstone.ownerId`, `Persisted Workspace Initialization.ownerId`, `Persisted Workspace Initialization.marker`, `Mutation Receipt.operationId`, `Mutation Receipt.panelId`, `Mutation Receipt.method`, `Mutation Receipt.requestFingerprint` and `Mutation Receipt.terminalResult` as defined in `specs/004-multiple-panels/data-model.md`.
- [ ] T008 Extend `backend/src/CyclingPerformanceAssistant.Api/Contracts/PanelSetupContracts.cs` with collection, revision and ID-addressed metadata contracts, retaining strict validation. Implement `Saved Panel Setup.revision`, `Saved Panel Setup.title`, `Saved Panel Setup.x`, `Saved Panel Setup.y`, `Saved Panel Setup.width`, `Saved Panel Setup.height`, `Saved Panel Setup.horizontalDataField`, `Saved Panel Setup.verticalDataField` and `Saved Panel Setup.source` as defined in `specs/004-multiple-panels/data-model.md`.
- [ ] T009 Update `backend/src/CyclingPerformanceAssistant.Api/Data/PanelSetupStore.cs` for owner-scoped reads, atomic revision-checked create/update and tombstone checks; atomically initialize the workspace and record minimal save results, deduplicate concurrent or delayed retries before checking revisions and reject changed requests. Follow `Saved Panel Setup.id`, `Saved Panel Setup.ownerId`, `Saved Panel Setup.revision`, `Deleted Panel Tombstone.panelId`, `Deleted Panel Tombstone.ownerId`, `Persisted Workspace Initialization.marker`, `Mutation Receipt.operationId`, `Mutation Receipt.panelId`, `Mutation Receipt.method`, `Mutation Receipt.requestFingerprint` and `Mutation Receipt.terminalResult` in `specs/004-multiple-panels/data-model.md`.
- [ ] T010 Replace singleton GET/PUT routes in `backend/src/CyclingPerformanceAssistant.Api/Program.cs` with collection GET and ID-addressed conditional PUT per `specs/004-multiple-panels/contracts/panel-setups-api.md`; validate the operation key and precondition, return bodyless save results and retain explicit validation and database error responses.
- [ ] T011 Replace singleton client methods in `src/services/panelSetupApi.ts` with strict collection GET and revision-conditional ID-addressed PUT and implement durable local operation journaling in `src/storage/pendingPanelMutations.ts`; report journal errors before sending a mutation and implement `Pending Mutation.operationId`, `Pending Mutation.panelId`, `Pending Mutation.method`, `Pending Mutation.precondition` and `Pending Mutation.request` in `specs/004-multiple-panels/data-model.md`.
- [ ] T012 Create workspace state in `src/domain/workspaceState.ts` with the invariants for `Workspace.panels`, `Workspace.selectedId`, `Workspace.stacking`, `Workspace.nextLabel`, `Workspace.initialization` and `Workspace.dialog` in `specs/004-multiple-panels/data-model.md`.
- [ ] T013 Extend `src/domain/panelSetup.ts` with panel identity, revision and baseline helpers implementing `Live Data Panel.id`, `Live Data Panel.label`, `Live Data Panel.current`, `Live Data Panel.persisted`, `Live Data Panel.revision` and `Live Data Panel.baseline` in `specs/004-multiple-panels/data-model.md`.
- [ ] T014 Extract per-panel activity, source, chart, warning and operation state from `src/app/ActivityScreen.tsx` into `src/components/DataPanel/PanelController.tsx`, preserving existing behavior and implementing `Live Data Panel.source`, `Live Data Panel.activity`, `Live Data Panel.chart`, `Live Data Panel.warnings` and `Live Data Panel.operationState` in `specs/004-multiple-panels/data-model.md`.
- [ ] T015 Integrate the collection client and one keyed controller into `src/app/ActivityScreen.tsx`, recovering locally journaled operations before allowing conflicting mutations and preserving first-use default behavior, existing Save confirmation, source recovery, unload protection and explicit load errors before enabling Add.
- [ ] T016 Inventory and update all singleton-dependent tests and mocks for the collection contract, including `tests/unit/panelSetupApi.test.ts`, `tests/integration/panelSetupPersistence.test.tsx`, `tests/integration/activityLoading.test.tsx`, `tests/integration/accessibility.test.tsx`, `tests/integration/axisValues.test.tsx`, `tests/integration/genericChart.test.tsx`, `tests/integration/activityErrors.test.tsx`, `tests/e2e/activity.spec.ts`, `tests/e2e/privacy.spec.ts`, `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupApiTests.cs` and `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs`; preserve existing regression assertions and recheck for other callers.
- [ ] T017 Run the focused foundation tests and `npm run build` described in `specs/004-multiple-panels/quickstart.md`; resolve regressions before beginning US1.

**Checkpoint**: Legacy saved and first-use single-panel flows remain functional on the new
collection foundation; no story relies on an unkeyed shared panel controller.

## Phase 3: User Story 1 — Add and Arrange Data Panels (P1) 🎯 MVP

**Goal**: Create independent empty panels and move/resize them without affecting others.

**Independent Test**: Add two panels, configure one without changing the other, and move and
resize them so they overlap; verify exact initial dimensions and per-axis clamping.

### Tests

- [ ] T018 [P] [US1] Add geometry tests in `tests/unit/panelSetup.test.ts` for viewport-centered 300 × 200 creation, each undersized dimension separately, boundary clamping, clipping and 200 × 200 resize minimum.
- [ ] T019 [P] [US1] Add integration tests in `tests/integration/multiplePanelsCreation.test.tsx` for Add, empty independent configuration, per-panel source/chart isolation, drag/resize and unchanged neighboring panels.
- [ ] T020 [P] [US1] Add browser scenarios in `tests/e2e/multiplePanelsCreation.spec.ts` for menu order, exact size, visual overlap and moving/resizing two panels.

### Implementation

- [ ] T021 [US1] Implement new-panel construction and viewport-to-Data-Area per-axis geometry in `src/domain/panelSetup.ts`, retaining existing drag and resize behavior and implementing `Live Data Panel.current` in `specs/004-multiple-panels/data-model.md`.
- [ ] T022 [US1] Add Data Panel → Add in `src/components/AreaDataTitle.tsx`, keeping the existing Cycling Performance and View controls in the specified order.
- [ ] T023 [US1] Wire Add and keyed panel rendering in `src/app/ActivityScreen.tsx` and `src/components/DataPanel/PanelController.tsx`; create a stable ID/label, empty dirty panel, initial selection and frontmost stacking per `Workspace.panels`, `Workspace.selectedId`, `Workspace.stacking` and `Workspace.nextLabel` in `specs/004-multiple-panels/data-model.md`.
- [ ] T024 [US1] Adapt `src/components/DataPanel/DataPanel.tsx` and `src/styles/theme.css` to render independent geometry and overlapping panels while preserving pointer capture, content controls, clipping and chart resizing.
- [ ] T025 [US1] Preserve per-panel Options, title, source, axes, chart and confirmed Save behavior in `src/components/DataPanel/PanelController.tsx`; guard pending imports against stale panel-specific request IDs.
- [ ] T026 [US1] Run the US1 unit, integration and browser scenarios in `tests/unit/panelSetup.test.ts`, `tests/integration/multiplePanelsCreation.test.tsx` and `tests/e2e/multiplePanelsCreation.spec.ts` using the isolated setup in `specs/004-multiple-panels/quickstart.md`.

**Checkpoint**: US1 independently demonstrates creation and arrangement without altering
another panel. MVP does not yet include all selection, deletion or multi-panel restart flows.

## Phase 4: User Story 2 — Select, Find and Layer Panels (P1)

**Goal**: Select panels, find obscured panels and control their front-to-back order.

**Independent Test**: With three overlapping panels, select directly and via the list, use
both stacking actions, and verify selection, order, stable labels and unchanged geometry.

### Tests

- [ ] T027 [P] [US2] Add state and layering tests in `tests/unit/workspaceLayering.test.ts` for sole selection, stable labels, no reordering on direct selection, front/back and unchanged relative order.
- [ ] T028 [P] [US2] Add integration tests in `tests/integration/panelList.test.tsx` for duplicate/blank labels, obscured and unsaved panels, empty/cancel modal, list selection and disabled actions without a selection.
- [ ] T029 [P] [US2] Add overlap and contrast browser tests in `tests/e2e/panelLayering.spec.ts` verifying direct click, list selection, Bring Front/Send Back and selected title contrast thresholds; after creating many overlapping panels and changing their order, verify the list modal is above them, its controls accept pointer input and its backdrop blocks panel interaction.

### Implementation

- [ ] T030 [US2] Implement direct selection, list-selection and stable stacking transitions in `src/domain/workspaceState.ts` according to `Workspace.selectedId`, `Workspace.stacking` and `Workspace.nextLabel` in `specs/004-multiple-panels/data-model.md`.
- [ ] T031 [US2] Implement the Data Panels list and empty state in `src/components/DataPanel/PanelListDialog.tsx` and its layering in `src/styles/theme.css`, displaying the title and stable unique label specified by `Live Data Panel.label` in `specs/004-multiple-panels/data-model.md` and keeping the modal above panels regardless of their count or stacking order.
- [ ] T032 [US2] Add Data Panels, Bring Front and Send Back actions in `src/components/AreaDataTitle.tsx` and connect list/selection/stacking in `src/app/ActivityScreen.tsx`; disable layering actions if no panel is selected.
- [ ] T033 [US2] Add selection handling without implicit stacking changes in `src/components/DataPanel/DataPanel.tsx` and selected-title styling in `src/components/DataPanel/TitlePanel.tsx` and `src/styles/theme.css`, meeting the exact contrast requirements in `specs/004-multiple-panels/contracts/workspace-ui.md`.
- [ ] T034 [US2] Run the US2 tests in `tests/unit/workspaceLayering.test.ts`, `tests/integration/panelList.test.tsx` and `tests/e2e/panelLayering.spec.ts` in the isolated environment from `specs/004-multiple-panels/quickstart.md`.

**Checkpoint**: The user can find and explicitly layer any panel without moving it.

## Phase 5: User Story 3 — Delete a Panel Safely (P1)

**Goal**: Confirm and delete only the target while preserving state on cancellation or failure.

**Independent Test**: Cancel one deletion, delete an unsaved panel, then inject failure and
retry for a saved panel; verify unrelated panels, their saved setups and source files.

### Tests

- [ ] T035 [P] [US3] Add DELETE status, target isolation, invalid ID, operation-key replay including `404`, conflicting key reuse and privacy tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupApiTests.cs`.
- [ ] T036 [P] [US3] Add transactional rollback, last-row deletion, marker/receipt survival and concurrent or delayed mutation tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs`; prove two writes against the same revision cannot both commit, stale saves from another client cannot recreate a deleted panel, a late DELETE `404` retry cannot delete a later setup, and deletion leaves no setup snapshot in receipts or tombstones.
- [ ] T037 [P] [US3] Add frontend cancellation, dirty warning, unsaved/saved deletion, last-panel, definite failure, version conflict and lost-response resolution tests in `tests/integration/panelDeletion.test.tsx`; cover save-then-delete and delete-then-save while pending or unresolved, both conflict choices, discard confirmation, remote deletion with a new unsaved ID, renewed delete confirmation, reload with a journaled operation and other-panel independence.
- [ ] T038 [P] [US3] Add browser scenarios for delete confirmation, X without drag and unaffected neighboring panels in `tests/e2e/panelDeletion.spec.ts`; after creating many overlapping panels and changing their order, verify the delete modal is above them, its controls accept pointer input and its backdrop blocks panel interaction.

### Implementation

- [ ] T039 [US3] Implement owner-scoped revision-checked transactional deletion, tombstone creation, marker preservation and minimal durable replay of terminal results including `404` and `412` in `backend/src/CyclingPerformanceAssistant.Api/Data/PanelSetupStore.cs`; use `Saved Panel Setup.id`, `Saved Panel Setup.ownerId`, `Saved Panel Setup.revision`, `Deleted Panel Tombstone.panelId`, `Deleted Panel Tombstone.ownerId`, `Persisted Workspace Initialization.marker`, `Mutation Receipt.operationId`, `Mutation Receipt.panelId`, `Mutation Receipt.method`, `Mutation Receipt.requestFingerprint` and `Mutation Receipt.terminalResult` from `specs/004-multiple-panels/data-model.md`.
- [ ] T040 [US3] Expose conditional DELETE in `backend/src/CyclingPerformanceAssistant.Api/Program.cs` and add the corresponding method to `src/services/panelSetupApi.ts` with stable operation keys and `204`/`404`/`412`/error handling per `specs/004-multiple-panels/contracts/panel-setups-api.md`.
- [ ] T041 [US3] Create target-identifying confirmation with unsaved-change warning in `src/components/DataPanel/DeletePanelDialog.tsx`, its layering in `src/styles/theme.css` and the labeled X in `src/components/DataPanel/DataPanel.tsx`; keep the modal above panels regardless of their count or stacking order and prevent X from initiating drag.
- [ ] T042 [US3] Coordinate delete confirmation, panel removal, selected-ID clearing and late-operation cancellation in `src/app/ActivityScreen.tsx` and `src/domain/workspaceState.ts`; block conflicting save/delete operations in that instance while either is pending or unresolved, retain state on definite failure and leave other panels, source files and shared handles untouched.
- [ ] T043 [US3] Implement uncertain-delete resolution and the shared explicit conflict choices in `src/services/panelSetupApi.ts`, `src/app/ActivityScreen.tsx` and `src/components/DataPanel/ConflictResolutionDialog.tsx`, including preserving local state, discard confirmation, new ID after remote deletion and renewed delete confirmation, per `specs/004-multiple-panels/contracts/workspace-ui.md`; retry the identical operation until terminal and reconcile before a new mutation.
- [ ] T044 [US3] Run the US3 backend, integration and browser tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/`, `tests/integration/panelDeletion.test.tsx` and `tests/e2e/panelDeletion.spec.ts` using disposable data.

**Checkpoint**: Cancellation and definite failure do not remove the panel; confirmed deletion
only removes its target, and unknown outcomes are reconciled explicitly.

## Phase 6: User Story 4 — Save and Restore Multiple Panels (P2)

**Goal**: Persist and restore panel setups independently, including legacy and empty workspaces.

**Independent Test**: Save two configured panels independently, restart, verify both and
their source recovery, then restore a legacy setup and verify delete-all remains empty.

### Tests

- [ ] T045 [P] [US4] Add independent save, migration/restart, initialization-marker and atomic save failure tests to `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs`.
- [ ] T046 [P] [US4] Extend `tests/integration/panelSetupPersistence.test.tsx` for independent dirty baselines, in-flight edits, definite/uncertain save resolution with the same operation key after reload including a previously unsaved panel, both conflict choices and renewed saves against the current revision, journal failures, prevention of concurrent deletion, denied source access and the aggregate close warning.
- [ ] T047 [P] [US4] Add restart, legacy migration, intentionally-empty and two-instance stale-save/conflict browser scenarios in `tests/e2e/panelRestoration.spec.ts` using only isolated test data.

### Implementation

- [ ] T048 [US4] Implement per-panel confirmed save snapshots, same-key retry of uncertain saves, authoritative reconciliation and shared conflict resolution in `src/components/DataPanel/PanelController.tsx` and `src/services/panelSetupApi.ts`; prevent other save/delete operations on that panel in this client until resolution and preserve edits made while saving according to `Live Data Panel.current`, `Live Data Panel.persisted`, `Live Data Panel.revision`, `Live Data Panel.baseline` and `Live Data Panel.operationState` in `specs/004-multiple-panels/data-model.md`.
- [ ] T049 [US4] Restore all saved panel controllers independently in `src/app/ActivityScreen.tsx`, recovering pending journaled operations, distinguishing first use, load error and intentionally empty, and initializing nonpersisted selection/stacking per `Workspace.initialization`, `Workspace.selectedId` and `Workspace.stacking` in `specs/004-multiple-panels/data-model.md`.
- [ ] T050 [US4] Preserve independent local handle permission checks, source-recovery warnings and chart restoration in `src/components/DataPanel/PanelController.tsx` and `src/storage/activityFileHandles.ts`; never delete a handle shared by another panel.
- [ ] T051 [US4] Aggregate per-panel dirty state and title drafts into the existing close confirmation in `src/app/ActivityScreen.tsx`, preserving the first-use clean baseline and newly added dirty state.
- [ ] T052 [US4] Run the US4 backend, frontend and restart tests in `backend/tests/CyclingPerformanceAssistant.Api.Tests/PanelSetupPostgresTests.cs`, `tests/integration/panelSetupPersistence.test.tsx` and `tests/e2e/panelRestoration.spec.ts`.

**Checkpoint**: Multiple saved panels and legacy data restore independently; deletion of all
saved panels persists as an empty workspace.

## Phase 7: User Story 5 — Operate Panel Controls Accessibly (P2)

**Goal**: Make new selection, list, stacking and deletion flows usable by keyboard and assistive technology.

**Independent Test**: Use only the keyboard to select a listed panel, alter its stacking order,
open delete confirmation and cancel it; verify focus and panel identification.

### Tests

- [ ] T053 [P] [US5] Extend `tests/integration/accessibility.test.tsx` for menu keyboard navigation, distinct list/X names, conflict choices, deferring and reopening a conflict via Escape, modal focus containment and focus restoration.
- [ ] T054 [P] [US5] Add browser keyboard and measured contrast scenarios in `tests/e2e/panelAccessibility.spec.ts`, including focus fallback after deleting the invoking panel and conflict dialog layering and pointer accessibility with overlapping panels.

### Implementation

- [ ] T055 [US5] Complete keyboard navigation, enabled/disabled states and focus handling for the new actions in `src/components/AreaDataTitle.tsx` and `src/components/DropdownMenu.tsx`.
- [ ] T056 [US5] Implement modal focus containment, Escape, accessible labels and safe focus return/fallback in `src/components/DataPanel/PanelListDialog.tsx`, `src/components/DataPanel/DeletePanelDialog.tsx`, `src/components/DataPanel/ConflictResolutionDialog.tsx` and `src/app/ActivityScreen.tsx` per `Workspace.dialog` in `specs/004-multiple-panels/data-model.md`.
- [ ] T057 [US5] Ensure visible focus and selected-title contrast in `src/styles/theme.css` and distinct delete-control names in `src/components/DataPanel/DataPanel.tsx` per `specs/004-multiple-panels/contracts/workspace-ui.md`.
- [ ] T058 [US5] Run keyboard, assistive-technology semantics and contrast tests in `tests/integration/accessibility.test.tsx` and `tests/e2e/panelAccessibility.spec.ts`.

**Checkpoint**: All new management controls work by keyboard with distinguishable accessible
names and the specified contrast.

## Phase 8: Polish & Cross-Cutting Validation

- [ ] T059 [P] Update user-facing usage, privacy and limitations in `README.md` for multiple panels and the new menu; do not claim unmeasured performance guarantees.
- [ ] T060 [P] Extend `tests/e2e/privacy.spec.ts` to assert that multi-panel save and delete traffic excludes activity contents, derived observations, file handles and absolute paths.
- [ ] T061 Run `npm test`, `npm run build`, `dotnet test backend/CyclingPerformanceAssistant.sln` and `npm run test:e2e -- --workers=1` using the isolation and readiness instructions in `specs/004-multiple-panels/quickstart.md`; resolve feature-caused failures.
- [ ] T062 Execute the manual creation, layering, migration, deletion, recovery, privacy and accessibility scenarios in `specs/004-multiple-panels/quickstart.md`; document any unavailable validation rather than claiming success.

## Dependencies & Execution Order

### Phase dependencies

- Phase 1 → Phase 2 → US1. Foundation is required by all stories.
- US1 → US2 and US3: list/layering and deletion operate on created panel instances.
- US1 + foundation → US4; US3 is additionally required for US4's delete-all/restart criterion.
- US2 + US3 → US5, because the keyboard flow uses the list, layering and delete confirmation.
- All five stories → Phase 8. No story is presented as independent of its real prerequisites.

### Within each phase

- Write the listed tests before the corresponding implementation; confirm new behavior tests
  fail for the intended reason where the test harness permits.
- Database mapping/migration and contracts precede store, routes and client integration.
- Core state precedes UI integration; a test-run task depends on all implementation in its phase.
- Tasks touching the same file are sequential unless explicitly separated and coordinated.
- Never run parallel state-changing browser scenarios against a shared or production database.

### Parallel examples

- **Foundation**: T002, T003, T004, T005 and T006 touch distinct test files and can be
  authored concurrently before T007–T015.
- **US1**: T018, T019 and T020 can be authored concurrently; T021–T025 remain ordered.
- **US2**: T027, T028 and T029 can be authored concurrently before T030–T033.
- **US3**: T035, T036, T037 and T038 can be authored concurrently before T039–T043.
- **US4**: T045, T046 and T047 can be authored concurrently after US3 and before T048–T051.
- **US5**: T053 and T054 can be authored concurrently after US2 and US3, before T055–T057.
- **Polish**: T059 and T060 touch different files and can be authored concurrently after the
  story work. Validation T061–T062 follows both.

## Implementation Strategy

1. Establish the collection/migration and preserve the existing one-panel behavior first.
2. Deliver US1 as the smallest useful MVP and validate independently.
3. Add US2 and US3, then US4's complete persistence/restart behavior and US5 accessibility.
4. Run cross-cutting privacy, regression and isolated end-to-end validation. Measure real
   performance before setting numerical targets; no product-defined panel cap is introduced.
