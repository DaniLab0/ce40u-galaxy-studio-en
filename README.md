# Galaxy Studio · English Edition (CE40U / Ultimate Legend)

An English-translated, static WebHID mirror of **[Galaxy Studio](https://ce40u.michong.vip/)** (synced with **CN Web Driver 0.4**) with a built-in **Read-Only Lock** safety guard, **Share Codes**, and collapsible **What's New / All Settings / Tuning Guide** reference panels.

> **Credit:** All controller firmware, WebHID protocols, artwork, and original design are by **Galaxy & Ralmia** ([https://ce40u.michong.vip/](https://ce40u.michong.vip/)).

## Features
- **Full English UI (CN 0.4 parity):** Translated Classic Equation Ultra (`CE40U` through `0.4`), Ultimate Legend (`ZDU01` through `0.4` / `L30`, `L95`, `L94`/`L9M`/`L9R`, `LC1`–`LC7`), and shared modules with firmware-verified stick-tuning terminology (`ADC Hysteresis Grade`, `Smoothing Window`, `Flick Bypass Threshold`, `Radial/Angular Stability`, `Step (Output Hysteresis)`, `Anti-Snapback`, `Cubic Bezier`, `Turbo (Hold-to-Repeat)`).
- **CN 0.4 Additions:**
  - **Custom Center (`Calibration → Custom Center`):** Interactive resting-center fine-tuning (`±5%` Classic / `±10%` Legend, up to **`±50%` on Center T2**), live zoomed scope with integrated 32-direction Outer-Ring Test, Auto-Zero from 512 resting samples, AC04 frame inspection, Undo/Restore Previous, and explicit Save to Profile 1–4.
  - **Onboard 10-Point Response Curves:** Switch between 8-point and 10-point curves (`u2-curves.js` encoded onboard) with live resampling, preset scaling, and Reset Even Inputs.
  - **Shift Layer (`Stick Feel → Shift Layer`):** Secondary Right Stick feel preset held via `LB`, `LT`, `RB`, or `RT` (with persistent 4-slot storage on Ultimate Legend `0.4` and its own Sampling Algorithm toggle).
  - **Rumble `R2` (`Stick Feel → Rumble`, Ultimate Legend):** Independent Left/Right motor intensity sliders, Mute Both, Restore Defaults, and short self-test pulses (guarded by Read-Only Lock).
  - **Trigger `T1` (`Deadzone & Curves → Trigger Deadzone` & `Calibration → Trigger Calibration`, Ultimate Legend):** Long/Short travel toggle, `0–100%` start/full-output endpoints, guided calibration, and Restore Auto-Detect.
  - **Connection Repair & Read Factory Center:** One-click WebHID reconnect helper (no `/api/tools/*` executable download on static hosting) plus read-only Classic `0x15` factory 4-axis count viewer.
  - **Additional 0.4 Controls & Fixes:** Experimental **G / H** grades, **Sampling Algorithm** (`Standard` / `Precision`), **Low-Latency Mode 2.0**, interrupted profile-switch pause guard (`protectedSlot`), removal of legacy Return Damping (`flags & 2`), and updated Classic USB name (`经典方程 Galaxy`).
- **CN 0.3 Additions Kept Intact:** **Outer Rim Test** (32 directions, avg error %, `Min reach %`), **Restore Defaults** top-bar button, **M3 / M4** Legend native button mapping & 20-step macros (`Diagram / List` view), **Advanced Calibration** 4-step wizard with `#labAdvancedNotice` modal, **Turn Off All Turbo**, explicit **Apply** buttons, and `LC7` output trace.
- **Read-Only Lock (ON by default):** Blocks all HID writes, Rumble `R2` pulses, Custom Center previews/saves, Trigger `T1` learning/saves, factory resets, slot switches, calibration writes, and button remaps until explicitly unlocked in the top bar.
- **Share Codes (Optional Per-Tab Export / Import):** Short binary-packed `GS1-…` copy-paste codes (CRC-16 checksum, strict schema/firmware gating updated for **`0.4`**, `G`/`H` grades, and automatic 10-point → 8-point resampling on export; skips legacy triggers on `Trigger T1` firmware). Never includes calibration data.
- **Standalone Reference Tabs:** Top-bar **What's New** (`0.4 vs 0.3`), **All Settings** (`Reference · 0.4`), and **Tuning Guide** (**FPS**, **Racing**, **Rocket League**) drawers.
- **Firmware Safety:** Upstream server-only endpoints (`/api/releases`, `/api/authorize/`, `/api/transfer/`, `/stage2/`, `/api/shortcut`, `/api/tools/*`) are locked out so there are zero 404 errors on static hosting. Use **Official Updater ↗** (or visit [https://ce40u.michong.vip/](https://ce40u.michong.vip/) directly) for firmware flashing or Factory `1.09` / `1.24` recovery.

## Browser Requirements
- Desktop **Chrome** or **Edge** (WebHID over HTTPS or `localhost`).
- Switch your controller to **XBOX mode** and connect via a USB data cable before clicking **Connect Controller**.

## Zero-Build Deployment
This repository contains pure static HTML, CSS, and ES modules (`index.html` at the repository root with `.nojekyll`). Serve it with any static HTTPS host or deploy directly with GitHub Pages (`main` branch, `/ (root)`).
