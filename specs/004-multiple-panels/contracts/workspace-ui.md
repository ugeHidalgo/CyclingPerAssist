# Workspace UI Contract

## Menu and creation

The menu bar order is **Cycling Performance**, **Data Panel**, **View**. The Data Panel menu
contains **Add**, **Data Panels**, **Bring Front**, **Send Back**, in that order. The last two
are disabled when selection is null. Menu controls retain keyboard navigation, accessible
names and visible focus.

Add creates exactly one selected, frontmost, empty panel at 300 × 200 CSS px. Center it on the
application viewport in Data Area coordinates when it fits at that point; otherwise apply
the per-dimension rule in [data-model.md](../data-model.md). Existing panels do not move.

## Selection, list and layering

- Selecting a visible panel directly selects it without changing stacking order or interrupting
  its controls. An already selected panel may still be covered by another.
- The selected title background is darker than unselected backgrounds, with ≥ 3:1 contrast
  between them; its light title text has ≥ 4.5:1 contrast against that background.
- Data Panels opens a modal listing every live panel, including unsaved and fully obscured
  panels. Each entry has a stable, distinct numbered session label and the title if present.
  Selecting an entry closes the modal, selects and brings that panel above all others without
  moving it. Cancelling leaves selection and stacking unchanged. The empty list has a message
  and a dismissal control.
- Bring Front and Send Back place the selected panel respectively above and below all others,
  preserving geometry, contents and the relative order of other panels.

## Deletion

Every panel has an upper-right icon-only X whose accessible name includes the panel's session
label and deletion action. Activating it must not initiate dragging. The modal identifies the
target, warns of unsaved changes when applicable, and supports confirm, cancel and Escape.
Cancel changes neither current nor saved setup. Confirmation removes only the target; a
definite saved-panel rejection retains it and reports retry guidance. While a save or deletion
is pending or unresolved, prevent another save or deletion of that panel in the same instance; allow resolution
retries and keep other panels usable. Handle an uncertain network outcome as specified in
[panel-setups-api.md](./panel-setups-api.md). After deleting the selected panel, selection is
null even when other panels remain.

## Conflict resolution

After a save is confirmed, the request runs without blocking editing of either the target or
other panels. Report its pending state, block another mutation of that target, and retain edits
made after the saved snapshot as dirty.

After an operation has a terminal result and the current authoritative state has been loaded,
show an explicit conflict choice if its precondition failed, deletion returned `404`, or the
state differs from the confirmed result. Preserve the current panel and edits while the choice is open. If loading
fails, report the error and allow retrying the read; do not offer a choice based on stale data.

- **Keep local changes**: when a saved row exists, use its latest revision and saved snapshot
  as the baseline, retain the local changes as dirty, and require a new explicit Save
  confirmation to persist them. If the row was deleted, retain the local configuration as a
  new unsaved panel with a newly allocated UUID and session label, preserving its local
  configuration, and require an explicit Save.
- **Accept server state**: replace local state with the current saved state, or remove the
  local panel if it was deleted remotely. First obtain explicit confirmation when this would
  discard local changes; cancellation preserves them and the conflict choice.

Neither choice automatically repeats a delete. To delete a currently saved row after resolving
a conflict, the user must confirm deletion again against its latest revision. Any subsequent
operation uses a new operation key and remains subject to revision checks; a further conflict
returns to this flow. Resolve or clear the local journal entry only after the terminal result,
authoritative read and user choice are complete. Escape may defer the choice but must preserve
the conflict and provide an accessible way to reopen it; conflicting mutations remain blocked
until a choice is made. Preserve keyboard access, focus containment and focus restoration.

## Modal and operation accessibility

Present the panel-list, delete-confirmation and conflict-resolution modals above all panels
regardless of panel count or stacking order, with their controls visible and operable by pointer and keyboard.
The backdrop must prevent interaction with panels behind it. Contain focus, support Escape
to cancel when not busy, provide meaningful names and visible focus, and return focus to the
invoker if it still exists.
When the deleted invoker no longer exists, place focus on a surviving logical workspace
control. Keyboard users can list and select panels, invoke stacking actions, and open/cancel
deletion. Ensure panel controls, title editing, resize and drag remain usable with overlapping
panels, and isolate loading and errors by target panel.
