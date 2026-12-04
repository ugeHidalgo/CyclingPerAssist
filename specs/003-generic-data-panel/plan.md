# Implementation Plan: Generic Data Panel

**Branch**: `003-generic-data-panel` | **Date**: 2026-12-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-generic-data-panel/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

Extend the existing Data Panel with a fixed horizontal and vertical field inventory, an accessible Axis Values dialog, and format-independent activity observations. The FIT adapter will expose selected predefined record fields, the chart will use the two selected identifiers, and the existing panel setup API/database will persist the axis identifiers without sending file contents or browser handles.

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: TypeScript 5.9 with React 19; C#/.NET ASP.NET Core

**Primary Dependencies**: Recharts 3, fit-file-parser 6, React Router 7, Vitest, Testing Library, Playwright, Entity Framework Core/PostgreSQL

**Storage**: PostgreSQL for panel setup metadata; browser-managed storage for opaque file handles

**Testing**: Vitest unit/integration tests, Playwright accessibility and end-to-end tests, C# API/PostgreSQL tests

**Target Platform**: Desktop and responsive browser application

**Project Type**: Browser frontend plus ASP.NET Core API

**Performance Goals**: No numeric target until representative FIT files are measured; preserve existing responsive refresh behavior

**Constraints**: Local activity processing, explicit units, missing values preserved as missing, no activity contents or absolute paths sent to the API

**Scale/Scope**: One default-user Data Panel; fixed axis inventory; FIT source support for this feature

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Pre-design gates

- **PASS — Local processing and privacy**: Axis parsing and chart refresh remain in the browser; only field identifiers and existing setup metadata are sent to PostgreSQL.
- **PASS — Data integrity**: The domain model carries typed values and unit metadata; missing values remain `null`; known FIT scaling/units are retained.
- **PASS — Missing telemetry**: Points missing either axis are omitted; no missing value becomes zero and gaps are not interpolated.
- **PASS — Test-first**: FIT field extraction and chart point projection require unit and integration coverage before implementation.
- **PASS — Format-independent model**: UI and chart consume generic field observations; format-specific FIT decoding remains behind the adapter.
- **PASS — Clear errors**: Import, unavailable-field, refresh and persistence failures remain actionable.
- **PASS — Simplicity**: Reuses the existing panel, setup, menu and loading patterns; no new account or integration is introduced.

## Project Structure

### Documentation (this feature)

```text
specs/003-generic-data-panel/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)
<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
src/
├── adapters/                    # FIT and future format-specific parsing
├── app/                         # Active screen orchestration
├── components/
│   └── DataPanel/               # Panel, options and Axis Values UI
├── domain/                      # Axis inventory, observations and panel setup
├── services/                    # Setup API
└── storage/                     # Browser-local file handles

tests/
├── e2e/
├── integration/
├── unit/
└── fixtures/

backend/
├── src/CyclingPerformanceAssistant.Api/
│   ├── Contracts/
│   ├── Data/
│   └── Migrations/
└── tests/CyclingPerformanceAssistant.Api.Tests/
```

**Structure Decision**: Extend the existing React frontend and ASP.NET/PostgreSQL backend. Keep format decoding in `src/adapters`, chart-neutral field data in `src/domain`, UI behavior in `src/components`, setup persistence in the existing API contracts/store, and feature documentation under `specs/003-generic-data-panel/`.

### Post-design Constitution Check

- **PASS — Local Processing**: Generic observations are built locally and setup API payloads exclude activity data.
- **PASS — Explicit Units**: Axis definitions and field values retain units or documented unit categories.
- **PASS — Missing Telemetry**: Domain and chart projection rules explicitly omit missing pairs and preserve gaps.
- **PASS — Test-First**: Plan includes fixture/adapter, projection, dialog, persistence, accessibility and API test work.
- **PASS — Format-Independent Model**: Chart and UI depend on generic field identifiers and observations.
- **PASS — Clear Errors**: Existing recovery paths are retained for import, unavailable-field, refresh and Save failures.
- **PASS — Simplicity**: No platform or account expansion is added beyond the existing application structure.

## Complexity Tracking

No constitution violations require justification. The design extends existing frontend, adapter, persistence and test structures without new project layers or external integrations.
