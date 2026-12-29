# SailLens

Boat-first sailing analysis runs in the browser. The hosted app can synchronize a session across devices when its owner enables online storage.

## Starting a debrief

Choose the boat you are working with at the top of the menu. **Home**, **Sessies**, **Seizoen** and **Bootinstellingen** then show only that boat, and its last session is put ready. The choice is remembered, and opening a session through a link brings its boat along. **Beheer** holds what concerns all boats: the list of boats, online sessions and backups.

**Home** shows the last session with its track, what is left to do (sessions missing from the season, report texts to check, events without a report, a missing polar), the latest sessions and the trend of the season.

Sessions belong to a boat profile. Season days carry the name of the boat; the profile remembers its earlier names, so renaming a boat keeps its season together. Days under a name without a profile are listed on **Home** and can be linked to a boat there. Nothing is removed by choosing another boat, and a season file still holds all boats.

Below that the menu holds every view of the open session: Sessie, Prestatie, Race, Data, Kalibratie and Uitvoer. Fold it with `[`. The session name in the top bar switches to another day and stays on the same view, so two days can be compared chart by chart. **Gegevens** holds the files, clocks and name of the session.

- **Map laden** reads a folder with a whole season. Files named like `log-2026May11.csv` are paired with the event file of that day; each sailing day becomes one session. The original log is preferred over `.proc` and other processed copies. Days that are already present are left unticked.
- Loading a log opens **Overzicht**. Phases are made with the boat's settings, and made again after the events change, unless you have already reviewed phases. The day is then added to **Seizoen** and replaced there whenever the session gets a new version. Removing a day from the season keeps it out.

- Use **Polar** in the top bar to inspect the active source, preview a file and apply it to this session. **Bootinstellingen → Polar & targets** sets the default for future sessions. Importing a polar alongside a log updates both the session and boat default.
- In **Sessies**, open any marked leg directly from the track preview. In **Replay**, toggle the dashed **Polar BSP** curve on the speed trace. It represents the polar speed at the measured angle. The target readouts refer to the optimum angle. The layout button switches between a full-height inspector and a full-width timeline.
- **Overzicht** groups the filtered seconds by leg, or suggested sailing block if there are no race events. The table shows arithmetic means of valid seconds per channel. VMG percentages exclude reaching samples. Open a row to inspect its complete interval in Replay, including observations outside the analytical filters. 

## Analysis workspace

- One row of filters holds for all charts: period, race (or races only), leg, sail, mode, tack and wind strength. **Filters wissen** clears them together.
- Chart settings sit to the right of the chart. The phases behind it are in the table below, with the averages. Drag its top edge to resize it, or fold it.
- Drag a box in a chart, or click points and table rows, to select phases. The selection is marked in every chart and stays when you open another view. The table then adds the average of the selection and its difference with the rest. **Buiten analyse houden** leaves the selected phases out of the analysis; **herstellen** puts them back. Double-click a phase to see it in Replay.
- Every chart you open is a tab with its own settings, under the top bar. **+** (or Ctrl/⌘-click in the menu) opens another tab of the same kind, copies the open one or brings back a closed one. Double-click a tab to name it, drag it to move it. Tabs are kept per session, and a day without tabs of its own starts with those of the day you came from.
- **Naast elkaar** puts two tabs next to each other, or drag a tab onto the right half of the chart. A selection of phases shows in both. The filter row and the table belong to the chart you last clicked.
- Filters hold for all tabs. Click **Alle tabs** in the filter row to give one tab its own filter, for example J1 in one chart and J2 in the chart beside it.
- **Vergelijken** groups phases by sail, tack, leg, race, mode, wind band or, over a season, day, with an optional second split. It shows the mean with its 90% margin and a table with the columns you choose. Neighbouring phases resemble each other, so the real uncertainty is larger than the margin.
- **Voeg toe aan rapport** sends the chart to the report and lets you type the conclusion next to it straight away.

