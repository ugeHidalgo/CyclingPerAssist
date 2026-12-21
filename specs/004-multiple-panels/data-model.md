# Data Model: Multiple Data Panels

## Workspace (session)

| Field | Meaning and invariants |
|-------|------------------------|
| panels | Collection of live panel instances keyed by stable UUID; no fixed product cap. |
| selectedId | One live panel ID or null. Deleting the selected panel sets it to null. |
| stacking | A permutation of live panel IDs, ordered back to front; no duplicates or missing IDs. |
| nextLabel | Monotonically assigned session number; labels remain unique and stable until the session ends, even after a deletion. |
| initialization | Loading, uninitialized, initialized or load-error; an error is not an empty workspace. |
| dialog | At most one workspace-blocking modal, with target identity and focus-return origin when applicable. |

Selection and stacking are session-only. On restoring saved panels, use a deterministic order
by UUID and start with no selection. A freshly added panel is selected and placed at the front.
Selecting directly changes only selection; selecting in the list also moves to front. Bring Front
and Send Back move the target to the respective end while preserving the relative order of all
other panels.

## Live Data Panel (session)

| Field | Meaning and invariants |
|-------|------------------------|
| id | UUID allocated at creation or taken from a saved setup; constant for panel lifetime. |
| label | Stable numbered session label, unique even if titles are blank or duplicated. |
| current | Current `PanelSetup`, including title, geometry, axes and source reference. |
| persisted | Whether the panel has a saved row; false for new panels and the first-use default. |
| baseline | Last successfully saved snapshot, null for a newly added panel or an unknown recovered baseline, or the initial clean baseline of the unsaved first-use default. An unknown baseline is treated as dirty. |
| revision | Last reconciled saved revision UUID, or null when no saved row is associated with the panel. |
| source | Panel-specific availability and local file handle state. |
| activity | Panel-specific parsed generic activity. |
| chart | Panel-specific projection and axis selection state. |
| warnings | Panel-specific diagnostics. |
| operationState | Panel-specific loading, saving, deletion, request generation and errors; at most one save or deletion is pending or unresolved per panel. |

Newly added panels start dirty (`baseline` null), with empty title, no source, no axis
selections and no chart. The existing first-use default panel is retained when the workspace
has never been initialized; it has no saved row, but starts clean against its initial baseline.
Dirty comparison includes title, geometry, axes and source; editable title drafts must be
included. The unload guard is active if any panel is dirty.

Creation geometry is 300 × 200 CSS px. Convert the viewport center to Data Area coordinates;
per axis, clamp to `[0, area size − panel size]` if the panel fits in that dimension, otherwise
use zero and clip overflow. Apply integer rounding consistently with persisted pixel values.
Resize minimum is 200 × 200 CSS px. Existing drag, resize and chart adaptation remain intact.

## Saved Panel Setup (PostgreSQL)

Retain the existing `panel_setups` UUID primary key as `id`. Remove the unique-owner
constraint and use owner-scoped lookups. The following field names describe the API/domain
shape; existing database columns may use different names.

| Field | Meaning and invariants |
|-------|------------------------|
| id | Stable UUID primary key; preserve the legacy row identity. |
| ownerId | Existing default user, `"default"`; operations are owner-scoped. |
| revision | Opaque UUID revision; generated on migration and changed on each successful save. |
| title | String of at most 200 characters. |
| x | Nonnegative integer horizontal position in CSS px. |
| y | Nonnegative integer vertical position in CSS px. |
| width | Integer width of at least 200 CSS px. |
| height | Integer height of at least 200 CSS px. |
| horizontalDataField | Supported horizontal axis identifier or null. |
| verticalDataField | Supported vertical axis identifier or null. |
| source | Null, or a nonempty filename without a path and an optional opaque handle UUID; a handle ID requires a filename. An empty filename is invalid even when the handle ID is null. |

Preserve legacy values and null axes across migration. Metadata excludes activity bytes,
observations, browser file handles and absolute paths.

There may be zero or more saved setups per default user. A confirmed save affects only the
identified panel. A successful save returns only its revision; the authoritative snapshot is
read separately. Changes made after the requested snapshot remain in `current` and remain dirty.

## Deleted Panel Tombstone

A successful deletion removes all saved setup metadata and atomically creates a durable marker
which prevents reuse of the deleted UUID. Do not create a marker for a DELETE of an ID that
never existed. Tombstones exclude titles, filenames, setup snapshots and activity data.

| Field | Meaning and invariants |
|-------|------------------------|
| panelId | UUID of a deleted saved panel; unique and permanently unavailable for creation. |
| ownerId | Existing default user, `"default"`; identifies the owner without retaining setup metadata. |

## Persisted Workspace Initialization

