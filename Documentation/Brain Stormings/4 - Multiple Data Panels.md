# Multiple Data Panels

## Purpose

This document records the initial direction for feature 4. It is brainstorming input for
review and for the future feature specification, not an implementation plan.

Create the future specification and related SpecKit artifacts under
`specs/004-multiple-panels/`.

## Product Context

The Data Area should support more than one panel at a time. Every panel is a **Data Panel**,
using the existing generic panel as the starting point. See the
[generic Data Panel specification](../../specs/003-generic-data-panel/spec.md) and
[Data Panel design](./2-%20Data%20Panel%20Design.md).

## Data Panel Menu

- Add a **Data Panel** menu to the workspace menu bar, between **Cycling Performance** and
  **View**.
- The menu contains **Add**, followed by **Data Panels**.
- **Add** creates a new, completely empty Data Panel.
- **Data Panels** opens a modal window listing the created panels.
- Provide **Bring Front** and **Send Back** actions in the Data Panel menu for the selected
  panel. The exact menu placement is noted below for review.

## Creating and Positioning Panels

- A new panel starts empty, with no selected activity, axis values or chart.
- Its default size is **300 pixels wide by 200 pixels high** and it is positioned in the
  center of the screen.
- A newly created panel is displayed above all other panels.
- Panels may overlap and can be moved as they are today.
- The existing minimum size is 200 × 200 pixels.

## Selection and Panel List

- Panels can be selected. The selected panel's Title Panel uses a much darker background
  than the others, with light, contrasting text that remains readable.
- The **Data Panels** modal lists created panels. Selecting one closes the modal and
  displays that panel at its current position above the other panels.
- The selected panel is the target of **Bring Front** and **Send Back**.

## Stacking Order

- **Bring Front** moves the selected panel in front of other panels, so it appears above
  those with which it overlaps.
- **Send Back** moves the selected panel behind other panels, so overlapping panels appear
  above it.
- Stacking changes do not move the panel from its current position.

## Deleting Panels

- Each panel has an icon-only **X** button in its upper-right corner.
- Activating **X** opens a modal confirmation before anything is deleted.
- Confirming removes that panel from the Data Area and from the database.
- Cancelling leaves the panel and its stored data unchanged.

## Points for Specification Review

- Should **Bring Front** and **Send Back** be direct entries in the top-level **Data Panel**
  menu, as described above, or be placed inside the **Data Panels** modal?
- Does creating a panel also select it? Does selecting a panel directly bring it forward, or
  only highlight it unless the list or **Bring Front** is used?
- Does “center of the screen” mean the viewport center or the center of the Data Area?
  What should happen when the available area is smaller than the default panel?
- Should 200 × 100 pixels become the new minimum, or is it only the initial size? How should
  existing resize and database dimension constraints change?
- How should the list distinguish panels with empty or duplicate titles, and what should it
  show when there are no panels?
- What should happen when no panel is selected, or when the selected or last panel is deleted?
- When are newly created panels saved, and should selection and stacking order persist across
  sessions? How should existing single-panel setups migrate?
- How should deletion handle unsaved panels, unsaved changes and database failures? A failure
  should be reported clearly without silently losing the panel or its stored setup.
- How should the menu, selection, panel list and confirmation work with keyboard and assistive
  technology while preserving the existing privacy and local-processing boundaries?

## Next Step

Review this document, then use it to create the feature specification and related artifacts
in `specs/004-multiple-panels/`.