Open **Bekijk voorbeeld** to work through the synthetic training log. The preview alone does not create a session. For your first boat you can select the files and enter the boat name together. Use **⌘ K** or **Ctrl K** to find a view. Opening a saved analysis still requires a valid preparation version.

- In **Replay**, the top row follows the time cursor. The right panel shows interval means. Choose **Metingen** to see each channel's cursor value, interval mean, signed difference, sample deviation and valid 1 Hz sample count. Angular residuals use the shortest angular distance. Motor time and performance exclusions are omitted from the statistics. The cursor can still inspect those points.
- Choose **Basis**, **Snelheid**, **Wind** or **Trim** above the graphs. Select channels individually with **Grafieken** or by clicking channel names in **Metingen**. With four traces shown, a new channel replaces the fourth.
- On larger plots, the overview above the timeline keeps all race legs visible when zoomed. Click a segment to open it. Scroll on the map to zoom at the pointer. **Lagen** can show sampled values for the active track channel. Crowded labels are omitted.
- Drag the splitters in Replay, Events, Fases and Kalibratieparen. Double-click one to reset its size. The layout is remembered per session. The analysis views keep their own filter bar. In Prestart those filters select starting signals, with surrounding data retained in the plot.

## Session workflow

1. **Gegevens → Overzicht** — choose a boat and import logs, events and a polar. Opening a session always starts at the overview; **Replay** in the session list goes straight to the track and time charts. Original files are retained, duplicates skipped and conflicting measurements rejected.

   - **Rakken** opens a race or leg with boundaries from the log events. Without races, suggestions use runs of at least 60 seconds with BSP above 1 kn, split at missing values and motor intervals. A change in |TWA| category must persist for 30 seconds. Categories are upwind below 70°, downwind above 115°, reach in between. Suggestions never write events.
   - Choose up to four channels in **Grafieken**. Click for a cursor, drag for a time interval or choose **Selecteer op track** and click two track points. **Bewaar A** and **Bewaar B** compare two intervals, with per-channel means on the 1 Hz grid excluding motor and performance exclusions. VMG is absolute. TWD means are circular. **Manoeuvres** sorts by time or loss and opens the 30 seconds before through 60 seconds after a turn.
   - **XY-plot** links the track and timeline to the plotted phases. Drag the dividers to resize, or focus a divider and use the arrow keys. The axes, filters and layout are remembered locally for each session. The plot uses the visible time window. Dragging on the timeline highlights complete phases inside that selection. Use **Zoom op selectie** to restrict the plot to the interval.
   - Choose a temporary 10, 30 or 60 second phase length, or use **Uit Fases** for the current saved boundaries and quality filters. Temporary windows have zero gap, use your manoeuvre margins by default and do not change phase approvals. Only phases with complete X and Y data are plotted. Motor periods and performance exclusions are removed. Choose **Filters** to limit boeg, mode, sails, wind range and within-phase variation.
   - Hover over a point to preview the interval. Click to select it. Arrows and Enter work when the plot has focus. Drag a rectangle to highlight multiple intervals without replacing the time selection. **Tabel**, **CSV** and **Vergelijk met rest** use those exact phases. The group comparison uses a mean over fully measured phases per channel. A rectangle is temporary and clears on a new time selection, navigation or a settings change.
   - **Snellere referentie** searches the filtered session for a faster non-overlapping phase of the same duration, sail configuration, mode and tack. It requires complete speed and wind data and a consistent tack. Rank by squared differences in TWS and absolute TWA scaled by 1 kn and 3° respectively, with those limits also acting as cutoffs. VMG comparison is restricted to upwind and downwind. Check sea state and current separately. Review the suggested pair before saving A and B. The overlay aligns elapsed seconds, keeps missing samples blank, and does not stretch either interval.
   - The analysis views can generate the initial phases and save a version in one action, keeping the time selection. Pending calibration, changed instrument settings and stale phases still need explicit resolution. Analysis-specific filters are separate from replay.

