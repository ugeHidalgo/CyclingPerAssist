# Feature Specification: Multiple Data Panels

**Feature Branch**: `Spec-4-Multiple-panels-definitions`

**Created**: 2026-12-10

**Status**: Draft

**Input**: [Multiple Data Panels brainstorming](../../Documentation/Brain%20Stormings/4%20-%20Multiple%20Data%20Panels.md)

## Clarifications

### Session 2026-12-12

- Q: When you click a panel that is behind another, should it also move to the front, or should it only become selected? → A: It only becomes selected; selection does not change stacking order.
- Q: Should the selected panel and the front-to-back order be restored when the application is reopened? → A: No; selection and user-adjusted stacking order are session-only.
- Q: If the user deletes every saved panel and reopens the application, should the workspace remain empty or create a panel automatically? → A: It remains empty; the user can add a panel when needed.
- Q: If the selected panel is deleted while other panels remain, should another panel become selected automatically? → A: No; no panel is selected until the user selects or adds one.
- Q: Should the app impose a fixed maximum number of Data Panels in a workspace? → A: No fixed product limit is imposed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add and Arrange Data Panels (Priority: P1)

As a cyclist, I want to add and arrange multiple independent Data Panels so that I can view
different activity charts in one workspace.

**Why this priority**: Creating and using multiple panels is the foundation of the feature.

**Independent Test**: Add two panels, configure one without changing the other, and move and
resize them so that they overlap.

**Acceptance Scenarios**:

1. **Given** the workspace is displayed, **When** the user opens the menu bar, **Then** the
   menus appear in this order: Cycling Performance, Data Panel, View.
2. **Given** the Data Panel menu is open, **When** the user selects Add, **Then** a new empty
   Data Panel appears, 300 pixels wide and 200 pixels high, centered in the application
   viewport when it fits within the Data Area at that location, and above all existing panels.
3. **Given** a newly added panel, **When** it is displayed, **Then** it has an empty title,
   no selected activity, no axis selections and no chart.
4. **Given** multiple panels exist, **When** the user configures, moves or resizes one, **Then**
   other panels retain their own contents, settings and positions, and panels may overlap.
5. **Given** a panel is moved or resized, **When** the operation completes, **Then** existing
   Data Area boundaries, clipping, minimum size and chart adaptation behavior are preserved.

---

### User Story 2 - Select, Find and Layer Panels (Priority: P1)

As a cyclist, I want to identify and control the selected panel and its layering so that I can
find and work with panels even when they overlap.

**Why this priority**: Selection and stacking make a multi-panel workspace usable.

**Independent Test**: Create three overlapping panels, select each through the workspace and
the panel list, and verify front/back actions and unchanged positions.

**Acceptance Scenarios**:

1. **Given** multiple panels exist, **When** the user selects a panel, **Then** exactly that
   panel is selected and its Title Panel has a darker background and readable light text.
2. **Given** the Data Panel menu is open, **When** the user selects Data Panels, **Then** a
   modal lists all current panels, including unsaved or obscured panels, and distinguishes
   panels with blank or duplicate titles.
3. **Given** the panel list is open, **When** the user selects a listed panel, **Then** the
   modal closes and that panel becomes selected and appears above all others without moving.
4. **Given** a selected panel overlaps others, **When** the user chooses Bring Front, **Then**
   the selected panel appears above all others, without changing panel positions or contents.
5. **Given** a selected panel overlaps others, **When** the user chooses Send Back, **Then**
   the selected panel appears behind all others, without changing panel positions or contents.
6. **Given** there is no selected panel, **When** the Data Panel menu opens, **Then** Bring
   Front and Send Back are unavailable.

---

### User Story 3 - Delete a Panel Safely (Priority: P1)

As a cyclist, I want to remove a panel after confirmation so that I can organize the workspace
without accidentally deleting a saved setup.

**Why this priority**: Panel removal must protect both the current workspace and saved setups.

**Independent Test**: Cancel deletion of one panel, confirm deletion of another, and simulate
a failed deletion of a saved panel.

**Acceptance Scenarios**:

1. **Given** any panel is displayed, **When** the user activates its upper-right X control,
   **Then** a confirmation modal identifies that panel before any deletion occurs and warns
   when it has unsaved changes.