Persist one marker for the existing default user when a setup has been saved or a saved
setup deleted. Migration inserts a marker only where a legacy setup exists. The marker is
updated atomically with a successful setup write or deletion and remains after the last row
is deleted.

| Field | Meaning and invariants |
|-------|------------------------|
| ownerId | Existing default user, `"default"`; one marker at most per owner. |
| marker | Marker presence indicates an initialized workspace; absence indicates no initialization. |

| Marker | Saved rows | Startup |
|--------|------------|---------|
| absent | none | Existing first-use default panel. |
| present | one or more | Restore all saved panels independently. |
| present | none | Empty Data Area; Add remains available. |
| absent | one or more | Invalid state; surface an error rather than silently discarding data. |

## Mutation Receipt

Each save or deletion uses a stable operation UUID and a durable receipt recording its method,
panel ID, request identity and terminal result, including a delete of an unknown panel. Receipt
creation and any corresponding mutation commit atomically. Concurrent or delayed repetitions
of the same operation return the recorded result without applying the mutation again; reusing
an operation UUID with a different request is rejected. Receipts survive panel deletion and
application restart so a delayed save cannot recreate a deleted panel. Receipt retention and
storage must not include activity data, browser file handles or absolute paths.

| Field | Meaning and invariants |
|-------|------------------------|
| operationId | Stable UUID, unique for each logical mutation; retries reuse it. |
| panelId | Stable UUID of the target panel; retained after panel deletion. |
| method | Save or delete; part of the operation's request identity. |
| requestFingerprint | Cryptographic fingerprint of the complete request, including method, target, precondition and metadata; reject a reused operation ID with different identity. It is potentially sensitive, not anonymous. |
| terminalResult | Terminal status and successful-save revision only, including no-mutation not-found or conflict results; persisted atomically with any mutation and never containing setup metadata or raw bodies. |

## Pending Mutation (browser-local)

Before sending a save or deletion, persist the operation identity and request locally; clear
it only after its terminal result and authoritative state are reconciled. On reload, recover
and resolve pending operations before allowing conflicting mutations of their panels. Keep
enough metadata to recover a newly saved panel if no saved row is visible yet. If the journal
cannot be read or written, report the error and do not send or permit unsafe mutations.
Journal entries exclude activity bytes, observations, browser file handles and absolute paths.

| Field | Meaning and invariants |
|-------|------------------------|
| operationId | Stable UUID identical to the server operation key for every retry. |
| panelId | Stable target panel UUID, including for a panel without a saved row. |
| method | Save or delete; unchanged across retries. |
| precondition | Original revision precondition or create-only condition; unchanged across retries. |
| request | Exact original request metadata for replay; no activity contents, observations, browser handles or absolute paths. |
| localSnapshot | Optional metadata-only local state captured for DELETE recovery; never sent in the DELETE request. |
| localBaseline | Optional metadata-only confirmed baseline for DELETE recovery, used to retain the unsaved-changes warning; an absent baseline is treated as dirty. |

## State transitions and isolation

1. **Add**: allocate ID and label; insert empty, dirty panel; select and bring to front.
2. **Edit/move/resize/load**: change only the target's current state; source refresh failures
   preserve its previous successful state and do not affect other panels.
3. **Save**: capture target snapshot, confirm, then write by ID with a stable operation ID and
   the last observed revision, or the create-only condition for a new panel.
   On success update only that panel's confirmed snapshot; on definite rejection keep current
   and prior snapshot. If the outcome is unknown, report uncertainty and resolve the same
   operation before reconciling. Block other saves and deletions for that panel until resolved.
4. **Delete**: ask for confirmation, including unsaved-change warning. A panel without a saved
   row is removed locally. For a saved panel, remove it only after confirmed server deletion;
   a definite failure retains current and saved state. A lost response requires resolving the
   same operation before reconciliation. Block other saves and deletions for that panel until
   resolved. Use the last observed revision and create a tombstone atomically with deletion.
   Never delete source files or browser handles; cancel or ignore late completions
   for a deleted panel. Remove the ID from stacking and clear selection only if it was selected.
5. **Restart**: discard unsaved changes according to existing close confirmation; use the
   persisted marker and saved records to restore. Recover journaled operations and their
   request snapshots before permitting conflicting mutations, including when a pending save
   has no saved row yet. Restore sources independently under existing permission and error
   rules.
6. **Conflict**: once the operation is terminal and the authoritative state is available, offer
   the choices in [workspace-ui.md](./contracts/workspace-ui.md#conflict-resolution). Keep
   local changes until the user chooses; accepting a remote deletion removes the panel only
   after any required discard confirmation. Keeping a remotely deleted panel replaces it with
   a new, unsaved panel with a new UUID and session label while preserving its local
   configuration. A later delete requires a new confirmation and precondition.
