# Panel Setups API Contract

The frontend and backend are updated and deployed together. The existing singleton
`/api/v1/panel-setup` contract is replaced by this collection contract; its callers and tests
must be updated rather than mapping a singleton request to an arbitrary panel.

All operations are scoped to the existing `default` owner. JSON objects use the current strict
metadata validation and reject unknown fields. No endpoint receives activity bytes, derived
observations, browser file handles or absolute paths.

## Mutation identity and ordering

Each logical PUT or DELETE requires an `Idempotency-Key` header containing a newly generated
operation UUID. All retries of the same operation reuse the identical key, method, target and
body; a later, distinct operation uses a new UUID. Persist a receipt and any mutation in the
same transaction, with unique operation identity and concurrency control so only one matching
request can apply it. Record terminal no-mutation results such as DELETE `404` as well, so a
delayed duplicate cannot delete a setup created later. Replaying a terminal operation returns
its original status and result without mutating again; reuse of a key with a different request
returns `409` and does not mutate. Receipts must survive panel deletion and restart, including
delayed duplicates, and must not be discarded while a delayed retry could still arrive.

The client permits at most one save or deletion per panel, including while its outcome is
unknown. A retry of that same operation is permitted; other panels remain independently
operable. Before the request is sent, persist its operation key and exact request metadata in
a browser-local journal; recover unresolved operations after reload and clear their entries
only after resolution and authoritative reconciliation. Do not send a mutation if the journal
cannot be written, or allow unsafe mutations if it cannot be read. The journal must never
contain activity contents, derived observations, browser handles or absolute paths.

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

Create or update that ID only; return `200` and the complete committed panel object.
Setting the initialization marker and writing the setup are atomic. Validation retains the
current constraints: integer positions ≥ 0, integer dimensions ≥ 200 CSS px, title ≤ 200
characters, supported or null axis IDs, and a null source or a nonempty filename without a
path plus optional UUID handle ID. A source object with an empty filename is invalid even if
its handle ID is null; use `source: null` for no source. Reject malformed IDs or metadata with
`400`; do not mutate any setup. Client response validation applies the same source rule.

## `DELETE /api/v1/panel-setups/{id}`

Delete only the addressed saved setup; `204` confirms deletion, `404` reports an unknown ID.
Delete and initialization-marker update occur in one transaction. Other rows, activity files
and browser-local handles are untouched. A definite database failure returns the existing
problem response, normally `503`, without committing the operation.

For both writes, transport failure or loss of the response does not establish whether the
transaction committed. The UI keeps its current panel, reports the uncertain result, and
allows retrying the same operation with the same key. Once its outcome is established, reload
the authoritative setup before applying the result: a confirmed deletion removes the local
panel only when its absence is confirmed; a confirmed save updates only the saved baseline
when the authoritative setup matches the requested snapshot, without overwriting later edits.
If the authoritative state differs or the reload fails, retain current state, report the
conflict or uncertainty, and allow retrying resolution. Do not allow a new save or deletion on
that panel while the outcome or reconciliation remains unresolved. A rejection known not
to have committed preserves the previous saved setup and permits a new attempt.

## Migration and verification

Existing rows retain their UUID and every metadata value. Replace unique owner indexing with
an owner lookup index and backfill the initialization marker for existing rows; do not mark
an empty legacy database initialized. Tests must cover legacy upgrade, no-data first use,
independent saves and deletes, empty-after-restart, validation failures, atomic rollback,
and privacy boundaries.
