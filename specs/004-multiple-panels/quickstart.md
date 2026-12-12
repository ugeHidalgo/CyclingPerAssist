# Quickstart: Multiple Data Panels

This is a validation guide for the implemented feature, not a claim that the current branch
already implements it. See [the data model](./data-model.md) and
[API contract](./contracts/panel-setups-api.md) for precise invariants.

## Prerequisites and setup

- Node.js ≥ 22.12, npm, .NET 10 SDK, Docker and Docker
  Compose; dependencies already installed according to the repository README.
- Chromium installed for Playwright. Use only the authorized synthetic FIT fixtures in
  `tests/fixtures/`, never an unapproved personal activity.
- Use a **disposable isolated test database / Compose project**, not the existing application's
  persisted volume, for migration, empty-workspace and deletion tests. Back up any data that
  must be retained. Do not remove a shared or existing volume.

For example, after confirming that the project name is unused and port 8080 is free, start
an isolated Compose project with its own named database volume:

```sh
docker compose -p cpa-feature4-validation ps -a
docker compose -p cpa-feature4-validation up --build -d
docker compose -p cpa-feature4-validation ps
curl -f http://127.0.0.1:8080/health/ready
```

Open `http://127.0.0.1:8080/`. Do not stop or change an existing application just to free the
port without the owner's agreement. For a separately launched API, configure its connection
string to use an isolated database. To stop the isolated project when finished, run
`docker compose -p cpa-feature4-validation down` without `-v`, retaining its database volume.

## User-facing validation

1. On a never-initialized database, verify the existing default-panel behavior. Open **Data
   Panel → Add** twice: each new panel is empty, selected, frontmost and exactly 300 × 200 px.
   Verify viewport-centered placement and per-axis clamp/clipping in small Data Areas.
2. Load an authorized fixture into one panel, configure its axes, then edit, drag and resize
   another. Verify contents, chart, geometry, warning and dirty state stay independent;
   resize does not go below 200 × 200 px.
3. Arrange three overlapping panels. Click a covered panel's visible part: selection changes
   but order does not. Use Bring Front, Send Back and Data Panels selection; verify target and
   relative stacking, unchanged geometry and list entries for empty or duplicate titles.
   Create many overlapping panels, change their stacking order and open both the panel list
   and delete confirmation. Verify each dialog and its controls appear above every panel,
   accept pointer input and prevent interaction with the panels behind the backdrop.
4. Cancel a deletion, then confirm an unsaved panel's deletion. Save two panels independently;
   delete one and verify the other and its source file remain. Inject a definite backend delete
   rejection and a lost response: verify no premature local removal, actionable error, retry of
   the original operation and authoritative reconciliation before a new mutation. Test save
   while delete is pending and delete while save is pending, including delayed duplicate
   requests; neither operation may affect another panel or recreate/delete a later setup.
   Reload with an unresolved operation, including the first save of a new panel, and verify
   recovery reuses the original key and blocks conflicting mutations. An unreadable or
   unwritable operation journal must produce an error rather than permit an unsafe mutation.
5. Reopen after saving and verify each setup restores independently; deny or remove access to
   one local source and verify the other still works. Verify an existing legacy singleton
   migrates without losing fields. Delete all saved panels, reopen and verify the area stays
   empty; Add must still work. Selection and user-adjusted stacking are not restored.
6. With any panel dirty, try closing the application and verify the existing discard warning.
   Exercise menu, list and delete dialog using only keyboard; verify focus containment, Escape,
   focus restoration, distinct accessible names and no drag on X. Measure selected title text
   contrast ≥ 4.5:1 and selected/unselected backgrounds ≥ 3:1.
7. Inspect setup requests and responses: only allowed metadata and opaque handle IDs are
   transmitted; no activity content, derived observations, file handles or absolute paths.
   Verify a null source and a source with a valid filename are accepted, while a source object
   with an empty filename is rejected without changing the saved setup.
8. Open two independent application instances against the isolated database. Race saves from
   the same revision, then delay a save until after another instance deletes that panel.
   Verify stale operations do not overwrite or recreate it. In each conflict, exercise keeping
   local changes and accepting server state, including discard confirmation, a remotely deleted
   panel becoming a new unsaved ID, and a fresh delete confirmation.
9. After saving and deleting a panel, inspect the isolated database and operation replays.
   Verify no receipt or tombstone contains its title, filename, setup snapshot or raw request/
   response body; only the documented minimal identifiers, fingerprint, status and revision
   remain. Replaying the original save must not restore the deleted panel or return its setup.
   Verify each browser clears its own pending journal entry after resolving the operation and
   conflict; a disconnected browser's unresolved local entry cannot be cleared remotely.

## Automated validation

After implementation, run targeted existing and newly added tests first, then the relevant
regression suites:

```sh
npm test
npm run build
dotnet test backend/CyclingPerformanceAssistant.sln
npm run test:e2e -- --workers=1
```

Playwright targets the running app at port 8080. Backend tests launch their own disposable
PostgreSQL 16 container and unique test databases; Docker must be available to the test process.
Run state-changing browser tests serially against the isolated database unless each worker has
its own independently isolated application and database.
A separately launched API automatically migrates the database selected by its connection
string: verify that it points to an isolated database, not the normal application or shared
data. Migration, rollback, privacy and cross-panel scenarios must pass in the isolated
environment. Performance targets are intentionally not invented; record representative
measurements before proposing any numerical target.
