# Changelog

## 1.5.1 (2026-12-28)

### Fixed

- **The window no longer freezes during Analyze or Clean.** The cleaner walked and deleted files in one blocking pass; on a PC with a few hundred thousand cache files the window stopped responding for close to a minute. The walk is now asynchronous. Measured on one machine: Analyze went from 53 s with a 52 s stall to 22 s with stalls under 0.1 s.
- **NodeMend starts when an older settings folder is still present.** If both `%APPDATA%\tidywin` and `%APPDATA%\nodemend` existed, the app exited at once with code 4. The new folder is now used, the old one is left untouched, and NodeMend's own small files are copied across once if the new folder lacks them. The machine-wide folder under `%ProgramData%` keeps the strict check.
- **Cancel works for every task**, including Analyze, Clean, diagnostics, the Windows Update check and the app-update list. A cancelled or timed-out app-update check no longer reads as "all up to date".
- **Windows scripts that never answer are stopped** after a time limit instead of leaving the dashboard waiting for ever. Emptying the Recycle Bin has no limit, so it is never cut off part-way.
- **Only one clean runs at a time.** Automatic cleaning gives way to a clean you start and to any other task.
- "Clean selected" is unavailable until Analyze has measured something.
- Opening Uninstall no longer locks the rest of the app while the program list loads.

### Changed

- Sidebar grouped into "Free up space", "Look after Windows" and "Protect and recover".
- The activity log is a one-line status bar with the running task, a timer and Cancel; it opens to the full log on request.
- The dashboard shows memory and disk figures at once and adds a "Needs attention" card.
- The cleaner fills in each category's size as it is measured.
- Health & Repair describes each tool in plain words with its usual duration.
- Questions and notices use in-app dialogs; destructive questions default to Cancel.
- Recovery, Disk Analyzer, Privacy, Performance, Smart Cleaning, Cloud Folders and VPN Setup have proper forms and readable results.

### Tests

- `npm test` runs every suite. New: a cleaner test on a temporary fixture (junctions, hard links, age and name rules, cancel, the single-clean lock) and an interface test (dialogs, navigation, status bar, cancellable scan).

## 1.5.0 (2026-11-09)

- NodeMend becomes free and open source (GPL-3.0-or-later) with every feature unlocked.