2. **Given** the confirmation is open, **When** the user cancels or dismisses it, **Then** the
   panel, its current changes and its saved setup remain unchanged.
3. **Given** the user confirms deletion of a saved panel, **When** deletion succeeds, **Then**
   that panel disappears from the Data Area and list and its saved setup is removed.
4. **Given** the user confirms deletion of a panel that has never been saved, **When** the
   operation completes, **Then** only that in-session panel is removed.
5. **Given** deletion of a saved setup is definitively rejected without committing, **When**
   the failure is reported, **Then** the panel and its current state remain available, its
   saved setup remains unchanged, and the user can retry.
6. **Given** a panel is deleted, **When** other panels remain, **Then** their current and
   saved setups and their source files are unaffected, and no panel is selected if the
   deleted panel was selected.
7. **Given** a deletion response is lost and its outcome is unknown, **When** the user is
   notified, **Then** the panel and its current state remain available until the outcome is
   established, and the user can retry resolving the operation without starting a conflicting
   save or deletion on that panel in the same application instance.

---

### User Story 4 - Save and Restore Multiple Panels (Priority: P2)

As a cyclist, I want each saved panel restored independently so that I can continue using
my configured workspace in a later session.

**Why this priority**: Independent persistence protects each panel's layout and activity
configuration across sessions.

**Independent Test**: Save two configured panels independently, restart, and verify both;
then restore an existing single-panel setup.

**Acceptance Scenarios**:

1. **Given** multiple panels have unsaved changes, **When** the user confirms Save for one,
   **Then** only that panel's setup is persisted and the other panels remain unchanged and
   retain their own unsaved status.
2. **Given** multiple panel setups were saved, **When** the application is reopened, **Then**
   each saved panel restores its own title, position, dimensions, axis selections and source
   information under the existing source-access rules.
3. **Given** an existing saved single-panel setup, **When** it is opened after this feature
   becomes available, **Then** it remains available as one Data Panel with its saved values.
4. **Given** one restored source is unavailable, **When** the workspace opens, **Then** only
   that panel shows the existing unavailable-source warning and recovery behavior; other
   panels remain usable.
5. **Given** unsaved panel changes exist, **When** the user attempts to close the application,
   **Then** the existing discard confirmation protects those changes across all panels.
6. **Given** all saved panels have been deleted, **When** the application is reopened,
   **Then** the workspace remains empty and the user can add a panel.
7. **Given** a save response is lost and its outcome is unknown, **When** the user is
   notified, **Then** the panel and its current changes remain available until the outcome is
   established, without claiming that the saved setup is unchanged or starting a conflicting
   save or deletion on that panel in the same application instance.
8. **Given** another application instance changes or deletes a saved panel, **When** a stale
   save or deletion is attempted, **Then** it cannot overwrite or recreate the panel and the
   user can resolve the conflict without silently losing local changes.

---

### User Story 5 - Operate Panel Controls Accessibly (Priority: P2)

As a cyclist using a keyboard or assistive technology, I want to select, find, layer and
delete panels so that I can manage the workspace without relying on pointer-only controls.

**Why this priority**: The new workspace controls must be accessible alongside existing
panel and modal controls.

**Independent Test**: Use only the keyboard to select a panel from the list, change its
stacking order, open its delete confirmation and cancel it.

**Acceptance Scenarios**:

1. **Given** the user operates the new menu by keyboard, **When** they navigate it, **Then**
   all enabled menu actions are reachable and operable with a visible focus indication.
2. **Given** either new modal is open, **When** the user navigates by keyboard, **Then**
   focus stays inside the modal, Escape cancels it, and closing restores focus to the
   invoking control when it remains available.
3. **Given** multiple panels are present, **When** assistive technology reads the panel list
   and delete controls, **Then** each panel and its corresponding action are distinguishable.
4. **Given** a panel is selected, **When** its title is displayed, **Then** its light text
   has at least 4.5:1 contrast against the selected Title Panel background, which has at
   least 3:1 contrast against the unselected Title Panel background.

### Edge Cases

- The Data Area may be too small to contain a new panel: retain the 300 × 200 default and
  clip the part outside the Data Area; do not reduce it below the existing minimum.
- Panels may have empty or duplicate titles: the panel list must still distinguish each
  entry and let the user select the intended panel.