2. **Events** — place starts, finishes, marks and sail changes at the map/time cursor. Mark selected intervals as races, training or motoring. Edit, undo deletion and export events.
3. **Fases** — generate non-overlapping windows of equal duration. Set the length, gap between windows, time before and after a manoeuvre, and whether to use racing time only. The phase list shows the full set of candidates, including upwind and reaching. A new session starts with steady-sailing filters (minimum boat speed, limits on variation, BSP/polar and VMG%), so drifting and waiting do not enter the analysis. The page and the analysis bar show how many phases count, such as “160 van 267 fases”. Clear the filters, restore the defaults, or save your own as the default for the boat. Existing sessions keep the filters they had. Approving covers every phase that passes the filters, across all pages. Then narrow the list by within-phase variation in heading, boat speed, true wind angle and true wind speed, or by performance relative to a polar. Changing a quality filter preserves the original window boundaries. Regenerate an older session explicitly to use the new method. Saved analysis versions retain their original phases.
4. **Kalibratieparen** — review tacks/gybes one at a time, with suggested stable before/after windows, draggable boundaries and aligned BSP, AWA, TWD and heel traces. Add or move a missed manoeuvre at the map/time cursor. Reserve pairs for independent wind validation; overlapping fitting windows are excluded. Coverage, stability, opposite tacks, sail changes and invalid data govern eligibility. Approval or skipping for calibration does not remove poor performance from analysis.
5. **Kalibratie** — compare logged, active and proposed values on identical references, then apply or revert. The readiness summary shows phase freshness, approved pairs and instrument consistency. Unapplied drafts must be applied or explicitly replaced by the active calibration before **Sessie opslaan & analyseren** creates a frozen input version.
6. **Prestatie, Race and Data** — views with shared filters: speed/VMG, comparing groups, XY/correlations, polar, sails, prestart, manoeuvres, wind, the phase table, day charts, distributions and insights. For prestart, enter the two line endpoints for the selected gun to see distance and a projected crossing time based on COG/SOG. Slow periods can be paired with a faster reference under comparable sail, tack, mode, TWS and TWA.
7. **Rapport** — the day report is there the first time you open it: conclusions, day overview, distributions, events and tracks per race, leg averages, upwind and downwind performance (by tack, by sail, higher and lower mode, trim while on target) and calibration (BSP and current, AWA and MHU offset, TWD per turn). Every section gets a draft comment written from its own numbers. It stays marked as draft, also in the export, until you press **Klopt** or edit it. **Dagrapport vernieuwen** sets the window, sections, language (English or Dutch), author and first race number, and keeps every text you wrote or approved. Tables and graphs can be changed in place: **Tabel aanpassen** hides columns and rows, **Grafiek aanpassen** changes axes, colour, trend and phase filters and redraws the graph, **Verberg** hides either, and **Eigen tabel** adds a table you fill in yourself or paste from Excel. Nothing is thrown away: hidden parts can be shown again, changes survive a renewal, and columns and axes can be kept for later reports of the boat. Calculated numbers cannot be typed over. The outline beside the report shows which texts still need checking. Export to Word, PDF or HTML. Turn windows follow RaceReplay: 30 s ending 20 s before and 46 s after the turn, or the windows stored in the event file.

**Seizoen** has the same graphs over every stored day: **Snelheid & VMG** with a table per day and per tack, **Vergelijken**, **Polar** with sailed against target values, and **XY & correlaties** including the correlation within a day. Filter by period, race, sail, tack and wind. Boats are never mixed. Percentages from different polars are not comparable, so you can recalculate all days against one polar; this uses phase averages and leaves the stored days unchanged. No log needs to be open.

