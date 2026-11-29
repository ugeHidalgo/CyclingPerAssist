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
   filename, unavailable warning, blank title, and blank chart.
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
