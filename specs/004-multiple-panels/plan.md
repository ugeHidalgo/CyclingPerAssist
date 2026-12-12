# Implementation Plan: Multiple Data Panels

**Branch**: `Spec-4-Multiple-panels-definitions` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-multiple-panels/spec.md`

## Summary

Extend the existing single Data Panel into an independently configurable collection. Manage
selection and stacking in the workspace; isolate each panel's activity, chart, geometry,
dirty state and asynchronous operations; and persist each confirmed setup by stable identity.
Serialize each panel's saves and deletions within a client; use revision preconditions,
deleted-ID markers, minimal durable mutation receipts and a browser-local pending-operation
journal to handle cross-client races and lost responses, including after reload. Provide
explicit conflict resolution that preserves local changes until the user chooses. Migrate
existing setups without loss, distinguish first use from an intentionally emptied workspace,
and expose accessible management and deletion controls.

The clarification that clicking a panel does not bring it forward was applied as the
recommended default while the user was unavailable; the other recorded clarifications were
answered by the user. The active Git branch is the one above; the setup script's
`004-multiple-panels` is the feature identifier, not the Git branch.

## Technical Context

**Language/Version**: TypeScript 5.9, React 19; C# / ASP.NET Core on .NET 10

**Primary Dependencies**: Vite, React Router, Recharts, fit-file-parser, Entity Framework Core,
PostgreSQL; existing menu, dialog and geometry components

**Storage**: Existing PostgreSQL panel metadata; browser IndexedDB for opaque local file handles

**Testing**: Vitest / Testing Library, Playwright Chromium, .NET API and PostgreSQL tests

**Target Platform**: Browser frontend with locally hosted ASP.NET Core API and PostgreSQL;
desktop and responsive layouts

**Project Type**: Browser application and API

**Performance Goals**: No guessed load or render target. Measure representative activity files
on the intended environment before setting a numeric target; do not impose an arbitrary panel cap.

**Constraints**: Local activity parsing; setup metadata excludes activity content, derived
observations, browser handles and absolute paths. Keep 200 × 200 px minimum, existing modal
accessibility and recoverable errors. Session selection and stacking are not persisted.

**Scale/Scope**: Single default user; multiple independent generic Data Panels; no fixed
product-defined maximum or new panel type.

## Constitution Check

### Pre-design gates

- **PASS — Local processing and privacy**: Only approved per-panel metadata and opaque handle
  IDs travel to the existing API. Files, handles and chart observations remain local.
- **PASS — Data integrity and units**: No file is modified or deleted; current axis units and
  data model remain unchanged.
- **PASS — Missing/corrupt telemetry**: Retain current per-panel warnings and missing-value
  handling; no interpolation or zero substitution.
- **PASS — Test-first parsing/calculation**: No parser or calculation changes planned. If
  unexpectedly required, add representative tests first.
- **PASS — Format independence**: Each chart continues consuming the existing generic domain
  model; FIT-specific parsing stays in the adapter.
- **PASS — Clear errors**: Preserve and isolate import, restoration, save and deletion errors;
  never treat an unknown network outcome as a confirmed failure or success.
- **PASS — Simplicity and measurable performance**: Reuse the existing application and
  database. No accounts, integrations, new platform or invented numerical performance target.

## Project Structure

### Documentation (this feature)

```text
specs/004-multiple-panels/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── panel-setups-api.md
│   └── workspace-ui.md
└── tasks.md             # Created later by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── app/ActivityScreen.tsx              # Workspace orchestration
├── components/AreaDataTitle.tsx        # Workspace menu
├── components/DataPanel/               # Panel interactions and dialogs
├── components/DropdownMenu.tsx         # Existing keyboard menu
├── domain/panelSetup.ts                # Setup and geometry rules
├── services/panelSetupApi.ts           # Setup API client
├── storage/activityFileHandles.ts      # Browser-local source references
└── styles/theme.css
backend/src/CyclingPerformanceAssistant.Api/
├── Contracts/
├── Data/
├── Migrations/
└── Program.cs
backend/tests/CyclingPerformanceAssistant.Api.Tests/
tests/{unit,integration,e2e}/
```

**Structure Decision**: Extend existing frontend, API, database and test locations. Extract
panel-scoped state from `ActivityScreen` into a keyed panel controller/component as needed;
keep workspace-wide modal and selection coordination separate. Do not copy the existing
single-panel state into unkeyed globals.

### Implementation sequence and validation gates

1. Establish collection identity, per-panel state and migration/API contracts. Preserve legacy
   row IDs and all metadata, and distinguish untouched installs from intentionally empty
   workspaces. Cover migration, validation and transaction failure with API/PostgreSQL tests.
2. Refactor the frontend to isolate panel lifecycle, activity loading, chart projection,
   pending handles, save snapshots and async cancellation by panel identity. Keep existing
   source recovery and preserve dirty changes while operations are pending.
3. Implement creation, geometry, selection, panel list, stacking and safe deletion. Keep
   dialogs above every panel, prevent X from starting a drag, and preserve keyboard focus.
4. Integrate independent save/restore, unload guard and errors. Test multiple panels,
   unavailable sources, shared activity sources, two-client revision conflicts, delete retry
   and empty workspace across restart.
5. Run targeted frontend/API tests, production build and relevant Playwright scenarios;
   verify privacy payloads, keyboard operation and exact contrast requirements.

Detailed decisions, data invariants and endpoint/UI behavior are in [research.md](./research.md),
[data-model.md](./data-model.md), and [contracts/](./contracts/).

### Post-design Constitution Check

- **PASS — Privacy and integrity**: Contracts and mutation receipts only store approved metadata,
  keep file handles local and never remove activity files; deletion is scoped to one saved setup.
- **PASS — Telemetry and format model**: Existing parsing, generic observations, units and
  missing-data rules remain unchanged and independently scoped to each panel.
- **PASS — Test-first and clear errors**: Existing parser rules are unchanged; migration,
  failure, retry, privacy and per-panel isolation are explicit validation gates.
- **PASS — Simplicity and performance**: One existing backend and storage stack; the workspace
  marker is necessary to distinguish first use from deletion of every saved panel. Numeric
  performance targets remain deferred until representative measurements exist.

## Complexity Tracking

No constitution violations. The workspace initialization marker and per-panel identity
preserve first-use semantics and independent persistence; minimal durable mutation receipts,
deleted-ID markers, version checks and a local pending-operation journal allow safe resolution
after concurrent edits, uncertain responses or reloads without retaining deleted setup copies.