- A panel can be completely covered: it remains available through the panel list.
- A new panel may be deleted before its first confirmed Save; no stored setup exists to
  remove.
- A selected panel may contain unsaved changes: the deletion confirmation warns that those
  changes will be discarded, and cancellation preserves them.
- The last panel may be deleted; the workspace then remains usable and Add can create another.
- A save or deletion may be definitively rejected without committing, or its outcome may be
  unknown after a lost response. Report the distinction, retain current state, and establish
  unknown outcomes safely before allowing a conflicting operation in the same instance.
- Several panels may refer to the same activity: deleting one must not delete the activity
  file or prevent the others from accessing their sources.
- Another browser instance may change or delete a panel while an operation is pending. A
  terminal conflict preserves local changes and offers an explicit resolution.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The workspace MUST support multiple independently configurable Data Panels
  within the existing Data Area.
- **FR-002**: The workspace menu bar MUST show Data Panel between Cycling Performance and View.
- **FR-003**: The Data Panel menu MUST contain, in order, Add, Data Panels, Bring Front and
  Send Back.
- **FR-004**: Add MUST create a new empty Data Panel with an empty title, no activity, no axis
  selections and no chart; its initial dimensions MUST be 300 × 200 CSS pixels.
- **FR-005**: When the new panel fits within the Data Area at that location, its center MUST
  match the center of the application viewport. Otherwise, each position coordinate MUST be
  clamped to keep the panel within the Data Area in that dimension when possible; if the
  Data Area is smaller than the panel in that dimension, align their starting edges and clip
  the portion outside the Data Area.
- **FR-006**: A newly added panel MUST become selected and appear above every existing panel.
- **FR-007**: Panels MUST be independently movable and resizable using existing interactions,
  MAY overlap, and MUST retain the existing 200 × 200 CSS pixel minimum, Data Area boundaries,
  clipping rules and chart resizing behavior.
- **FR-008**: Directly selecting a panel in the Data Area MUST make it the sole selected panel
  without changing any panel's position or stacking order. Interaction with a panel's controls
  MUST remain usable.
- **FR-009**: The selected Title Panel MUST have a darker background with at least 3:1
  contrast against the unselected Title Panel background, and light title text with at
  least 4.5:1 contrast against the selected background.
- **FR-010**: Data Panels MUST open a modal listing every current panel, including unsaved
  panels. Each entry MUST show its title when present and a distinct numbered label that
  remains stable during the session, including for blank or duplicate titles.
- **FR-011**: Selecting a panel from the list MUST close the modal, select that panel and move
  it above all others without changing its position.
- **FR-012**: Bring Front MUST place the selected panel above all others; Send Back MUST place
  it below all others. Neither action may change panel geometry or contents.
- **FR-013**: Bring Front and Send Back MUST be unavailable when no panel is selected.
- **FR-014**: Every Data Panel MUST provide an icon-only X control in its upper-right corner
  with an accessible name identifying the panel by its session label and the delete action.
- **FR-015**: Activating X MUST open a confirmation identifying the target before removing
  either the panel or its saved setup; it MUST warn when unsaved changes will be discarded.
- **FR-016**: Cancelling or dismissing the confirmation MUST leave the panel, current changes
  and saved setup unchanged.
- **FR-017**: Confirming deletion MUST remove the target from the Data Area, panel list and,
  if previously saved, server-side setup storage. It MUST NOT delete the source file or alter other
  panels or their saved setups. Minimal operation receipts and deleted-ID markers MAY remain
  to prevent unsafe retries, but MUST NOT contain copies of the deleted setup metadata.
  Unresolved operations in other browser instances may temporarily retain their local request
  metadata until those instances resolve them.
- **FR-018**: If deletion of a saved panel is definitively rejected without committing, the
  system MUST keep the panel and its current changes available, retain its saved setup, report
  the failure and permit retry. If the outcome is unknown, the system MUST retain the panel
  and current state, report the uncertainty and safely establish the outcome before completing
  deletion or allowing a conflicting operation on that panel in the same instance.
- **FR-019**: Users MUST be able to delete the last panel; after deletion the empty Data Area
  MUST remain usable and allow Add. Deleting a selected panel MUST leave no panel selected,
  even when other panels remain.
- **FR-020**: Each panel MUST retain its own title, position, dimensions, source, axis
  selections, chart state, warnings and unsaved state, without changes to one panel altering
  another.
