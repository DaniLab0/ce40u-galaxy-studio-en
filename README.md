# Galaxy Studio · English Edition (CE40U / Ultimate Legend)

An English-translated, static WebHID mirror of **[Galaxy Studio](https://ce40u.michong.vip/)** (synced with **CN Web Driver 0.3**) with a built-in **Read-Only Lock** safety guard, **Share Codes**, and collapsible **What's New / All Settings / Tuning Guide** reference panels.

> **Credit:** All controller firmware, WebHID protocols, artwork, and original design are by **Galaxy** ([https://ce40u.michong.vip/](https://ce40u.michong.vip/)).

## Features
- **Full English UI (CN 0.3 parity):** Translated Classic Equation Ultra (`CE40U` through `0.3`), Ultimate Legend (`L30` / `0.3`, `L95` / `0.29.5`, `L94`/`L9M`/`L9R` / `0.29.4`, and `LC1`–`LC7` / `0.29.3`), and shared modules with firmware-verified stick-tuning terminology (`ADC Hysteresis Grade`, `Smoothing Window`, `Flick Bypass Threshold`, `Radial/Angular Stability`, `Step (Output Hysteresis)`, `Anti-Snapback`, `Cubic Bezier`, `Turbo (Hold-to-Repeat)`).
- **CN 0.3 Additions:**
  - **Outer Rim Test (`Calibration → Outer Rim Test`):** Live 32-direction sweep graph showing outer rim error and minimum reach (`0%` to `15%+`) once all 32 directions fill, via USB trace or standard Gamepad API.
  - **Restore Defaults:** Highlighted top-bar button with confirmation dialog and 16-button readback (Classic `RS1` or Legend `L9R` / `L95` / `L30`; blocked while Read-Only Lock is ON).
  - **Expanded Legend Native Mapping & Macros:** Adds `M3` (Left Triangle, Toggle Lights) and `M4` (Right Triangle, NS Screenshot) alongside `M1, M2, LM, RM, LK, RK`, Diagram / List toggle, inline SVG icons, live readout bar (Controller Output + browser-detected keyboard keys), mobile QWERTY key rows, and explicit **Save** on the keyboard picker.
  - **Dual-Mode Calibration & Explicit Apply:** 3-circle Factory Calibration plus 4-step **Advanced Calibration** (`Calibration → Advanced Calibration`) on both Classic CE40U and rebuilt Ultimate Legend `0.3` (`0xf0..0xff`), 3-press Trigger Calibration, and explicit **Apply Settings** / **Apply & Verify** / **Apply Turbo** / **Save Name** buttons (CN 0.3 removed live-sync auto-save).
  - **Version Ordering:** Firmware `0.3` is release `30` (ordered after `0.29.x`) across both `u2-iap-update.js` and `share-codes.js`.
- **Read-Only Lock (ON by default):** Blocks all HID writes, factory resets, slot switches, calibration writes, and mapping/trigger/light writes until explicitly unlocked in the top bar. Destructive actions require confirmation when unlocked.
- **Share Codes (Optional Per-Tab Export / Import):** Short binary-packed `GS1-…` copy-paste codes (with CRC-16 checksum and strict schema/firmware/tag gating, supporting up to `0.3`) located on the **Share Codes** tab right after **Lighting** (and accessible via **Preview Share Code** before connecting). Never includes calibration data. Checkboxes let you import only the tabs you want (Stick Feel, Left Stick, Right Stick, and Profile Name on by default; Response Curves, Triggers, Turbo, and custom-only Button Mapping & Macros off by default), cross-import CE40U ↔ Ultimate Legend shared tabs safely, copy a backup code, and choose live-only or replace Profile 1–4.
- **Standalone Reference Tabs:** Top-bar **What's New** (`0.3 vs 0.29.4`), **All Settings** (`Reference · 0.3`), and **Tuning Guide** (**FPS**, **Racing**, **Rocket League**) drawers.
- **Firmware Safety:** Upstream server-only endpoints (`/api/releases`, `/api/authorize/`, `/api/transfer/`, `/stage2/`, `/api/shortcut`) are locked out so there are zero 404 errors on static hosting. Use the **Firmware Updates (External)** button (or visit [https://ce40u.michong.vip/](https://ce40u.michong.vip/) directly) for firmware flashing or Factory `1.09` / `1.24` recovery.

## Browser Requirements
- Desktop **Chrome** or **Edge** (WebHID over HTTPS or `localhost`).
- Switch your controller to **XBOX mode** and connect via a USB data cable before clicking **Connect Controller**.

## Zero-Build Deployment
This repository contains pure static HTML, CSS, and ES modules (`index.html` at the repository root with `.nojekyll`). Serve it with any static HTTPS host or deploy directly with GitHub Pages (`main` branch, `/ (root)`).
