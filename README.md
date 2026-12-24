# Galaxy Studio · English Edition (CE40U / Ultimate Legend)

An English-translated, static WebHID mirror of **[Galaxy Studio](https://ce40u.michong.vip/)** (synced with **CN Web Driver 0.29.4**) with a built-in **Read-Only Lock** safety guard and a collapsible **Game Tuning Guide** side panel.

> **Credit:** All controller firmware, WebHID protocols, artwork, and original design are by **Galaxy** ([https://ce40u.michong.vip/](https://ce40u.michong.vip/)).

## Features
- **Full English UI (CN 0.29.4 parity):** Translated Classic Equation Ultra (CE40U), Ultimate Legend (`L94` / `0.29.4` and `LC1`–`LC7` / `0.29.3`), and shared modules with firmware-verified stick-tuning terminology (`ADC Hysteresis Grade`, `Smoothing Window`, `Flick Bypass Threshold`, `Radial/Angular Stability`, `Step (Output Hysteresis)`, `Anti-Snapback`, `Cubic Bezier`, `Turbo (Hold-to-Repeat)`).
- **Ultimate Legend 0.29.4 Additions:**
  - **Native Button Mapping & Macro Editor:** Interactive SVG layout + portable grid for 16 standard buttons (dual-key combos, keyboard mapping, 1–30/s semi/full-auto Turbo) and 6 extra buttons (`M1, M2, LM, RM, LK, RK`) with up to 20-step macros and live gamepad/keyboard recording.
  - **Factory Button Mapping:** Open stock ZDU01 controllers directly for button/combo/macro editing without flashing custom firmware.
  - **Trigger Deadzone & Trigger Calibration:** Auto-saving LT/RT deadzones (saves to the boot profile ~0.5 s after adjusting pauses) with a 7% minimum micro-switch recommendation and dedicated 3-press travel calibration.
  - **Unified Stick Feel Sliders & Live Sync:** Coalesced auto-apply/live-sync across tuning panels (drains safely before page switches/disconnect) plus zoomed nonlinear Flick Bypass slider (`4–64` gets half the track).
- **Read-Only Lock (ON by default):** Blocks all HID writes, live-sync auto-save timers, empty-profile 7% trigger initialization, slot switches, calibration writes, and mapping/trigger/light writes until explicitly unlocked in the top bar. Locked edits are never replayed later. Destructive actions (Reset Calibration, Restore Default Feel, Delete Profile, Import Config overwrite) require confirmation when unlocked.
- **Share Codes (Optional Per-Tab Export / Import):** Short binary-packed `GS1-…` copy-paste codes (with CRC-16 checksum and strict schema/firmware/tag gating) located on the **Share Codes** tab right after **Lighting** (and accessible via **Preview Share Code** before connecting). Never includes calibration data. Checkboxes let you import only the tabs you want (Stick Feel, Left Stick, Right Stick, and Profile Name on by default; Response Curves, Triggers, Turbo, and custom-only Button Mapping & Macros off by default), cross-import CE40U ↔ Ultimate Legend shared tabs safely, copy a backup code, and choose live-only or replace Profile 1–4.
- **Standalone Reference Tabs:** Top-bar **What's New** (`0.29.4 vs 0.29.3`), **All Settings** (filterable reference wall), and **Tuning Guide** (**FPS**, **Racing**, **Rocket League**) drawers.
- **Firmware Safety:** Upstream server-only endpoints (`/api/releases`, `/api/transfer/`, `/stage2/`, `/api/shortcut`) are locked out so there are zero 404 errors on static hosting. Use the **Firmware Updates (External)** button (or visit [https://ce40u.michong.vip/](https://ce40u.michong.vip/) directly) for firmware flashing or Factory recovery.

## Browser Requirements
- Desktop **Chrome** or **Edge** (WebHID over HTTPS or `localhost`).
- Switch your controller to **XBOX mode** and connect via a USB data cable before clicking **Connect Controller**.

## Zero-Build Deployment
This repository contains pure static HTML, CSS, and ES modules (`index.html` at the repository root with `.nojekyll`). Serve it with any static HTTPS host or deploy directly with GitHub Pages (`main` branch, `/ (root)`).
