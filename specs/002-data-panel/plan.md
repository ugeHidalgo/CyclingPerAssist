# Implementation Plan: Data Panel Experience

**Branch**: `Defining-specs-for-data-panel-desgin` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-data-panel/spec.md`

## Summary

Wrap the existing FIT activity chart in one movable and resizable Data Panel. Keep activity
file access and parsing in the React client, persist only panel setup metadata through a local
ASP.NET Core API, and store that setup in PostgreSQL 16. The API and database run as separate
processes in the same Docker container, with PostgreSQL data on a named volume.

The browser cannot expose an absolute filesystem path. The specification now uses an opaque
source-handle identifier and filename in the API setup, with the actual browser file handle in
IndexedDB. Automatic source restoration is conditional on the handle and browser permission
remaining available.

## Technical Context

**Language/Version**: Existing frontend: TypeScript, React 19, Node.js 24 build image. Backend:
C# / .NET 10 LTS (`net10.0`), ASP.NET Core 10.

**Primary Dependencies**: Existing Vite, React Router, FIT parser, and Recharts. Backend:
Entity Framework Core 10 and Npgsql EF Core provider 10.x. Browser file restoration uses the
File System Access API and IndexedDB where supported.

**Storage**: PostgreSQL 16 stores one panel setup per owner. A Docker named volume holds
`PGDATA`. The browser stores only the `FileSystemFileHandle` in IndexedDB; the API stores its
opaque UUID and the filename, never file contents, telemetry, or an absolute path.

**Testing**: Existing Vitest, Testing Library, and Playwright Chromium suites; xUnit tests for
the .NET API; PostgreSQL 16 integration tests against a real database container; migration
validation against an empty database; browser tests for file-handle persistence, permissions,
layout, save/retry, and privacy.

**Target Platform**: Local application served on `http://localhost:8080` by Docker Compose.
Persistent file restoration requires a browser implementing the File System Access API
(Chromium-based desktop browsers); ordinary file selection remains available as a session-only
fallback elsewhere. The API is same-origin and bound to loopback; PostgreSQL is not published
to the host.

**Project Type**: Local full-stack web application: React single-page application, C# Web API,
and PostgreSQL packaged in one application container.

**Performance Goals**: No numeric performance target is specified. Reuse the current chart and
measure layout/rendering with representative FIT fixtures; do not introduce a guessed threshold.

**Constraints**: Exactly one panel and one default owner in v1; no login. The browser reads and
parses activity bytes locally. Only setup metadata crosses the API boundary. Persist geometry
in CSS pixels with 200-by-200 minimum dimensions. A missing or unauthorized local handle must
show the specified unavailable state. The API and PostgreSQL must share one container as
specified in the design input; persist database files outside the container writable layer.

**Scale/Scope**: One saved setup per owner, one default owner in v1, one chart using the existing
activity domain model. No additional panel types, chart types, activity formats, or account
system.

## Constitution Check

*GATE: Pass before research and after Phase 1 design.*

| Principle | Design and validation |
| --- | --- |
| Local processing and privacy | Read and parse through the existing browser FIT adapter. Store handles only in browser IndexedDB; send only setup fields and an opaque handle UUID to the same-origin API. Bind the service to loopback and verify that neither file bytes nor telemetry appear in requests, database rows, or logs. |
| Data integrity and explicit units | Reuse the existing activity model and chart without changing measurements or unit conversions. Persist only panel geometry and source identity metadata. |
| Missing and corrupt telemetry | Keep the current FIT parsing and validation rules. A failed replacement retains the last valid chart; a missing or unauthorized startup handle shows the specified warning and blank chart. |
| Test-first parsing and calculations | No new parsing or calculation behavior is planned. Add focused tests before changing import-state behavior or chart sizing; keep existing parser and calculation suites green. |
| Format-independent domain model | The panel consumes the existing format-independent activity model; it does not depend on FIT parser output directly. |
| Clear errors | Surface API, database, IndexedDB, file-permission, and save failures explicitly. Failed saves retain the unsaved UI state and do not replace the previously committed setup. |
| Simplicity and measurable performance | One panel, one default owner, one setup row, and no new account or integration flows. The database is explicitly required by this feature. No performance threshold is invented. |

**Pre-research result**: PASS. **Post-design result**: PASS. The single-container multi-process
layout is non-idiomatic Docker packaging but is an explicit design requirement; mitigate it with
a supervisor, readiness checks, graceful shutdown, and an external named volume.

