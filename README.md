# Galaxy Studio · English Edition (CE40U / Ultimate Legend / ZDDS4)

An English-translated, static WebHID mirror of **[Galaxy Studio](https://ce40u.michong.vip/)** (synced with **CN Web Driver 0.42**) with a built-in **Read-Only Lock** safety guard, **Share Codes**, and collapsible **What's New / All Settings / Tuning Guide** reference panels.

> **Credit:** All controller firmware, WebHID protocols, artwork, and original design are by **Galaxy & Ralmia** ([https://ce40u.michong.vip/](https://ce40u.michong.vip/)).

## Features
- **Full English UI (CN 0.42 parity):** Translated Classic Equation Ultra (`CE40U` through `0.41`), Ultimate Legend (`ZDU01` through `0.41`, including `0.4`, `0.3`, and earlier `0.29.x` builds), and **ZDDS4** (stock reader/editor + Galaxy `0.41 D2–D4` / `0.42 D4` support) with consistent English stick-tuning terminology (`ADC Hysteresis Grade`, `Smoothing Window`, `Flick Bypass Threshold`, `Radial/Angular Stability`, `Step (Output Hysteresis)`, `Anti-Snapback`, `Cubic Bezier`, `Turbo (Hold-to-Repeat)`).
- **CN 0.42 Additions (ZDDS4):**
  - **3-Controller Overview & Connection Guide:** Adds a **ZDDS4** card alongside Classic CE40U and Ultimate Legend (Dark & Light teal theme) with `zdds4-front.png` and `zdds4.svg`.
  - **Stock ZDDS4 Viewer & Editor (`zdds4-stock.js`):** Reads profiles `1–4`, button mappings, turbo, up to 20-step extra-button macros, stick deadzones, LT/RT Long/Short trigger travel, 3-zone lighting, and wired USB polling rate (`250–8000 Hz`). Edits require **Read-Only Lock** OFF, active slot, and verified stock `v1.1.0` firmware. Includes live Gamepad API input monitoring plus JSON/CSV export.
  - **Galaxy 0.42 D4 Support:** Recognizes `D42–D45` firmware tags (`0.41 D2–D4` and `0.42 D4`) via the existing Legend/Galaxy tuning workspace.
  - **CE40U & Ultimate Legend Firmware Unchanged:** Both remain on `0.41` (no new CE40U/ZDU01 firmware releases in `0.42`).
- **CN 0.41 Additions:**
  - **Expanded Two-Layer Center Calibration:** Advanced Calibration now supports **±15% per axis** with independent sampling. **Custom Center** takes priority; clearing it restores the saved Advanced Center backup. Both layers save per profile across power cycles.
  - **Factory Calibration Reset Notice:** Completing Factory Calibration resets Custom Center, Advanced Center, and measured outer rim values across all four profiles.
  - **Legend Slot Linking, Profile Management & Save Diagnostics:** Aligns Galaxy profiles with matching onboard slots, lets you rename/delete other saved onboard profiles, adds a live save-status banner with **Copy Error Details**, and improves lighting power/brightness handling.
  - **Classic CE40U Macros & Slot Sync:** Notes upstream `0.41` support for up to 20-step macros on back paddles/extra shoulder buttons and automatic button/paddle slot sync across profile switches and power cycles.
- **CN 0.4 Additions Kept Intact:**
  - **Custom Center (`Calibration → Custom Center`):** Interactive resting-center fine-tuning (`±5%` Classic / `±10%` Legend, up to **`±50%` on Center T2**), live zoomed scope with integrated 32-direction Outer-Ring Test, Auto-Zero from 512 resting samples, AC04 file viewer, Undo/Restore Previous, and explicit Save to Profile 1–4.
  - **Onboard 10-Point Response Curves:** Switch between 8-point and 10-point curves (saved onboard) with live resampling, preset scaling, and Reset Even Inputs.
  - **Shift Layer (`Stick Feel → Shift Layer`):** Secondary Right Stick feel preset held via `LB`, `LT`, `RB`, or `RT` (with persistent 4-slot storage on Ultimate Legend `0.4+` and its own Sampling Algorithm toggle).
  - **Rumble `R2` (`Stick Feel → Rumble`, Ultimate Legend):** Independent Left/Right motor intensity sliders, Mute Both, Restore Defaults, and short self-test pulses (guarded by Read-Only Lock).
  - **Trigger `T1` (`Deadzone & Curves → Trigger Deadzone` & `Calibration → Trigger Calibration`, Ultimate Legend):** Long/Short travel toggle, `0–100%` start/full-output endpoints, guided calibration, and Restore Auto-Detect.
  - **Connection Repair & Read Factory Center:** One-click WebHID reconnect helper (tool downloads remain disabled on static hosting) plus read-only Classic factory 4-axis count viewer.
  - **Additional 0.4 Controls & Fixes:** Experimental **G / H** grades, **Sampling Algorithm** (`Standard` / `Precision`), **Low-Latency Mode 2.0**, interrupted profile-switch overwrite guard, removal of legacy Return Damping, and updated Classic USB name (`经典方程 Galaxy`).
- **CN 0.3 Additions Kept Intact:** **Outer Rim Test** (32 directions, avg error %, `Min reach %`), **Restore Defaults** top-bar button, **M3 / M4** Legend native button mapping & 20-step macros (`Diagram / List` view), **Advanced Calibration** 4-step wizard with guided prompts, **Turn Off All Turbo**, explicit **Apply** buttons, and live output trace.
- **Read-Only Lock (ON by default):** Blocks all HID writes, auto-saves, onboard slot syncs, Rumble `R2` pulses, Custom Center previews/saves, Trigger `T1` learning/saves, factory resets, slot switches, calibration writes, and button remaps until explicitly unlocked in the top bar.
- **Share Codes (Optional Per-Tab Export / Import):** Short binary-packed `GS1-…` copy-paste codes (CRC-16 checksum, strict schema/firmware gating updated for **`0.41`**, `G`/`H` grades, and automatic 10-point → 8-point resampling on export; skips legacy triggers on `Trigger T1` firmware). Never includes calibration data.
- **Standalone Reference Tabs:** Top-bar **What's New** (`0.41 vs 0.4`), **All Settings** (`Reference · 0.41`), and **Tuning Guide** (**FPS**, **Racing**, **Rocket League**) drawers.
- **Firmware Safety:** Firmware flashing, tool downloads, and online server features remain disabled on this static mirror so there are zero 404 errors on static hosting. Use **Official Updater ↗** (or visit [https://ce40u.michong.vip/](https://ce40u.michong.vip/) directly) for firmware flashing or Factory `1.09` / `1.24` recovery.

## Browser Requirements
- Desktop **Chrome** or **Edge** (WebHID over HTTPS or `localhost`).
- Switch your controller to **XBOX mode** and connect via a USB data cable before clicking **Connect Controller**.

## Zero-Build Deployment
This repository contains pure static HTML, CSS, and ES modules (`index.html` at the repository root with `.nojekyll`). Serve it with any static HTTPS host or deploy directly with GitHub Pages (`main` branch, `/ (root)`).
