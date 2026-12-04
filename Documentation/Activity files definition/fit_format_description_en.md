# FIT Format: Description of Activity Data

The **FIT (Flexible and Interoperable Data Transfer)** format is a binary file format originally developed by Garmin to store sports activity data. It is one of the most comprehensive formats for storing workouts recorded by Strava, Garmin, Wahoo, GPS devices, and bike computers.

Unlike GPX, which mainly focuses on GPS tracks, FIT can store a much wider range of data recorded during an activity.
The inventory below describes possible fields, not fields guaranteed to appear in any one file
or fields necessarily supported by this application. FIT also supports non-activity files,
custom messages and developer fields. The authoritative, versioned list of predefined fields
is the `Profile.xlsx` distributed with the [official FIT SDK](https://developer.garmin.com/fit/overview/).

## 1. Information a FIT file can contain

Data is organized into different types of messages.

### A. General activity information (Session)

This message contains a summary of the activity:

| Field              | Description                                  |
| ------------------ | -------------------------------------------- |
| Sport              | Sport type: cycling, running, swimming, etc. |
| Sub Sport          | Specific sport discipline                    |
| Start Time         | Activity start date and time                 |
| Total Elapsed Time | Total elapsed time, including stopped time   |
| Total Timer Time   | Time during which the timer was running      |
| Total Moving Time  | Moving time, if supplied                     |
| Total Distance     | Distance covered                             |
| Total Ascent       | Total elevation gain                         |
| Total Descent      | Total elevation loss                         |
| Avg Speed          | Average speed                                |
| Max Speed          | Maximum speed                                |
| Avg Heart Rate     | Average heart rate                           |
| Max Heart Rate     | Maximum heart rate                           |
| Avg / Max Cadence  | Average and maximum cadence                  |
| Avg Power          | Average power                                |
| Max Power          | Maximum power                                |
| Calories           | Estimated calories burned                    |
| Total Work         | Accumulated work                             |
| Normalized Power   | Session normalized power, if supplied       |
| Intensity Factor / Training Stress Score | Training intensity and load metrics, if supplied |
| Avg / Min / Max Altitude | Altitude summary, including enhanced versions where present |
| Avg / Min / Max Temperature | Temperature summary, if supplied |
| Avg / Max Grade    | Grade summary, including positive and negative grades |
| Avg / Max Vertical Speed | Ascent and descent rate summary, if supplied |
| Time in Zones      | Time in heart-rate, speed, cadence or power zones |
| Start / End Position | Session start and end coordinates          |
| Number of Laps / Lengths | Number of laps and swimming lengths    |
| Total Cycles       | Cycles or strokes, depending on activity     |
| Average Respiration Rate | Breathing-rate summary, if supplied  |
| Training Effect    | Aerobic and anaerobic training-effect values, if supplied |

### B. Individual records (Record)

Record messages contain samples, often recorded at regular or device-selected intervals.
Fields in a single record are not necessarily all present; different records can contain
different subsets. The identifiers below are FIT profile field names. Units describe decoded
values where the profile specifies them; raw FIT values may require scaling and offsets.

#### Time, position and movement

| FIT field | Meaning | Decoded unit |
| --- | --- | --- |
| `timestamp` | Sample date and time | seconds in the FIT date/time representation |
| `time128` | Sub-second time component | seconds |
| `position_lat`, `position_long` | GPS latitude and longitude | semicircles |
| `altitude`, `enhanced_altitude` | Altitude; enhanced form has a different range/precision | m |
| `distance` | Accumulated distance | m |
| `speed`, `enhanced_speed`, `speed_1s` | Speed values, including enhanced and one-second forms | m/s |
| `compressed_speed_distance` | Compressed speed and distance components | m/s, m |
| `grade` | Gradient | % |
| `vertical_speed` | Vertical speed | m/s |
| `gps_accuracy` | GPS accuracy | m |
| `time_from_course` | Time relative to the course | s |
| `cycle_length`, `cycle_length16` | Cycle or stride length | m |
| `cycles`, `total_cycles` | Cycle counts; meaning depends on activity | cycles |
| `activity_type` | Activity classification | enumeration |

#### Cycling, sensors and physiological data

| FIT field | Meaning | Decoded unit |
| --- | --- | --- |
| `heart_rate` | Heart rate | bpm |
| `cadence`, `cadence256`, `fractional_cadence` | Cadence and fractional/high-resolution components | rpm |
| `power` | Instantaneous power | W |
| `accumulated_power`, `compressed_accumulated_power` | Accumulated power values or compressed component | W as specified by the FIT profile |
| `left_right_balance` | Left/right power balance | profile-dependent encoding |
| `left_torque_effectiveness`, `right_torque_effectiveness` | Torque effectiveness per side | % |
| `left_pedal_smoothness`, `right_pedal_smoothness`, `combined_pedal_smoothness` | Pedal smoothness | % |
| `left_pco`, `right_pco` | Platform center offset for each side | mm |
| `left_power_phase`, `right_power_phase` | Left/right power-phase angles | degrees |
| `left_power_phase_peak`, `right_power_phase_peak` | Left/right peak power-phase angles | degrees |
| `resistance` | Resistance value | device/profile dependent |
| `temperature`, `core_temperature` | Temperature and core temperature | °C |
| `calories` | Calorie value associated with the record | kcal |
| `respiration_rate`, `enhanced_respiration_rate` | Breathing rate, including enhanced form | enhanced form: breaths/min |
| `total_hemoglobin_conc`, `total_hemoglobin_conc_min`, `total_hemoglobin_conc_max` | Total hemoglobin concentration and limits | g/dL |
| `saturated_hemoglobin_percent`, `saturated_hemoglobin_percent_min`, `saturated_hemoglobin_percent_max` | Hemoglobin saturation and limits | % |
| `current_stress` | Stress value | profile-dependent |
| `device_index` | Index identifying the source device | index |

#### Running, swimming, e-bike and other sport-specific fields

| FIT field | Meaning | Decoded unit |
| --- | --- | --- |
| `vertical_oscillation` | Running vertical oscillation | mm |
| `stance_time`, `stance_time_percent`, `stance_time_balance` | Ground-contact time, percentage and balance | ms or % |
| `vertical_ratio`, `step_length` | Running vertical ratio and step length | % or mm |
| `stroke_type` | Stroke classification | enumeration |
| `zone` | Zone identifier | profile-dependent |
| `ball_speed` | Ball speed | m/s |
| `battery_soc` | State of charge | % |
| `motor_power` | Motor power | W |
| `ebike_travel_range` | Estimated e-bike travel range | km |
| `ebike_battery_level`, `ebike_assist_level_percent` | E-bike battery and assist levels | % |
| `ebike_assist_mode` | E-bike assist mode | sensor dependent |
| `grit`, `flow` | Mountain-biking dynamics | profile-dependent |
| `absolute_pressure` | Absolute pressure | Pa |
| `depth`, `next_stop_depth` | Dive depth and next stop depth | m |
| `next_stop_time`, `time_to_surface`, `ndl_time`, `air_time_remaining` | Dive stop, surface, no-decompression and air times | s |
| `cns_load`, `n2_load`, `po2` | Dive gas or oxygen-related values | % |
| `pressure_sac`, `volume_sac`, `rmv` | Dive gas consumption or respiratory minute volume | bar/min or L/min |
| `ascent_rate` | Ascent rate | m/s |

The FIT profile can evolve and a manufacturer may add developer-defined fields, so this
inventory is not a permanent limit on what a record can contain. For example, a cycling
activity may contain 10,000 or more individual records.

### C. Laps (Lap)

This message allows an activity to be divided into different sections:

- Lap duration.
- Distance.
- Average and maximum speed.
- Average and maximum heart rate.
- Average and maximum power.
- Elevation gain.
- Average cadence.
- Start and end time and position; elapsed, timer and moving time.
- Calorie and work totals; grade, altitude and temperature summaries.
- Power zones and training metrics such as normalized power, where available.
- Cycling dynamics, gear-shift counts and e-bike metrics, where supported.

Each lap is a summary for a section, not necessarily a sample recorded at every timestamp.

### D. Pool lengths (Length)

For swimming activities, a length can contain its start and end time, elapsed and timer
duration, stroke count and type, average speed, swimming cadence, length type and calories.

### E. Events (Event)

This message records events that occur during an activity:

- Activity start and end.
- Timer start and stop.
- Auto-pause events.
- State changes.
- Lap-related events.
- Front and rear gear-change data, when recorded.
- Radar-related alerts or other device-specific event data, when recorded.

Event payload fields can be interpreted differently depending on the event type; an event is
not interchangeable with a numeric record sample.

### F. Device information (Device Info)

This may include:

- Manufacturer.
- Device model.
- Serial number.
- Firmware version.
- Sensor type.
- Hardware and software version, source type, operating time, battery status and battery level.
- Sensor position and device identifier.

### G. Additional message types and data

Depending on the device and how the FIT file was generated, it may also contain:

- Normalized Power (NP).
- Intensity Factor (IF).
- Training Stress Score (TSS).
- Left/right power balance.
- Pedaling efficiency.
- Running dynamics data.
- Ambient temperature.
- Advanced GPS data.
- Weather conditions, including temperature, wind, humidity and precipitation probability.
- Heart-rate variability (`hrv` messages may contain intervals in seconds).
- Monitoring and training-file information, where included or in other FIT file types.
- Developer-defined fields with their own field definitions, data types and possibly units.

Not all these fields are present in every file.

### H. Interpretation and chart-selection considerations

- **Per-record versus summary:** `record` fields can form sample series. Session and lap
  fields are summaries; events, device information and developer fields have different
  semantics and cannot automatically be treated as aligned sample series.
- **Units and encoding:** apply FIT profile scaling, offsets, invalid-value rules and
  component expansion before using decoded values. GPS coordinates use semicircles; convert
  to degrees by multiplying by 180 / 2³¹. Preserve the underlying values and state the
  displayed units.
- **Missing data:** absence or an invalid FIT value is not a recorded zero. A field may be
  present in only some samples, and samples may have different timestamps.
- **Elapsed time:** elapsed seconds from an activity start are a derived value, not the
  same thing as the `timestamp` stored in a record.
- **Enhanced and compressed fields:** enhanced altitude/speed and compressed components
  may overlap with other fields. Define precedence and decoding explicitly rather than
  assuming they are independent measurements.
- **Selection for a generic chart:** discover fields actually present in the selected file,
  distinguish numeric and date/time data from categories and metadata, identify units, and
  define how samples from different message types are aligned before offering them as axes.
- **Current application:** the existing FIT adapter extracts elapsed time and speed, plus
  pause events and warnings. It does not currently expose the full field inventory above
  or support arbitrary axis selection.

## 2. Conceptual example of a FIT activity structure

A file may contain the following message types:

```text
cycling_activity.fit
│
├── File / Activity
│   └── General file and activity information
│
├── Session
│   └── Session summary
│
├── Lap
│   └── Laps or activity sections
│
├── Record
│   └── Individual records containing GPS data and metrics
│
├── Event
│   └── Activity events
│
└── Device Info
    └── Device and sensor information
```

## 3. Important considerations when downloading FIT files from Strava

One important point to keep in mind: **a FIT file downloaded from Strava does not necessarily contain all the original data recorded by the device**.

Strava may retain, process, or discard certain fields when importing and exporting an activity.

For example:

- Power and heart rate data may be available.
- Advanced power-meter data may not be included.
- Some original GPS data may not be available.
- Some metrics calculated by Strava are not necessarily stored in the FIT file.

Therefore, the actual contents depend on the source device, the sensors used, and how Strava has processed the file.

## 4. Processing FIT files with C#/.NET

There are libraries available for reading FIT files without having to implement the binary protocol yourself.

Recommendations:

- **Garmin FIT SDK**: the official SDK, supporting FIT file reading and writing.
- **FitSharp**: a .NET implementation for working with FIT files.

## 5. References

- [Garmin FIT SDK overview and Profile.xlsx](https://developer.garmin.com/fit/overview/) —
  authoritative SDK and profile information.
- [Garmin activity file types](https://developer.garmin.com/fit/file-types/activity/) —
  activity messages, session/lap structure and records.
- [Garmin FIT protocol and developer fields](https://developer.garmin.com/fit/articles/fit-protocol/fit_protocol.html) —
  message definitions, data representation and extensibility.
- [Garmin's generated SDK profile](https://github.com/garmin/fit-python-sdk/blob/main/garmin_fit_sdk/profile.py) —
  field names and units used to check this inventory (profile version 21.222.0). Consult
  the SDK profile for complete, current definitions and sport-specific subfields.
