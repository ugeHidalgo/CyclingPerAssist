# Research: Multiple Data Panels

## Existing state and key decisions

### Per-panel state isolation

- **Decision**: Move panel-specific state and effects into independently keyed panel instances,
  coordinated by a workspace holding panel identities, selected identity and stacking order.
  Keep per-panel import request tokens, source/handle state, title editing, chart projection,
  warnings, save snapshots and async errors isolated. Aggregate dirty state for `beforeunload`.
  Async completions must not update a deleted panel or a newer request for that panel.
- **Rationale**: `src/app/ActivityScreen.tsx` currently owns one instance of each of these
  states and one request counter. Reusing them globally would mix sources, loading results and
  unsaved changes across panels.
- **Alternatives considered**: Duplicate the entire screen per panel (duplicates workspace
  menus, modals and unload handling); one shared activity/controller (violates independence).

### Collection persistence and identity

- **Decision**: Reuse the existing UUID row ID as each panel's stable identity, including legacy
  rows. Allocate an ID before first save so retries address the same panel. Replace the unique
  owner index with a non-unique owner lookup index; retain UUID primary-key uniqueness and
  owner-scoped operations for the existing default user. Use collection listing, ID-addressed
  save and delete endpoints, as defined in [the API contract](./contracts/panel-setups-api.md).
  Frontend and API changes ship together; replace the singleton API and its callers/tests
  rather than silently mapping an ambiguous singleton request to an arbitrary panel.
- **Rationale**: The current `panel_setups` UUID identifies the row, while its unique `owner_id`
  and owner-based upsert restrict storage to one setup. A stable identity is necessary for
  independent retries and deletes.
- **Alternatives considered**: Adding a second panel key duplicates existing identity; keeping
  the old singleton endpoint when multiple panels exist risks overwriting the wrong setup.

### First use, migration and intentional emptiness

- **Decision**: Add a persistent default-user workspace initialization marker. Migration
  preserves all existing setup rows and sets the marker for an existing legacy row; an empty
  legacy database remains uninitialized. Successful first save sets the marker atomically with
  the setup write; successful saved-panel deletion and the marker update share a transaction.
  No marker plus no saved rows uses the existing first-use default panel; an initialized
  workspace with zero rows opens empty. Failure to load the collection is an error, never a
  substitute for either state.
- **Rationale**: The current singleton GET returns 404 for both first use and an empty database.
  Row count alone cannot preserve first-use behavior while remembering deletion of the last
  saved panel. The marker must survive deletion and backend restart.
- **Alternatives considered**: Infer state from an empty collection (recreates deleted panels);
  browser-only tombstone (can disagree with the database or another browser); seed a row during
  load (changes existing first-use/save semantics).

### Source handles and privacy

- **Decision**: Continue storing only source filename and opaque handle UUID in setup metadata;
  actual handles stay in browser IndexedDB. Deletion never removes a source file. Do not remove
  a local handle as part of panel deletion, since another panel or saved snapshot can reference
  it; handle garbage collection is out of scope.
- **Rationale**: Existing `src/storage/activityFileHandles.ts` stores handles separately, and
  panels can share a source. Per-panel restoration must independently handle denied, missing,
  or unsupported handles.
- **Alternatives considered**: Persist file bytes or paths in the API (privacy violation);
  eagerly delete the handle (may break another panel).

### Geometry, layering and accessible interaction

- **Decision**: Compute new-panel coordinates using viewport and Data Area rectangles, then
  clamp each dimension independently per FR-005, including when only one dimension is too
  small. Keep the existing 200 px resize minimum and clipping. Maintain an ordered list of
  IDs for z-order; direct selection does not reorder; list selection and explicit front/back
  do. Start restored panels with no selection and deterministic ID order, not a restored
  user-adjusted order. Use session-stable numbered labels, a separate X control, and
  workspace-level modal presentation with focus containment and restoration.
- **Rationale**: `clampPanelPosition` currently resets *both* coordinates if either dimension
  is too small; it does not implement the new per-dimension rule. `AxisValuesDialog` already
  uses a portal. Existing menu and dialog keyboard patterns can be adapted.
- **Alternatives considered**: CSS-only automatic selection bring-to-front (contradicts FR-008);
  assigning unbounded z-index values without normalization (unnecessary growth); persisting
  stack or selection (contradicts clarification).

### Failed operations and uncertain outcomes

- **Decision**: Keep each panel and its last known saved snapshot until the server confirms
  deletion. A definite server-side rollback leaves both unchanged. For a lost response, the
  outcome is unknown: report it and retry the same operation with its original operation ID
  until the server confirms its result, then reconcile the authoritative setup. Persist an
  operation receipt atomically with every save/delete so delayed duplicate requests cannot
  mutate the panel again. Block both save and delete for that panel while either operation
  is pending or unresolved in that client; retrying the same operation is allowed. Record the
  operation key, precondition and exact metadata locally before sending it so the same operation
  can be resolved after a reload; report journal failures instead of sending unsafe mutations.
  Other panels remain usable.
- **Rationale**: A network failure can occur after a database commit; a client cannot guarantee
  that an unacknowledged remote delete rolled back. Distinguishing unknown from definite failure
  prevents false success or false assurances while honoring the failure-recovery intent.
- **Alternatives considered**: Remove locally before confirmation (data-loss risk); assume all
  transport failures roll back (incorrect for distributed requests); rely on a collection GET
  alone (an earlier request might still commit after the GET).

### Cross-client conflicts and deleted metadata

- **Decision**: Assign each saved setup an opaque revision. Require create-only preconditions
  for new IDs and the observed revision for updates and deletes; a successful delete leaves a
  minimal durable tombstone so delayed writes cannot reuse its ID. Version checks and mutations
  are atomic, and operation receipts are checked before evaluating replay preconditions.
  Receipts retain only identifiers, request fingerprint, status and successful-save revision,
  not setup snapshots. Treat fingerprints and identifiers as potentially sensitive, not anonymous.
- **Rationale**: Browser-local serialization alone cannot prevent another tab or browser from
  deleting a panel before a delayed save reaches the server. Replaying a full saved snapshot
  from a retained receipt would also preserve the deleted setup's metadata.
- **Conflict handling**: Once the terminal outcome and authoritative state are known, let the
  user keep local changes for an explicit later save, or accept server state after confirming
  any discard. If remotely deleted, keeping changes creates a new unsaved ID. Never retry a
  conflicted deletion automatically.
- **Alternatives considered**: A browser-only lock (does not coordinate separate browsers or
  delayed requests); retaining full response bodies (retains deleted setup metadata); repeated
  GET without a user decision (cannot resolve a persistent mismatch).

### Validation and performance

- **Decision**: Extend existing Vitest, API/PostgreSQL and Playwright suites with focused
  multi-panel isolation, migration, error, privacy, accessibility and geometry cases. Test exact
  300 × 200 creation, 200 × 200 minimum, per-axis clamping and 3:1 / 4.5:1 contrast. Preserve
  existing parser tests. Do not introduce a numeric panel or rendering-performance target
  without representative measurement.
- **Rationale**: The repository already has appropriate runners and the constitution explicitly
  prohibits guessed performance targets.
- **Alternatives considered**: An arbitrary panel cap or latency SLA (unsupported by evidence);
  only single-panel regression tests (cannot establish isolation or migration correctness).