## Project Structure

### Documentation (this feature)

```text
specs/002-data-panel/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── panel-setup-api.yaml
├── checklists/
│   └── requirements.md
└── tasks.md              # Future /speckit-tasks output
```

### Source Code (repository root)

Implementation paths:

```text
src/
├── app/
│   └── ActivityScreen.tsx
├── components/
│   ├── DataPanel/
│   ├── AreaDataTitle.tsx
│   ├── AboutDialog.tsx
│   ├── DropdownMenu.tsx
│   ├── SaveConfirmation.tsx
│   ├── SpeedChart.tsx
│   └── ImportError.tsx
├── domain/
│   ├── activity.ts
│   ├── importState.ts
│   └── panelSetup.ts
├── services/
│   └── panelSetupApi.ts
└── storage/
    └── activityFileHandles.ts

backend/
├── CyclingPerformanceAssistant.sln
├── src/
│   └── CyclingPerformanceAssistant.Api/
│       ├── Contracts/
│       ├── Data/
│       ├── Migrations/
│       ├── Middleware/
│       └── Program.cs
└── tests/
    └── CyclingPerformanceAssistant.Api.Tests/

tests/
├── unit/
├── integration/
└── e2e/

Dockerfile
compose.yaml
```

**Structure Decision**: Keep the existing root-level React/Vite project and its established
`src/` and `tests/` locations. Add a single ASP.NET Core API project rather than splitting this
small persistence feature into multiple backend libraries or adding a repository abstraction.
The API serves the built SPA and `/api` endpoints from the same origin, replacing the current
Nginx-only final image and avoiding a third long-running process. Reuse `ActivityScreen`,
`SpeedChart`, the current parser, and their domain types; add only panel, setup API, and local
handle-storage modules. The development Vite server proxies `/api` to the local API; production
uses same-origin requests and does not require CORS.

Build the SPA and API in multi-stage build stages. The runtime image contains PostgreSQL 16,
the ASP.NET Core runtime, and a lightweight process supervisor. The Compose file defines one
application service named `frontend` and one named volume mounted at PostgreSQL's data directory.
Supervisor runs the PostgreSQL process and the ASP.NET Core process named `backend`; the latter
serves both the API and the built SPA. Supervisor starts PostgreSQL, waits for `pg_isready`,
applies the EF migration, and starts Kestrel; its readiness check covers both backend and
database. On shutdown it stops Kestrel and PostgreSQL gracefully. Publish only the API port on
`127.0.0.1:8080`; do not expose the database port.

## Validation Strategy

- **T022-T025 test-first US3 coverage**: Run API and database tests through
  `WebApplicationFactory<Program>` with a public partial entry point as the only production
  test seam. `PanelSetupTestHost` starts a dedicated PostgreSQL 16 Docker container on a random
  loopback port, creates a fresh database per test, and removes only its own container at teardown.
  Never use or reset the application database. Test schema migrations and constraints through
  real SQL, and use a row lock plus a waiting-writer check for deterministic commit ordering.
  Client tests specify `getPanelSetup()` and `savePanelSetup(PanelSetup)`, mapping API JSON to
  domain CSS-pixel fields plus the server-assigned ID/owner. Dirty comparison uses
  `isPanelSetupDirty(current, lastSaved)`. Tests were authored before implementation without
  placeholders or skips. UI tests mock only network responses, file-handle access, and chart parsing.
  Privacy tests inspect real browser requests, IndexedDB records, browser console and Compose
  logs. Their positive/negative probes intercept all synthetic requests, including the external
  probe, so no fixture data leaves the device. The native-handle scenario seeds an authorized
  synthetic source in OPFS and removes it afterward; the application must store only its handle
  in IndexedDB, not its bytes. T026-T034 now implement these behaviors: startup migrations,
  parameterized atomic PostgreSQL upserts, sanitized ProblemDetails, metadata-only requests,
  already-authorized handle restore, confirmed Save and native dirty-state close protection.
  Preserve the saved title even when the source is unavailable. When a stored handle supports
  renewed permission, offer "Reload activity"; request access immediately from its click before
  asynchronous reads. Share saved-file parsing between startup and explicit recovery. Recovery
  does not write setup metadata or change dirty state, and denial/read failure remains retryable.
  Failed local storage retains a pending handle and retries before PUT; failed API writes retain
  current metadata and the prior committed baseline. Save/error dialogs sit outside the inert
  workspace. Chromium covers Save/reload through real IndexedDB and native close cancel/confirm.
  Scoped implementation validation passes 46 backend, 88 frontend and 28 browser tests; see
  `quickstart.md`. Phase 6 additionally records full-suite results, a synthetic isolated
  backup/restore and container-recreation check, and measured representative chart observations.