**Seizoen → Targets** proposes upwind and downwind targets from what the boat sailed, starting from any polar (an ORC polar will do). Phases are expressed relative to the polar at their own wind speed and joined into runs of about two minutes. Per day and tack the best third counts; both tacks weigh the same, and every day with enough runs counts once. With few days the proposal stays closer to the polar. Tick or edit rows, then save them as the boat polar (the previous one can be restored under **Bootinstellingen**) or export them for Expedition. The advice shows what was achieved, not the optimum of the boat, and inherits any speed or wind calibration error.

**Seizoen → Regattarapport** makes one report over all days of an event. It proposes events from race days of one boat that lie close together; you choose the days, race numbers, one polar for every day, and an earlier event to compare with in the same wind. The report has conclusions with a list for the next regatta, the days and races, upwind and downwind per day, per 2 kn of wind, per tack and per sail, trim while on target, starts, manoeuvres and the instrument corrections each day asks for. Texts, tables and graphs work as in the day report, and so do Word, PDF and HTML. The drafts only name a difference that is larger than the scatter between phases explains. Reports are kept in this browser, in the project backup and, when you are logged in, on the site.

Each boat owns channel mapping, units/sign conversion, phase defaults, polars, sails, calibration history and custom formulas. Every session snapshots a profile version. Updating a boat does not silently change its old sessions. New logs start with zero additional calibration, avoiding double correction after an instrument setting was already changed onboard.

## Persistence and backup

IndexedDB stores the workspace index and complete sessions in atomic transactions. Save status changes only when a transaction commits. Session IDs are independent of boat name/date, so multiple sessions on one day remain separate. Autosave includes source text, processed-grid raw arrays, events, active/draft calibration, reviews, formulas, notes, selections and view state, plus saved analysis versions and report snapshots. The legacy season database remains separate and is restored without losing existing entries.

**Projectbackup** exports all boats and sessions, plus the season database and the regatta reports. **Project importeren** validates the whole file and restores boats/sessions as new copies. Restored analysis versions and report references are remapped together to the new boat/session IDs.

### Open the same session on another computer

Open the session on the first computer and choose **Online sessie → Sessie online zetten**. Once the first upload finishes, choose **Privélink kopiëren**. Open that link on the other computer. Both devices retain the session in their local session list and synchronize subsequent edits. Each private link grants read and edit access to one complete session, including its original logs, boat settings, calibration and reports.

SailLens saves locally first and uploads changed data in the background. The online status shows when you can switch devices. If both computers edit the same revision, **Online versie ophalen en lokale kopie bewaren** opens the newer online revision and keeps that computer's work as a separate local session.

### Everything on every computer

Set the environment variable `SAILLENS_PASSWORD` (at least 10 characters) on the server. Log in with that password under **Beheer → Online sessies**, once per browser. From then on everything travels by itself in both directions: sessions with a log, boats with their polars, sails, formulas and calibration history, season days, and regatta reports. Everyone who logs in works with the same data. Without a login everything stays in this browser.

Every computer keeps a full copy, so work goes on without a connection and is sent later. When the browser has less than about 400 MB left, older sessions stay on the site and are downloaded when opened.

Deleting a session, season day or report deletes it on every computer. A deleted session can be put back under **Lijst beheren**. **Van de lijst halen** only takes a session off the shared list; computers that have it keep it.

When two computers change the same thing before either has synchronized: boat settings are merged per setting and the later edit counts where both changed the same one; a regatta report keeps the online version and saves the other as a copy; the latest calculation of a season day counts; for a session you choose, as described above.

These stay on one computer: the example session, sessions without a log, the cursor, open tab and active boat, the theme, the loose sail chart, and a season file linked on disk.

The server exchanges the password for the key of the shared list and limits wrong attempts. Changing the password gives the list a new key, so every browser has to log in again. It does not revoke the private links of sessions somebody already opened.

## Custom variables

The restricted expression parser does not execute JavaScript. Use channel names, `[VMG%]` for names with punctuation, or `raw.BSP` for an original logged channel. Examples:

- `BSP * cosD(TWA)` — signed wind-axis velocity, unit `kn`.
- `100 * BSP / Target_BSP` — relative target speed, unit `%`.
- `angleDiff(TWD, raw.TWD)` — change in wind direction, unit `deg`.

Functions: `abs`, `sqrt`, `min`, `max`, `clamp`, `sinD`, `cosD`, `tanD`, `atan2D`, `wrap180`, `wrap360`, `angleDiff`, `if`, `coalesce`. Arithmetic, comparisons and boolean operators are supported. Dependencies are ordered; cycles, duplicate/reserved names and malformed expressions are rejected. Missing input, non-finite results and division by zero remain missing. Units are explicit metadata, with angle/boolean type checks; arbitrary formulas do not have automatic dimensional inference.

## Data conventions and limits

- The analysis grid is one second. Subsecond observations are averaged, circularly for angular channels. The manoeuvre review also plots original timestamped observations for one source channel at a time.
- Canonical speeds use knots, angles degrees and positions decimal degrees. Boat mappings specify source channel, target channel, scale and offset. No arbitrary-header unit guessing occurs.
- Explicit timestamp zones and Unix/FILETIME timestamps become UTC. Timezone-free clocks retain their source clock; log/event offsets align them. The additional event shift is in seconds. Display offset changes labels, not measurements.
- Imported gaps retain sample age and observation count. Maximum held age defaults to two seconds. Invalid intervals affect all downstream performance/calibration calculations without modifying the source.
- Calibration review and performance review are independent. Re-detection does not transfer approvals to different phase boundaries. Old exclusions remain visible and reversible.
- Without an independent polar or logged targets, absolute data remains available but target percentages are unavailable. Learned polars are opt-in engine functionality and are not independent evidence of performance.
- Instrument-calibration changes during a session are flagged explicitly and block applying one whole-session correction. Split/select a constant-configuration session and record the baseline. Inspect BSP residuals by speed, heel and tack, compare an extra speedo on common windows, and export the candidate additive heel corrections as CSV. Entering corrections in the instruments is a separate step.
- Calibration estimates depend on suitable references, current assumptions, heading/leeway conventions and sufficiently varied conditions. A calibration score is a diagnostic heuristic. A/B and model associations do not prove causality.
- A season opens from the RaceReplay phase table (`.xlsx`, `.csv` or tab-separated text, with the columns Tack, StartTime, Duration, TWS, TWA and BSP), from the Access `T_Phase` export, or from a SailLens season file. Averages over both tacks (`PortStbd`) and exact duplicates are left out.
- When the event file holds RaceReplay's own list of tacks and gybes, their averaging windows and rejections are used. Without it, the loss runs from 20 s before to 46 s after the turn, and a manoeuvre is not counted when the course before and after does not match. Rejected manoeuvres stay visible with the reason.
- Legacy season import validates conflicts and never silently replaces a different record. Original season summaries alone do not reconstruct raw logs. Whole projects do.

## Build and test

```sh
npm ci
python3 build.py
npm test
node tests/smoke.js
python3 build.py --check
```

Production has no JavaScript dependencies. Development dependencies support DOM workflow tests with IndexedDB. The regression suite covers timezones, CSV variants, sample aggregation/gaps, calibration, session isolation, formulas/dependencies, review purpose, slow-time denominators, imports, backup/restore, save failures, navigation and reload. DOM tests mock canvas rendering and therefore do not replace a visual browser check. Synthetic fixtures and the built-in demo are used; real-boat calibration accuracy still needs representative logs and hand-checked references.

## Deploy

The Dockerfile runs the Python HTTP service on `$PORT`. It serves the built HTML and stores online sessions in SQLite on the persistent `/data` volume. Railway follows `main`. Commit `SailLens.html` together with its sources. GitHub Actions runs the regression suite and checks that the generated file is current.
