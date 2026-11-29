# Quickstart: Data Panel Experience

This guide validates the Data Panel, local file-access boundary, setup API, PostgreSQL persistence,
and single-container packaging after implementation.

## Prerequisites

- Node.js 22.12 or later and npm.
- .NET 10 SDK.
- Docker with Docker Compose.
- A Chromium-based desktop browser with File System Access API support for persistent file
  restoration. Other browsers can use the regular file picker for the current session.
- Use only authorized, anonymized FIT fixtures documented in
  [`tests/fixtures/README.md`](../../tests/fixtures/README.md).

## Build, test, and run

From the repository root:

```sh
npm ci
npm test
npm run build
dotnet test backend/CyclingPerformanceAssistant.sln
docker compose config -q
docker compose up --build -d
docker compose ps
curl -f http://127.0.0.1:8080/health/ready
curl -f http://127.0.0.1:8080/
```

The Compose stack contains one application container under the service name `frontend`. Within
that container, Supervisor runs the ASP.NET Core `backend` process (which serves the API and
built frontend) and PostgreSQL 16. PostgreSQL's data directory is mounted on a named volume; the
database port is not published to the host. `docker compose ps` shows the Compose service;
`docker compose exec frontend supervisorctl status` shows the supervised processes. To stop the
app without deleting its setup:

```sh
docker compose down
```

Do not use `docker compose down -v` when validating persistence; that removes the named volume.

### US3 persistence implementation (T022-T034)

T022-T025 established failing tests before implementation. T026-T034 now provide PostgreSQL
migrations and atomic upserts, the same-origin metadata client, authorized local-handle restore,
confirmed Save, recovery and native close confirmation. No tests are skipped.

Run the scoped suites from the repository root:

```sh
dotnet test backend/tests/CyclingPerformanceAssistant.Api.Tests/CyclingPerformanceAssistant.Api.Tests.csproj \
  --filter "FullyQualifiedName~PanelSetupApiTests|FullyQualifiedName~PanelSetupPostgresTests"
npx vitest run tests/unit/panelSetupApi.test.ts tests/integration/panelSetupPersistence.test.tsx
npm run build
npx playwright test tests/e2e/privacy.spec.ts --project=chromium
npx playwright test tests/e2e/activity.spec.ts tests/e2e/privacy.spec.ts --project=chromium
```

The .NET tests use xUnit v2/VSTest and require Docker. Their fixture starts a separate
`postgres:16-bookworm` container on a random loopback port with a fresh database for each test.
It uses trust authentication only in that disposable test container, mounts no application
volume, and removes the test container at teardown. It does not modify the running stack's
database. API writes, SQL constraints, migration startup and locked concurrent upserts are
tested against the real database rather than EF's in-memory provider.

Frontend tests exercise the client methods `getPanelSetup()` and
`savePanelSetup(PanelSetup)` and the domain helper `isPanelSetupDirty(current, lastSaved)`.
Restore cases include granted, missing, denied, prompt-required,
unsupported, session-only and deleted-file sources; page load must never request permission.
Save tests cover confirmation, decline, failure/retry, metadata-only payloads and dirty-state
clearing after the committed response. Local storage failure keeps the valid chart and pending
handle in memory; Save retries storage before sending metadata. Identifier-generation failure
is also retryable, and an API failure does not discard an identifier already stored locally.
Save and error dialogs render outside the inert workspace and remain keyboard-operable.

Browser tests run against the existing Compose stack and inspect its logs. The privacy
gate allows only same-origin setup GET/PUT metadata and browser-local native file handles;
it rejects extra fields, raw/base64 activity bytes, telemetry, handle objects in requests,
absolute source paths, external requests and sensitive log output. All negative network
probes are intercepted without reaching an external server. The native-handle scenario
creates an authorized synthetic source in browser OPFS and removes it in cleanup.
It confirms Save and reloads to verify restoration through the real IndexedDB handle without
a permission prompt. Activity regressions explicitly use the session-only picker and mock an
absent setup so tests never overwrite or depend on the application database. Chromium also
checks both native `beforeunload` choices: cancel retains the dirty tab; confirm closes it.

Implementation validation on 2026-11-29:

| Check | Result | Reason |
| --- | --- | --- |
| TypeScript and production build | PASS | `npm run build`; Vite still reports a bundle larger than 500 kB. |
| API/PostgreSQL scoped suites | 46 passed, 0 skipped | Includes schema constraints, concurrent commits, database failures, readiness and Development OpenAPI. |
| Frontend unit/integration suite | 88 passed, 0 skipped | `npm test`, including local-handle and API failure/retry cases. |
| Activity/privacy Chromium suites | 28 passed, 0 skipped | Includes native handle Save/reload and native close cancel/confirm. |
| Compose configuration and rebuilt stack | PASS | `docker compose config -q`; container healthy; `/health/ready` and `/` return 200. |

The initial red baseline was 1/45 passing backend tests, 0/29 client/UI tests, and 3/4 privacy
scenarios. The results above validate T026-T034; Phase 6 tasks T035-T037 remain pending.
The OpenAPI document is exposed at `/openapi/v1.json` only in Development.

Title/source recovery follow-up: the scoped persistence UI suite passes 18 tests and the
privacy Chromium suite passes 5 tests, including saved-title retention, automatic chart restore
and permission recovery from an active user click. The production build and rebuilt stack pass.

## Acceptance scenarios

### Workspace menu scenario (T040)

