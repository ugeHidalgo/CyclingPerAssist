# Panel Setups API Contract

The frontend and backend are updated and deployed together. The existing singleton
`/api/v1/panel-setup` contract is replaced by this collection contract; its callers and tests
must be updated rather than mapping a singleton request to an arbitrary panel.

All operations are scoped to the existing `default` owner. JSON objects use the current strict
metadata validation and reject unknown fields. No endpoint receives activity bytes, derived
observations, browser file handles or absolute paths.

## Mutation identity and ordering

Each logical PUT or DELETE requires an `Idempotency-Key` header containing a newly generated
operation UUID. All retries of the same operation reuse the identical key, method, target,
conditional header and body; a later, distinct operation uses a new UUID. Persist a receipt and
any mutation in the same transaction, with unique operation identity and concurrency control so only one matching
request can apply it. Record terminal no-mutation results such as DELETE `404` as well, so a
delayed duplicate cannot delete a setup created later. A terminal version conflict is also
recorded. Replaying a terminal operation returns its original status and minimal result without
mutating again, before re-evaluating the current version; reuse of a key with a different request
returns `409` and does not mutate. Receipts survive panel deletion and restart, including
delayed duplicates, and must not be discarded while a delayed retry could still arrive.

Receipts store only operation and panel IDs, method, a cryptographic fingerprint of the complete
request, terminal status and, for a successful save, its resulting revision. Never store setup
snapshots, titles, filenames or raw request/response bodies in receipts. Fingerprints and IDs
are not anonymous and must be treated as potentially sensitive; a fingerprint can reveal
information through guessing. Deletion removes the setup metadata, while the minimal receipt
and deleted-ID marker remain for safe replay.

## Revision preconditions

Every saved panel has an opaque UUID revision. A first save requires `If-None-Match: *`; an
update or deletion requires `If-Match: "<revision>"` using the revision last observed by that
client. A successful save atomically writes a new revision. Version checking, writing or
deleting the row, recording the receipt and updating the initialization marker are atomic,
including when requests from independent tabs or browsers race over an absent ID. Missing, malformed or
inappropriate conditional headers are rejected with `400`.

An update or deletion with a stale revision returns terminal `412` without changing the setup.
An update of an absent panel also returns `412`; deletion of an absent panel returns terminal
`404`. Creation returns `412` if the ID already exists or has a deleted-ID marker. A successful
delete atomically removes the setup and creates a durable marker for that panel ID; IDs of
deleted saved panels are never reused. Deleting a never-existing ID does not create such a
marker, so a later valid creation can still succeed. This prevents a delayed first save or
update from recreating a panel deleted by another client.

The client permits at most one save or deletion per panel, including while its outcome is
unknown in that client. A retry of that same operation is permitted; other panels remain
independently operable. Other clients can start operations independently; preconditions prevent
stale mutations rather than imposing a cross-client lock. Before the request is sent, persist
its operation key, conditional header and exact request metadata in
a browser-local journal; recover unresolved operations after reload and clear their entries
only after resolution and authoritative reconciliation. Do not send a mutation if the journal
cannot be written, or allow unsafe mutations if it cannot be read. The journal must never
contain activity contents, derived observations, browser handles or absolute paths. Journal
entries are keyed by operation UUID so concurrent clients sharing browser storage cannot
overwrite each other's operations. An unresolved journal in another browser may temporarily
retain its local request metadata after server deletion until that browser resolves the
operation; server deletion cannot remotely clear that browser's storage.

A collection GET alone cannot establish that an earlier request will not commit later. A
definite rejection means the operation is known not to have committed; a transport error or
response that does not establish this is an unknown outcome. An HTTP error status alone,
including `503`, does not prove a rollback: if a delayed matching request might still commit,
the outcome remains unknown until the operation has a durable terminal result.

## `GET /api/v1/panel-setups`

Returns `200` with:

```json
{
  "initialized": true,
  "panels": [
    {
      "id": "eb31099b-1c01-4739-8414-371166d52a48",
      "ownerId": "default",
      "revision": "3025f311-04d9-4c5d-b58b-5daa1f82a074",
      "title": "Ride",
      "x": 20,
      "y": 30,
      "width": 300,
      "height": 200,
      "horizontalDataField": null,
      "verticalDataField": null,
      "source": null
    }
  ]
}
```

`initialized: false, panels: []` means first use; `initialized: true, panels: []`
means an intentionally empty workspace. Invalid responses or an impossible combination
(`false` with rows) are errors. An API/database failure is not an empty result.

## `PUT /api/v1/panel-setups/{id}`

The client uses a stable UUID allocated when the panel is created; retry the same ID. The
body is setup metadata without `id` or `ownerId`:

```json
{
  "title": "Ride",
  "x": 20,
  "y": 30,
  "width": 300,
  "height": 200,
  "horizontalDataField": null,
  "verticalDataField": null,
  "source": { "fileName": "ride.fit", "handleId": null }
}
```

Create or update that ID only; return `204` without a body and with the resulting UUID revision
in the `Panel-Revision` header, including on an idempotent replay. Retrieve the current setup through
collection GET after the operation is terminal; do not retain its snapshot in the receipt.
Setting the initialization marker and writing the setup are atomic. Validation retains the
current constraints: integer positions ≥ 0, integer dimensions ≥ 200 CSS px, title ≤ 200
characters, supported or null axis IDs, and a null source or a nonempty filename without a
path plus optional UUID handle ID. A source object with an empty filename is invalid even if
its handle ID is null; use `source: null` for no source. Reject malformed IDs or metadata with
`400`; do not mutate any setup. Client response validation applies the same source rule.

## `DELETE /api/v1/panel-setups/{id}`

Delete only the addressed saved setup; `204` confirms deletion, `404` reports an absent ID,
and `412` reports a stale revision on an existing row. Delete, deleted-ID marker creation,
receipt and initialization-marker update occur in one transaction. Other rows, activity files
and browser-local handles are untouched. A definite database failure returns the existing
problem response, normally `503`, without committing the operation.

For both writes, transport failure or loss of the response does not establish whether the
transaction committed. The UI keeps its current panel, reports the uncertain result, and
allows retrying the same operation with the same key. Once its outcome is established, reload
the authoritative setup before applying the result: a confirmed deletion removes the local
panel only when its absence is confirmed; a confirmed save updates only the saved baseline
when the authoritative revision matches the returned revision and its metadata matches the
requested snapshot, without overwriting later edits. If the reload fails, retain current state,
report the uncertainty and allow retrying the reload without a new mutation.

If a terminal result is a version conflict or a deletion reports `404`, or a terminal
operation's authoritative state differs, retain current state and present the choices in
[workspace-ui.md](./workspace-ui.md#conflict-resolution). A user decision resolves the
conflict; until then no new mutation may start for that panel in this client. A definite
non-conflict rejection preserves current changes and permits a new attempt after the operation
is resolved.

## Migration and verification

Existing rows retain their UUID and every metadata value and receive initial revisions. Replace
unique owner indexing with an owner lookup index and backfill the initialization marker for
existing rows; do not mark
an empty legacy database initialized. Tests must cover legacy upgrade, no-data first use,
independent saves and deletes, empty-after-restart, validation failures, atomic rollback,
and privacy boundaries.