- **T040 workspace rearrangement**: Use `AreaDataTitle` above the Data Area and share dropdown
  rendering and keyboard navigation with the Options menu through `DropdownMenu`. The top panel is
  30 CSS pixels high including its border, with only a bottom border matching the Data Panels'
  2-CSS-pixel inset-looking style (no top or side borders), and horizontal
  "Cycling Performance" and "View" entries. Reuse the existing Options menu styling and keyboard
  patterns for their dropdowns, containing only "About Cycling Performance Assistant" and
  "Data Area Grid" respectively. Render `AboutDialog` outside the inert workspace, with the
  application title, a brief description, and the author name and email in its bottom footer.
  Use an icon-only X close control in the top-right corner, with accessible name "Close".
  Follow the existing import dialog's focus handling: focus the X, contain Tab navigation,
  support Escape, and restore focus to the menu trigger on dismissal. Use neutral surface styling.
  Store grid visibility
  in `ActivityScreen`, initially disabled and without persistence. Use a checked menu item and a
  radial-gradient background repeated every 50 CSS pixels in both axes behind the Data Panels.
  Validate keyboard/pointer toggling, the visible check mark, grid spacing, and unchanged panel geometry.
  Validate the 30-pixel total height,
  bottom-only border, menu order, exact labels,
  dropdown contents, and keyboard access with focused integration/browser tests, while retaining
  panel geometry, clipping, and whole-screen file-picker blocking.
  Remove the large application heading and outer workspace margins/padding. The top bar fills
  the viewport width; the Data Area fills the remaining space below the 30-pixel bar with a
  2-CSS-pixel margin on all four sides. Validate the margin and resizing without reserved heading space.
- Keep the existing FIT parser, activity domain model, and import error behavior as regression
  boundaries. Add focused panel and file-handle-store tests before changing import state.
- Test title limits, geometry clamping/clipping, the 2-CSS-pixel inset panel-colored border and side/corner resize targets, including disabled resizing while the panel is clipped,
  chart resizing, menu order, keyboard flows, dirty-state comparison, cancelled/failed saves,
  unavailable sources, and prior-chart retention with Vitest and Testing Library.
- Verify the options menu's rounded corners, compact option sizing, and darker focused-option
  background in Chromium. Check keyboard navigation and focus restoration, text contrast, and
  visible focus in forced-colors mode without an outline extending beyond the menu.
- Exercise the API and EF migrations against real PostgreSQL 16, including an empty database,
  first-save creation, update, validation errors, database failure, and concurrent upserts.
- Extend the current Playwright privacy tests: permit same-origin setup `GET`/`PUT` containing
  only layout/title/filename/opaque handle metadata; permit the browser-local handle record in
  IndexedDB; continue to reject file bytes, telemetry, browser handle objects, absolute paths,
  third-party requests, and sensitive log output.
- Use Chromium browser scenarios to check file selection, stored-handle restoration when
  permission is already valid, the unavailable fallback when permission is absent, and the
  standard picker fallback where persistent handles are unsupported.
- Make the current fixed-height chart fill the Data Panel's remaining chart area. Validate
  resize behavior at the minimum panel dimensions and at a viewport smaller than the panel.
- Use the browser's native `beforeunload` confirmation for close attempts with unsaved changes;
  verify confirm and cancel behavior without depending on custom browser dialog text.
- Validate persistence across container recreation without deleting the named volume, and
  validate portability with a `pg_dump -Fc` / `pg_restore` round trip. A moved database does not
  transfer the browser profile's local file handle.

**Complexity Tracking**: No constitution violations. The API and database are explicit feature
requirements. Co-locating PostgreSQL and the API is an intentional exception to Docker's
one-service-per-container guidance; a process supervisor, health checks, a named volume, and a
documented `pg_dump`/`pg_restore` move procedure address its lifecycle and portability risks.
The container image alone does not include the named volume's data.