Verify the "Area Data Title" panel above the Data Area is 30 CSS
pixels high including its border. It must have only a bottom border matching the Data Panels'
2-CSS-pixel inset-looking style, with no top or side borders. It contains a horizontal menu
with "Cycling Performance" followed by "View". Open each using the pointer and keyboard:
the first dropdown must contain only "About Cycling Performance Assistant", and the second only
"Data Area Grid". Both must match the Options menu's rounded corners, compact rows, and contained
focus highlight. About must open a modal popup with the application title, a brief description,
and the author name and email at the bottom. Verify the workspace is blocked, focus starts on
the icon-only X in the top-right corner (accessible name "Close") and stays inside with Tab/Shift+Tab.
Verify the X or Escape dismisses it and restores focus
to the Cycling Performance menu trigger without changing panel geometry or the grid state.
Data Area Grid starts unchecked: select it and verify a check mark appears when reopening the menu,
and a dot grid appears behind the panels with 50 px horizontal and vertical spacing.
Select it again to remove the check and grid. Verify keyboard activation works, panel geometry
does not change, and reloading starts with the grid disabled. Check panel movement, resizing,
clipping, and file-picker blocking still work, including blocking the new top panel.
Verify the large "Cycling Performance Assistant" heading is absent and there are no outer
workspace margins or padding. The top bar must span the viewport width, and the Data Area must
use the remaining space below the 30-pixel bar with a 2 px margin on all four sides, including after
viewport resizing.

### Other feature scenarios

1. **First use**: Open `http://127.0.0.1:8080/`. With no database row, verify one Data Panel at
   the default position and dimensions. Verify the API returns 404 for the unsaved setup and
   that opening the app does not create a row.
2. **Select and render**: Use the options menu and select an authorized FIT fixture. Verify the
   filename appears, the existing chart renders in the panel, and the source file stays in place.
   In a supported browser, verify the browser handle—not file contents—is stored in IndexedDB.
3. **Privacy boundary**: Inspect browser requests and API logs while loading an activity. Only
   panel setup fields, including filename and optional opaque handle UUID, may reach the API.
   Confirm that file bytes, telemetry, browser handle objects, and absolute paths are absent from
   requests, PostgreSQL rows, and application logs.
4. **Panel interactions**: Verify the 2 px inset-looking border is visible on all four sides
   in shades of the panel surface color, and that
   side edges and corners are resize targets. Test menu ordering, keyboard-operable
   file selection/title editing/confirmation, title truncation and 200-character limit, pointer
   movement, 200-by-200 minimum dimensions, clipping, and chart resizing.
   At small panel sizes, the chart area can be scrolled to keep its axes accessible.
   For an activity with missing-data warnings, check the warning icon between the options button
   and filename, and verify all messages appear on hover or keyboard focus and disappear when
   hover or focus ends. There should be no warning banner in the chart area.
   Verify the outer corners are slightly rounded with no external margins or gaps, the title and
   options surfaces match in very light gray, and their heights remain 25 px and 40 px after
   resizing. The title surface turns white while editing. Verify the options button shows only an
   icon, has no visible border until hovered, and retains visible keyboard focus.
   Choose "Open file picker": verify the application dims and becomes inert with a centered loading
   icon while the picker opens. Once the picker is open, verify the icon disappears while the
   overlay remains. Select a file or cancel and verify the overlay disappears and the application
   becomes interactive again.
   Verify no duplicate filename or chart title appears above the graph, while the Options Panel
   shows only the filename without a "Selected file" label and the chart has an accessible name.
   The speed line should have no point markers; missing-speed and recorded-pause gaps must remain
   unconnected.
   Verify the options icon sits close to the panel's left edge.
   Verify the options menu has slightly rounded corners and compact rows (minimum height 2.3125 rem,
   vertical padding 0.43125 rem). Navigate with arrow keys, Home and End; the focused option must
   have a darker background contained inside the row, without an outline outside the menu.
   Escape must close the menu and return focus to the options button. Check that focus and text
   remain visible with forced colors enabled.
5. **Confirmed and declined save**: Change geometry, title, and source. Decline Save and verify
   the database row is unchanged while the panel remains dirty and title editing ends. Confirm a
   later Save and verify the row and response match the saved values.
6. **Restart and restore**: Close all application tabs, restart the container with
   `docker compose restart`, then reopen the app. Verify setup fields survive. With a valid,
   previously granted browser permission, the handle restores the activity. Revoke permission,
   remove the local handle, or use a browser without persistent handles and verify the saved
   title and filename, unavailable warning, and blank chart. Reloading must keep the saved title
   visible even when the local source cannot be restored. If the local handle exists but the
   browser requires renewed permission, click "Reload activity" and allow read access; verify
   the graph loads without selecting the file again, changing metadata, or marking the setup
   dirty. Decline access and verify an actionable error and retry. No permission prompt should
   occur automatically during page load. If no handle exists, select the source again using
   the Options menu.
7. **Save failure and retry**: Use an API test double or database-failure test to make the setup
   write fail. Verify the previous database row is unchanged, current values remain visible and
   dirty, an actionable error is shown, and retry succeeds after the failure is removed.
8. **Concurrent saves**: In two browser contexts using the default owner, confirm saves with
   different values. Verify the last successfully committed write is returned on the next GET;
   no conflict prompt blocks it.
9. **Move with persistent data**: Create a PostgreSQL custom-format backup (`pg_dump -Fc`),
   restore it into a fresh application container with `pg_restore`, and verify the panel setup is
   available. The browser-local handle does not travel with the Docker volume; on a new browser
   profile or host, verify the saved filename is shown as unavailable until a source is selected
   again.
10. **Existing chart behavior**: Verify failed replacement imports preserve the prior valid chart
    and filename, using the existing fixture-based regression tests.

Run the browser suite against the running service with:

```sh
npx playwright install chromium
npm run test:e2e
```

See the [API contract](./contracts/panel-setup-api.yaml) and
[data model](./data-model.md) for request, response, persistence, and validation details.
