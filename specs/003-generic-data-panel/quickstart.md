# Quickstart Validation

## Prerequisites

- Node.js 22.12 or newer
- PostgreSQL configured for the existing API
- Repository dependencies installed
- A valid representative FIT file for manual validation

## Run the application

```bash
npm install
npm run dev
dotnet run --project backend/src/CyclingPerformanceAssistant.Api
```

Use the existing Vite/API development configuration to connect the frontend to the API.

## Validation scenarios

1. Open with no saved setup. Select a FIT file and confirm the chart stays blank until both axes are saved.
2. Open Axis Values. Verify Horiz. has `timestamp`, `time_from_course`, and `distance`; verify Vert. uses the three fixed groups and every approved field. On either axis, `time_from_course` is labeled "Elapsed time (derived)" in seconds and uses timestamp minus activity start, including pauses.
3. Change the draft axis pair and close with X. Confirm the chart and setup pair remain unchanged.
4. Save a valid pair. Confirm it applies in memory, sets the panel title to `Vertical label / Horizontal label`, and makes no API Save request until the existing panel Save is chosen.
5. Confirm panel Save. Verify the setup request includes `horizontalDataField` and `verticalDataField` and no activity observations or absolute paths.
6. Replace the file with a compatible FIT file. Confirm the same pair is reused.
7. Replace the file with a file lacking either field. Confirm the chart is blank and the unavailable field warning is clear.
8. Restore a saved setup with both axes and an authorized source. Confirm the configured relationship appears.
9. Restore a legacy setup with both axes absent. Confirm no speed/elapsed-time defaults are assigned and the chart remains blank.
10. Trigger an axis refresh or import failure. Confirm the prior successful chart/source remains and interaction returns after loading.
11. Operate all controls by keyboard and verify names for Axis Values, Horiz., Vert., Save and X.

## Tests

```bash
npm test
npm run build
npm run test:e2e
dotnet test backend/CyclingPerformanceAssistant.sln
```
