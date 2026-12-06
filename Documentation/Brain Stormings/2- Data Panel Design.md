# Data Panel Design

## Purpose

This document records the original direction for movable, configurable activity panels.
The [generic Data Panel specification](../../specs/003-generic-data-panel/spec.md) and
[validation guide](../../specs/003-generic-data-panel/quickstart.md) supersede earlier
brainstorming wherever they differ.

## Documentation Name

In project documentation, this component will be identified as a **Data Panel**. This name
refers to the panel type, not its user-editable title or unique ID.

The application background on which the Data Panel is placed will be called the **Data
Area**.

## Product Context

The cyclist loads a local FIT activity and selects horizontal and vertical fields for the
chart. The panel contains the chart and its source controls. The original speed chart is
described in the [earlier specification](../../specs/001-fit-speed-chart/spec.md).

## Initial Scope

- Each chart is displayed inside a Data Panel.
- The initial version has one Data Panel only. Supporting multiple Data Panels, each with its own chart,
  may be considered in the future.
- The application’s available viewport is the **Data Area** where the Data Panel can be positioned.

## Panel Content and Controls

- The Data panel has a title of up to 200 characters, centered in a 25-pixel-high title area at
  the top of the panel. Will be called the **Title Panel**. The title is read-only initially,
  with a background matching the **Options Panel**, which is darker than the rest of the Data
  Area. Selecting **Edit title** makes it editable and changes its background to
  white. If the title does not fit the available width, truncate it and append three dots
  (`...`) so it fits.
- The chart is displayed inside the Data Panel and occupies the remaining panel area.
- The 40-pixel-high file-selection area at the bottom spans the full width of the panel. It is the **Options Panel**. It
  contains one options button with an options symbol; selecting it opens a menu. The menu's
  options are **Open file picker**, **Axis Values**, **Edit title**, and **Save**.
- The selected filename is displayed immediately to the right of the options button. When a
  file is selected from the menu, its data is loaded for the chart.
- **Axis Values** is available after loading an activity. Its two fixed selectors configure
  the horizontal and vertical fields; saving the dialog applies the pair in memory and sets
  the title to `Vertical label / Horizontal label`. Closing it discards the draft. The chart
  stays blank until both fields are selected and warns if a selected field has no usable data.
- Selecting **Save** opens a confirmation dialog before saving the current panel size,
  position, source metadata, axis identifiers, and title. Confirming saves the setup;
  declining leaves the stored setup unchanged. Selecting **Save** also ends title editing
  and returns the title to read-only; if saving is declined, the title change remains
  unsaved in the current panel state.
- The setup consists of its ID, title, dimensions, position, source filename and opaque
  handle identifier, and the two nullable axis identifiers.
- Changes to the panel setup will remain in the current panel state
  until the user confirms **Save**.
- If the user tries to close the application while the setup has unsaved changes, show a
  confirmation dialog asking whether to exit without saving. Confirming exits and discards
  those changes; declining cancels the close and keeps the application open.
- The user may select a data-source file from any folder. The browser manages the file
  handle locally; absolute paths, activity contents and observations are not sent to the API.
- The title and file-selection areas each span the full width of the panel and remain
  25 and 40 pixels high respectively when the panel is resized vertically.

## Panel Layout and Interaction

- The Data Area uses the full screen space available to the application when it is open.
- The Data Panel has a thin, continuous border that is clearly distinguishable from the
  Data Area. Its side borders and corners are selectable resize targets for changing the
  panel's width and height.
- The user can move the panel by holding the mouse button on it, dragging it to a new
  position, and releasing the button. Keep it within the Data Area while the area can
  contain it. If the Data Area becomes smaller than the panel, clip the part outside it so
  only the portion overlapping the Data Area is visible.
- The user can resize the panel in both width and height. Its minimum size is 200 × 200
  pixels, and its maximum size is limited by the available Data Area. If the Data Area
  becomes smaller than the panel, the part outside the Data Area is hidden.
- Editing the title must not affect the chart.
- The chart must adapt to the available chart area as the Data Panel is resized.
- By default, the Data Panel's upper-left corner is positioned at the upper-left corner of
  the Data Area.
- When a panel setup is first created, its default width is the full width of the Data Area
  and its default height is half the height of the Data Area.

## Persistence

The panel setup must persist between application sessions. Each panel has a unique ID so its
setup can be identified independently when support for multiple panels is added. PostgreSQL
16 stores the ID, title, dimensions, position, source filename and opaque handle identifier,
and nullable axis identifiers. The application uses Entity Framework Core with the Npgsql provider.
PostgreSQL must run independently of the application process but inside the same Docker
container, so the application and database can be moved together.
Panel setup data is stored on the PostgreSQL server and must remain available after the
server restarts and when the Docker container is moved.

All panel-setup data exchange must go through a C# ASP.NET Core Web API. This includes
creating the setup entry, retrieving the saved setup when the application opens, and saving
the Data Panel's setup model after the user confirms **Save**. Moving or resizing the panel
changes its current state but does not update the database until **Save** is confirmed. The
first confirmed save creates the setup entry; later confirmed saves update it. On startup,
the panel is displayed using its saved setup. If its source is unavailable, the chart remains
blank, the saved metadata is retained, and the existing recovery controls are displayed.

## Principles to Keep in View

- Keep the displayed chart and active data-source name consistent. If loading a replacement
  file fails, preserve the last successfully loaded chart and its source information.
- Keep file processing and privacy boundaries clear, and persist only the information
  needed to restore the panel setup.
- Keep the panel inside the Data Area during dragging and resizing when the area can contain
  it; otherwise, clip any part outside the Data Area.
- If no setup exists yet, use the default panel dimensions defined above.

## Open Questions


## Next Step

Use this document as input to the feature-specification process. Resolve the open questions
and define observable behavior and acceptance criteria before planning implementation.
