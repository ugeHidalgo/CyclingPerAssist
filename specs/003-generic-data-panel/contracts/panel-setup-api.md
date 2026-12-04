# Panel Setup API Contract Changes

## Existing endpoint

`GET /api/v1/panel-setup`

`PUT /api/v1/panel-setup`

## Metadata additions

The existing JSON setup metadata gains:

```json
{
  "horizontalDataField": "timestamp",
  "verticalDataField": "enhanced_speed"
}
```

Each field is `null` or a valid fixed Inventory identifier. Legacy setups may return both fields as `null`.

The existing `id`, `ownerId`, `title`, `x`, `y`, `width`, `height`, and `source` fields remain unchanged.

## Validation

- Horizontal identifiers must be `timestamp`, `time_from_course`, or `distance`.
- Vertical identifiers must belong exactly to the FR-010 fixed inventory.
- Excluded and unknown identifiers are rejected.
- A source may be saved with an axis pair that is currently unavailable in the source file.
- `source` must continue to contain only a filename and opaque handle identifier.
- Activity contents, absolute paths and observations are rejected or omitted by contract validation.

## Database mapping

Suggested columns:

- `horizontal_data_field` nullable text
- `vertical_data_field` nullable text

Both columns are nullable to support legacy records. Check constraints may validate identifier membership or may be enforced by application contract validation; the plan prefers application validation plus migration defaults for compatibility.