- **FR-021**: A panel's setup MUST be persisted only after its existing Save confirmation;
  cancelling Save or a definite rejection without commit MUST retain that panel's current
  changes and previous saved setup. If the outcome is unknown, the system MUST retain current
  changes, report the uncertainty and safely establish the outcome before marking the snapshot
  saved or allowing a conflicting operation on that panel in the same instance. While a save
  or deletion is pending for a panel, that instance MUST prevent another save or deletion for
  that panel from starting; independent instances use revision conflict checks.
- **FR-022**: The system MUST restore all saved panels independently on reopening, including
  existing single-panel setups, while retaining existing source-permission and recovery rules.
  Selection and user-adjusted stacking order MUST NOT be restored across sessions. If the
  user has deleted every saved panel, the workspace MUST remain empty when reopened.
- **FR-023**: When any panel has unsaved changes, closing the application MUST use the existing
  discard-confirmation behavior.
- **FR-024**: Panel management MUST preserve local activity processing and MUST NOT persist or
  transmit activity contents, derived observations, browser file handles or absolute paths as
  panel setup metadata.
- **FR-025**: The new menu, panel list and delete confirmation MUST be keyboard operable, expose
  meaningful accessible names and visible focus, and preserve the existing modal focus
  containment, Escape cancellation and focus-restoration behavior.
- **FR-026**: The panel list MUST provide an empty-state message and a way to dismiss it when
  no panels exist. Cancelling the list MUST NOT change selection or stacking order.
- **FR-027**: The workspace MUST NOT impose a fixed product-defined maximum number of Data
  Panels.
- **FR-028**: Concurrent application instances MUST NOT overwrite or recreate a panel using
  stale saved state. An operation that conflicts with a newer saved state or deletion MUST
  leave that state unchanged and report the conflict.
- **FR-029**: Once a conflicting operation has a known result and the current saved state is
  available, users MUST be able to retain their local changes for an explicit later save, or
  accept the saved state after confirming any loss of changes. If the saved panel was deleted,
  retaining local changes MUST create an unsaved panel with a new identity. A subsequent
  deletion MUST require a new confirmation.

### Key Entities

- **Data Panel**: An independently configurable panel with identity, title, geometry, source,
  axis selections and in-session changes.
- **Workspace**: The Data Area and its current collection of panels, selected panel and
  front-to-back ordering.
- **Saved Panel Setup**: The confirmed, privacy-preserving settings for one panel.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In all tested creation scenarios, Add produces exactly one empty 300 × 200
  panel above existing panels.
- **SC-002**: In all tested configurations of three overlapping panels, selection, Bring
  Front, Send Back and list selection produce the requested target and stacking order without
  changing panel positions.
- **SC-003**: In all tested deletion cancellations and definite rejections without commit, the
  target panel and saved setup remain unchanged. For unknown save or deletion outcomes,
  current state remains available until the outcome is established; successful confirmed
  deletion removes only the target.
- **SC-004**: In all tested restart scenarios, each confirmed saved panel and existing
  single-panel setup retain their own saved settings.
- **SC-005**: In all tested keyboard scenarios, users can open and dismiss both modals,
  select a listed panel, change its stacking order and cancel deletion without a pointer.
- **SC-006**: In all tested selected-panel states, title text contrast is at least 4.5:1,
  selected and unselected title backgrounds contrast by at least 3:1, and exactly one panel
  is visually identified as selected when a selection exists.

## Assumptions

- The reviewed brainstorming's 300 × 200 initial size supersedes its older open question
  about a 200 × 100 initial size; the existing 200 × 200 minimum remains in effect.
- Bring Front and Send Back are direct entries in the Data Panel menu. Adding a panel selects
  it; directly selecting an existing panel changes selection but not its stacking order.
- Newly added panels are unsaved, even while empty, and remain in the current session until
  their own Save is confirmed. Confirmed deletion of a saved panel takes effect immediately
  and is separate from panel Save.
- When no saved setup has ever existed, existing first-use behavior remains unchanged; after
  all saved panels are deleted, the workspace remains empty until a panel is added.
- Existing generic Data Panel functionality, including per-panel source recovery and the
  single default-user model, remains in scope; new panel types and multi-user management do not.
