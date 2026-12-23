# Galaxy Studio · English Edition (CE40U / Ultimate Legend)

An English-translated, static WebHID mirror of **[Galaxy Studio](https://ce40u.michong.vip/)** with a built-in **Read-Only Lock** safety guard and a collapsible **Game Tuning Guide** side panel.

> **Credit:** All controller firmware, WebHID protocols, artwork, and original design are by **Galaxy** ([https://ce40u.michong.vip/](https://ce40u.michong.vip/)).

## Features
- **Full English UI:** Translated Classic Equation Ultra (CE40U), Ultimate Legend, and shared modules with firmware-verified stick-tuning terminology (`ADC Hysteresis Grade`, `Smoothing Window`, `Flick Bypass Threshold`, `Radial/Angular Stability`, `Step (Output Hysteresis)`, `Anti-Snapback`, `Cubic Bezier`, `Turbo (Hold-to-Repeat)`).
- **Read-Only Lock (ON by default):** Blocks all HID writes, auto-save timers, slot switches, calibration writes, and mapping/trigger/light writes until explicitly unlocked in the top bar. Destructive actions (Reset Calibration, Restore Default Feel, Delete Profile) require confirmation when unlocked.
- **Game Tuning Guide Side Panel:** Collapsible read-only drawer covering Universal Setup & real firmware math plus recommended profiles for **FPS**, **Racing**, and **Rocket League**.
- **Firmware Safety:** Upstream server-only endpoints (`/api/releases`, `/api/transfer/`, `/stage2/`, `/api/shortcut`) are locked out so there are zero 404 errors on static hosting. Use the **Firmware Updates (External)** button (or visit [https://ce40u.michong.vip/](https://ce40u.michong.vip/) directly) for firmware flashing or Factory 1.09 recovery.

## Browser Requirements
- Desktop **Chrome** or **Edge** (WebHID over HTTPS or `localhost`).
- Switch your controller to **XBOX mode** and connect via a USB data cable before clicking **Connect Controller**.

## Zero-Build Deployment
This repository contains pure static HTML, CSS, and ES modules (`index.html` at the repository root with `.nojekyll`). Serve it with any static HTTPS host or deploy directly with GitHub Pages (`main` branch, `/ (root)`).
