// Help tooltips for dropdowns, sliders, and 0.41 controls.
// Read-only UI overlay. Never touches HID packets, values, or event handlers.

const STEP_OPTS = {
  '1': 'Off. Every stick movement passes straight through with no filtering.',
  '2': 'Hides tiny 1-count sensor flicker (~0.003%).',
  '4': 'Clears light jitter (~0.012%) while keeping slow aiming smooth.',
  '8': 'Common pick for movement sticks (~0.024%).',
  '16': 'Steadier (~0.049%), though very slow aiming starts to feel slightly notched.',
  '32': 'Blocks heavy shake (~0.098%). You will feel noticeable steps when moving slow.',
  '64': 'Very coarse (~0.195%). Small movements jump in chunks.',
  'custom': 'Type any whole number from 1 to 255 (1 turns it off; higher = stronger shake filter).'
};

const SNAP_OPTS = {
  '0': 'Off. Fastest side-to-side reversals, no bounce filtering.',
  '1': 'Light: Catches small spring bounce (~10 ms recovery ramp starting at 50% output).',
  '2': 'Adaptive: Adjusts automatically to how hard the stick snaps back (~12 ms dynamic).',
  '3': 'Strong: Stops heavy bounce (~20 ms mute starting from 0% output). Can delay fast back-and-forth flicks.'
};

const WINDOW_OPTS = {
  '1': 'Off (no averaging). Fastest feel, raw sensor noise included.',
  '2': '2 samples averaged. Slight cleanup (0.25 ms @ 8 kHz, 0.031 ms @ 64 kHz, 0.016 ms @ 128 kHz).',
  '4': '4 samples averaged. Light smoothing (0.50 ms @ 8 kHz, 0.063 ms @ 64 kHz, 0.031 ms @ 128 kHz).',
  '8': '8 samples averaged. Steadier (1.0 ms @ 8 kHz, 0.125 ms @ 64 kHz, 0.063 ms @ 128 kHz).',
  '16': '16 samples averaged. Noticeably smoother (2.0 ms @ 8 kHz, 0.25 ms @ 64 kHz, 0.125 ms @ 128 kHz).',
  '32': '32 samples averaged. Heaviest smoothing (4.0 ms @ 8 kHz, 0.50 ms @ 64 kHz, 0.25 ms @ 128 kHz).'
};

const RADIAL_OPTS = {
  '0': 'Off. Stick push depth goes through unchanged.',
  '1': 'Light (0.125 ms / 125 µs time constant). Trims tiny wobble when holding partial push or tracing circles.',
  '2': 'Medium (0.25 ms / 250 µs). Steadies shaky rim pressure. Fast flicks skip it.',
  '3': 'Strong (0.50 ms / 500 µs). Steadiest push depth, slightly softer push-and-pull feel.'
};

const TURN_OPTS = {
  '0': 'Off. Aiming or steering angle reacts right away.',
  '1': 'Light (0.125 ms / 125 µs time constant). Cuts minor sideways drift on straight pushes.',
  '2': 'Medium (0.25 ms / 250 µs). Keeps straight lines cleaner, slightly softens tiny turns.',
  '3': 'Strong (0.50 ms / 500 µs). Holds straight pushes firmly; quick micro-nudges lag slightly.'
};

const BOUND_OPTS = {
  '0': 'No reshaping. Uses whatever corner reach the physical stick shell naturally gives.',
  '1': 'Round ring. Diagonals hit 100% total distance (~71% X and Y each, 0.7071). Keeps steering and circular arcs even.',
  '2': 'Blends between a round ring and a square using the Squareness Blend slider.',
  '3': 'Boosts corners so diagonals hit 100% on both X and Y at the same time (faster diagonal turns).'
};

const TRIGGER_OPTS = {
  '0': 'Starts recording the moment you click Start Recording.',
  '3277': 'Waits until either stick moves past 10%.',
  '16384': 'Waits until either stick hits 50%. Good for flick tests.',
  '26214': 'Waits until either stick hits 80%. Good for snapback tests.'
};

const STRIDE_OPTS = {
  '1': 'Saves every single sample. Highest detail, shortest recording.',
  '2': 'Saves every 2nd sample. Twice as long, half the detail.',
  '4': 'Saves every 4th sample.',
  '8': 'Saves every 8th sample.',
  '16': 'Saves every 16th sample. Good for slow circles.',
  '32': 'Saves every 32nd sample.',
  '64': 'Saves every 64th sample.',
  '128': 'Saves every 128th sample. Longest recording, lowest detail.'
};

const AUTO_KIND_OPTS = {
  'snap': 'Tests Off, Light, Adaptive, and Strong on natural release bounce (Step locked at 1).',
  'reverse': 'Checks if Anti-Snapback slows down quick flicks to the opposite side.',
  'step': 'Compares Step 1, 8, 32, and 128 during slow pushes (Anti-Snapback off).',
  'usb': 'Checks real USB update rate from 1000 to 8000 Hz (1000 Hz max on slower USB ports).',
  'dual': 'Tests both sticks together at 8000 Hz (needs High-Speed USB).',
  'micro': 'Compares Grades D, E, and F (D8, E8, F8, F32) during slow up/down moves.',
  'still': 'Records both sticks untouched at F32 to check idle sensor noise.'
};

const SHORTCUT_KEY_OPTS = {
  'off': 'No button shortcut.',
  'back-start': 'Hold Back + Start for 0.8 s to open the saved webpage.',
  'back': 'Hold Back for 0.8 s.',
  'start': 'Hold Start for 0.8 s.',
  'ls-rs': 'Hold both stick clicks (LS + RS) for 0.8 s.'
};

const TIP_BY_ID = {
  leftStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Ignores tiny shake until the stick moves a set amount, so resting wobble won’t jitter your movement. Higher = calmer but steppier.',
    options: STEP_OPTS,
    tip: '1–4 feels crisp. 4–8 calms a twitchy movement stick.',
    tech: 'Raw counts out of 32,767 (8 ≈ 0.024%); bypassed when Step ≤ 1, when crossing center, or at full tilt (±32,767) so 0% and 100% always register.'
  },
  rightStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Ignores tiny shake until the aim stick moves a set amount, stopping small tremor from jiggling your crosshair. Higher = steadier but steppier on slow tracking.',
    options: STEP_OPTS,
    tip: 'Stay around 1–4 for aiming. Higher values make slow tracking jump.',
    tech: 'Raw counts out of 32,767; bypassed when Step ≤ 1, at center, and at full tilt.'
  },
  leftSnap: {
    title: 'Anti-Snapback (Left Stick)',
    body: 'When you let go from a hard push, the spring can whip past center and briefly trigger the opposite direction. This dampens that bounce.',
    options: SNAP_OPTS,
    tip: 'Start at Off or Light. Strong can delay fast counter-strafes or reversals.',
    tech: 'Arms past 70% throw (≤40% sideways), acts within 24 ms of release, and cancels instantly past 65% opposite push.'
  },
  rightSnap: {
    title: 'Anti-Snapback (Right Stick)',
    body: 'Stops your crosshair from briefly kicking backward when you release the stick after a hard flick.',
    options: SNAP_OPTS,
    tip: 'Leave it Off unless you actually see bounce-back when you let go.',
    tech: 'Arms past 70% throw (≤40% sideways), acts within 24 ms of release, and cancels past 65% opposite push.'
  },
  leftWindow: {
    title: 'Smoothing Window',
    body: 'Averages several stick reads in a row to calm down jitter. Bigger number = smoother but slightly softer; smaller = snappier but noisier.',
    options: WINDOW_OPTS,
    tip: 'At 64 or 128 kHz, 16 samples is only 0.125–0.25 ms. At 8 kHz it is 2 ms.',
    tech: 'Lag depends on Stick Sampling Rate. Window 1 with Bypass 0 and Grade F acts as a direct pass-through.'
  },
  rightWindow: {
    title: 'Smoothing Window',
    body: 'Averages recent stick reads to steady your aim. Higher sampling rates shrink the real delay so you can smooth out noise without adding noticeable lag.',
    options: WINDOW_OPTS,
    tip: 'At 64–128 kHz, 4–16 suits most aiming setups; lower (1–4) feels more immediate and raw.',
    tech: 'Window 1 with Bypass 0 and Grade F acts as a direct pass-through.'
  },
  leftThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Resets smoothing during quick snaps so fast moves stay instant. Lower number = triggers more easily; higher = stays smoothed longer.',
    tip: 'Enter 4–1024, or 0 to keep smoothing always on (bypass off).',
    tech: 'Needs 2 consecutive fast jumps (delta per scan) in the same direction to reset smoothing (ignores 1-scan spikes). 0 keeps bypass off.'
  },
  rightThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Resets smoothing during fast aim flicks so quick turns don’t feel sluggish. Lower = triggers sooner; higher = harder to trigger.',
    tip: '24–48 suits most FPS setups. 0 turns bypass off.',
    tech: 'Needs 2 consecutive fast jumps (delta per scan) in the same direction to reset smoothing. 0 keeps bypass off.'
  },
  leftRadial: {
    title: 'Radial Stability',
    body: 'Steadies how far out from center you’re pushing — great for smooth throttle or steering arcs without wavy pressure. Fast flicks skip it automatically.',
    options: RADIAL_OPTS,
    tip: 'Light or Medium helps hold clean steering arcs. Leave Off for raw, unsmoothed response.',
    tech: '0 / 125 / 250 / 500 µs time constants; activates above 2% throw for small ≤0.59% per-tick changes.'
  },
  rightRadial: {
    title: 'Radial Stability',
    body: 'Steadies push-depth wobble on the aim stick so slow drags feel even. Fast flicks bypass it automatically.',
    options: RADIAL_OPTS,
    tip: 'D Tracking and beta G / H leave both polar filters off. F Snappy sets Medium (250 µs).',
    tech: '0 / 125 / 250 / 500 µs time constants; activates above 2% throw for small ≤0.59% per-tick changes.'
  },
  leftTurn: {
    title: 'Angular Stability',
    body: 'Steadies the direction you’re pushing so tiny sideways hand wobble doesn’t drift a straight line. Fast turns skip it automatically.',
    options: TURN_OPTS,
    tip: 'Usually Off for racing or games needing sharp directional changes.',
    tech: '0 / 125 / 250 / 500 µs time constants; activates above 2% throw for small ≤0.59% per-tick changes.'
  },
  rightTurn: {
    title: 'Angular Stability',
    body: 'Steadies small angle wobble on the aim stick so horizontal tracking stays cleaner. Big turns skip it automatically.',
    options: TURN_OPTS,
    tip: 'Off or Light keeps tiny tracking adjustments quick.',
    tech: '0 / 125 / 250 / 500 µs time constants; activates above 2% throw for small ≤0.59% per-tick changes.'
  },
  labTrigger: {
    title: 'Recording Start Trigger',
    body: 'Chooses when a 512-frame diagnostic recording begins — immediately on click, or once you push a stick past a set %. Not related to the LT/RT triggers.',
    options: TRIGGER_OPTS
  },
  labStride: {
    title: 'Capture Stride',
    body: 'Every recording holds 512 snapshots total. Small stride captures tightly spaced snapshots (great detail, short clip). Large stride skips snapshots in between so you can record a longer time span.',
    options: STRIDE_OPTS,
    tip: 'Use 1 for flicks and latency, 16–32 for slow stick circles.'
  },
  labHistory: {
    title: 'Session Recordings',
    body: 'Switch between the 512-frame clips you recorded in this browser tab so you can compare them or export CSV files.',
    tip: 'Clips clear when you refresh the page or unplug.'
  },
  autoKind: {
    title: 'Test Item',
    body: 'Runs a guided test that swaps settings temporarily in RAM (doesn’t overwrite your saved profile) and prints the results side by side.',
    options: AUTO_KIND_OPTS
  },
  autoSide: {
    title: 'Stick',
    body: 'Which stick to test: Left (movement/steering) or Right (camera/aim).'
  },
  autoReps: {
    title: 'Runs per Level',
    body: 'How many tries you do for each setting being compared.',
    options: {
      '1': '1 try per setting (faster).',
      '3': '3 tries per setting and keeps the middle score so one messy pull won’t ruin the result.'
    }
  },
  shortcutKey: {
    title: 'Controller Shortcut',
    body: 'Hold this button combo for 0.8 s to open your saved webpage through the Windows launcher app.',
    options: SHORTCUT_KEY_OPTS,
    tip: 'Needs the local Windows launcher. Disabled on this static mirror.'
  },
  shortcutPad: {
    title: 'XInput Controller Slot',
    body: 'Which Windows player number (1 to 4) listens for the shortcut combo.',
    options: {
      '1': 'Player 1.',
      '2': 'Player 2.',
      '3': 'Player 3.',
      '4': 'Player 4.'
    }
  },
  mappingFirst: {
    title: 'Primary Output',
    body: 'The main button your PC sees when you press this physical button.',
    tip: 'Set both Primary and Secondary to None to disable the button.'
  },
  mappingSecond: {
    title: 'Secondary Output',
    body: 'Sends a second button at the exact same time (like A + RB). Leave at None for a normal single button.'
  },
  oversamplingToggle: {
    title: 'Oversampling',
    body: 'Averages several sensor reads per update to calm the stick down. Rapid back-and-forth flicks can feel slightly softer. (Classic non-U2 firmware only.)'
  },
  antiJitterToggle: {
    title: 'Anti-Jitter',
    body: 'Filters out tiny sensor flicker while resting or moving slowly. Needs firmware that supports it (Classic non-U2).'
  },
  usbRateLabel: {
    title: 'USB Polling Rate',
    body: 'How often the controller sends updates to your PC over USB. Higher = fresher inputs with less waiting (250 Hz = 4 ms, 1000 Hz = 1 ms, 2000 Hz = 0.5 ms, 4000 Hz = 0.25 ms, 8000 Hz = 0.125 ms).',
    tip: '2000 Hz is plenty for most PCs. Only use 4000–8000 Hz if your USB port doesn’t drop packets.'
  },
  stickStep: {
    title: 'Step (Output Hysteresis)',
    body: 'Shared shake filter for both sticks. 1 turns it off; higher numbers ignore bigger wobbles before sending a change (raw counts out of 32,767).'
  },
  shiftEnabled: {
    title: 'Shift Layer',
    body: 'Enables a second Right Stick feel preset while you hold your chosen trigger or bumper, returning to Base Feel when you release. Handy for steadier aiming while holding ADS.',
    tech: 'Radial/Angular, Step, and Anti-Snapback are omitted here; Shift Right Stick supports Precision sampling and G / H presets. 4-slot persistent saving is Legend 0.4+ / 0.41.'
  },
  shiftTrigger: {
    title: 'Shift Hold Trigger',
    body: 'Picks which button activates the Shift Layer Right Stick feel while held. Choose Unset to disable switching.',
    options: {
      'NONE': 'No button assigned (needs newer custom Shift firmware).',
      'LB': 'Hold Left Bumper (LB).',
      'LT': 'Hold Left Trigger (LT).',
      'RB': 'Hold Right Bumper (RB, needs newer custom Shift firmware).',
      'RT': 'Hold Right Trigger (RT, needs newer custom Shift firmware).'
    },
    tech: 'Earlier Shift firmware supports LB / LT only; newer Shift firmware unlocks NONE, LB, LT, RB, and RT.'
  },
  shiftRightWindow: {
    title: 'Shift Smoothing Window',
    body: 'Averages consecutive reads on the Right Stick while Shift Layer is held. Bigger = steadier; smaller = quicker.',
    options: WINDOW_OPTS
  },
  shiftRightThreshold: {
    title: 'Shift Flick Bypass Threshold',
    body: 'Resets smoothing during fast Right Stick flicks while Shift Layer is held.',
    tip: 'Enter 0 (bypass off) or 4–1024.',
    tech: 'Needs 2 consecutive fast jumps (delta per scan) in the same direction to reset smoothing.'
  },
  lowLatency: {
    title: 'Low-Latency Mode 1.0 (Legacy)',
    body: 'Earlier experimental flag on pre-0.4 builds that adjusted internal stick timing. Superseded by Low-Latency Mode 2.0 on 0.4 firmware.',
    tip: 'Requires USB Polling Rate at 8000 Hz on older builds that expose this switch.',
    tech: 'Replaced by Low-Latency Mode 2.0 on CE40U 0.4 and newer firmware.'
  },
  cmReadFactory: {
    title: 'Read Factory Center',
    body: 'Read-only check that displays the 4-axis low, center, and high 16-bit counts stored by factory firmware. Does not change any values.'
  }
};

const BOUND_TIP = {
  title: 'Boundary Shape',
  body: 'Controls how far the stick registers when you push diagonally into a corner of the shell.',
  options: BOUND_OPTS,
  tip: 'Circle keeps diagonal reach even; pick Circle-to-Square or Square only if a game feels short on diagonal inputs.'
};

const DIRECTION_TIP = {
  title: 'Stick Direction',
  body: 'Makes a button act like pushing a stick all the way in one direction.',
  options: {
    '1': 'Left Stick full left.',
    '2': 'Left Stick full right.',
    '3': 'Left Stick full up.',
    '4': 'Left Stick full down.',
    '5': 'Right Stick full left.',
    '6': 'Right Stick full right.',
    '7': 'Right Stick full up.',
    '8': 'Right Stick full down.'
  }
};

const LEGEND_KEY_TIP = {
  title: 'Legend Native Mapping (0.3 / 0.4)',
  body: 'Standard buttons can be remapped to gamepad buttons, 2-key combos, keyboard keys, or 1–30/sec Turbo. The 8 extra buttons (M1, M2, M3/Left Triangle, M4/Right Triangle, LM, RM, LK, RK) take a single key or a macro up to 20 steps.',
  tip: 'Use Diagram / List at the top right to switch views. Restoring M4 NS Screenshot alone needs L9M, L9R, L95, or L30 (0.3 / 0.4) firmware.'
};

const LEGEND_PROFILE_TIP = {
  title: 'Factory Profile Slot (1–4)',
  body: 'Chooses which onboard profile slot you are viewing or editing. Switching slots from the browser requires stock ZDU01, LC6, LC7, L94, L9M, L9R, L95, or L30 (0.3 / 0.4) firmware.',
  tip: 'On older firmware builds, switch profiles on the controller itself and click Reload.'
};

const LEGEND_TURBO_TIP = {
  title: 'Turbo Mode (1–30/sec)',
  body: 'Off sends a normal single press. Semi-Auto repeats while you hold the button down. Full-Auto keeps repeating hands-free after toggling on. Speed runs from 1 to 30 presses per second.'
};

const LEGEND_MACRO_TRIGGER_TIP = {
  title: 'Macro Trigger Mode',
  body: 'Hold runs the macro only while you keep the button pressed. Tap / Toggle kicks it off with one press (and keeps going if Loop is checked).'
};

const LEGEND_TRIGGERS_TIP = {
  title: 'Legend Trigger Deadzone & T1',
  body: 'On 0.3 firmware, Start ignores light touches and End hits 100% earlier (Start + End must stay under 100%; click Apply & Verify). On Trigger T1 (0.4), switches to Long / Short Travel and 0–100% Start Position / Full Output that auto-save on release when unlocked.',
  tip: 'Legacy 0.3 resets to 4% / 0% (raise Start to 7%+ manually if micro-switch triggers self-fire). T1 saves calibrated limits to the active boot profile slot.'
};

const LEGEND_CAL_TIP = {
  title: '3-Press Trigger Calibration',
  body: 'Measures resting trigger position and 3 full pulls without touching stick calibration. Sets at least a 4% starting deadzone on 0.3 (bump to 7%+ manually if triggers self-fire).',
  tech: 'Trigger T1 calibration enforces |start − end| ≥ 240 raw counts (0..4095); resetting clears stored trigger calibration.'
};

const STOCK_KEYS_TIP = {
  title: 'Factory Button Mapping',
  body: 'Appears on stock Ultimate Legend (ZDU01) controllers so you can remap buttons, combos, Turbo, and 20-step macros without installing custom Galaxy firmware.'
};

const SECTION_TIPS = [
  {
    selector: '#restoreDefaults',
    tip: {
      title: 'Restore Defaults',
      body: 'Resets button mappings, macros, and settings on the active profile slot back to factory defaults, then reads back all 16 standard buttons to confirm.',
      tip: 'Needs RS1 firmware on Classic CE40U, or L9R / L95 / L30 (0.3 / 0.4) on Ultimate Legend.'
    }
  },
  {
    selector: '[data-page="outerTest"], #outerTest .outer-tools p',
    tip: {
      title: 'Outer Rim Test',
      body: 'Checks how evenly both sticks reach the outer edge. Spin each stick around the rim until all 32 directions fill in. Average error shows how round the shape is (0% = perfect circle); Min reach % shows your shortest spot so one clipped angle can’t hide behind a good average.',
      tip: 'Uses high-rate USB trace on Galaxy firmware, or standard browser Gamepad input otherwise.'
    }
  },
  {
    selector: '[data-page="tuneAdvanced"], #labAdvanced h3',
    tip: {
      title: 'Advanced Calibration (4-Step)',
      body: 'Calibrates Resting Center, 4-Way Recenter, 4-Way Endpoint, and 8-Way Rim one step at a time, with toggles for active calibration switches. Passing the first two steps is enough to apply — Endpoint and Rim are optional if they keep failing.',
      tip: 'Works on Classic CE40U and rebuilt Ultimate Legend 0.3 / 0.4 / 0.41. On 0.41, supports up to ±15% per-axis range with independent axis sampling.',
      tech: 'Custom Center takes priority when set; clearing Custom Center restores the saved Advanced Calibration center. Both layers persist across power cycles with each onboard profile while staying compatible with older 0.4 saved configs. Clearing Advanced Center keeps Custom Center intact; toggling Advanced Center Offset resets outer rim defaults. Legacy return damping clears cleanly on save.'
    }
  },
  {
    selector: '[data-page="tuneCenter"]',
    tip: {
      title: 'Custom Center (T2 / 0.41)',
      body: 'Shifts each stick’s resting center without modifying factory calibration, with 512-frame Auto-Zero, live zoomed plot, and an embedded 32-direction Outer-Ring Test.',
      tip: 'Allows ±5% on Classic, ±10% on Legend, and up to ±50% on Center T2 / 0.41 firmware. On 0.41, Custom Center takes priority when set; clearing Custom Center restores the saved Advanced Calibration center.',
      tech: 'Both center layers persist across power cycles with each onboard profile while staying compatible with older 0.4 saved configs. Editing Custom Center resets that stick’s custom outer rim to default. Clear and save both center layers on each slot before rolling back firmware. Local AC04 loader views saved 29-byte factory calibration readback files (low, factory center, and high counts).'
    }
  },
  {
    selector: '[data-page="legendMotors"], #legendMotors header h2',
    tip: {
      title: 'Rumble R2 (Legend 0.4)',
      body: 'Sets Left and Right motor intensity separately (0–100%), with Mute Both, Restore Default, and ~0.25 s test pulses. Live game rumble requires Xbox (XInput) mode.',
      tip: 'Read-Only Lock blocks edits and test pulses. Test buttons disable if factory U1 settings mute that motor.',
      tech: 'Stores motor strength as 0–100% attenuation. Diagnostics read back U1 mute status, L/R driver pin state, PA3 power level, and timer activity (2 s stale check).'
    }
  },
  {
    selector: '#legendLights h2',
    tip: {
      title: 'Legend Lighting (3 Zones)',
      body: 'Controls power, effect, brightness, and RGB color for HOME, Left, and Right lighting zones (or all 3 together via Sync All 3 Zones). Slider edits apply live after a short ~130 ms pause when unlocked.',
      tip: 'Setting brightness to 0% turns the zone off and keeps it at 0% until a later edit (power, effect, or color) restores default 85% brightness.',
      tech: 'Pure black emits no light on Solid/Breathing; re-enabling without picking a color resets black to white. Read-Only Lock blocks every write.'
    }
  },
  {
    selector: '#u2Profiles [data-native-link]',
    tip: {
      title: 'Onboard Slot Linking (Legend 0.41)',
      body: 'Keeps Galaxy profiles aligned with the matching onboard controller slot for lighting, button mappings, macros, and turbo.',
      tip: 'If a slot falls out of sync after switching externally, use Sync Onboard Slot before editing lighting or buttons. Empty slots copy Galaxy settings only and keep existing onboard content.'
    }
  },
  {
    selector: '[data-page="tuneCalibration"], #labFactoryPanel h3',
    tip: {
      title: 'Factory Calibration (3 Full Circles)',
      body: 'Quick daily calibration with the faceplate snapped on. Release both sticks, start, spin 3 full circles smoothly along the outer rim, release, and finish.',
      tip: 'On 0.41 firmware, completing Factory Calibration resets Custom Center, Advanced Center, and measured outer rim values across all four onboard profiles.'
    }
  },
  {
    selector: '#copyDiagnostic',
    tip: {
      title: 'Copy Error Details',
      body: 'Appears when a save or connection failure includes a diagnostic code (such as PF-, TR-, FW-, or HID-). Copies the summary text for troubleshooting.',
      tech: 'Timeouts and readback mismatches mean the result could not be confirmed — reconnect to verify the saved profile.'
    }
  },
  {
    selector: '#repairConnection',
    tip: {
      title: 'Connection Repair',
      body: 'Clears stale WebHID permission for this controller and opens the browser picker again — helpful if Windows or Chrome gets stuck refusing to reconnect.',
      tip: 'Only forgets saved browser permission for Galaxy controllers, leaving unrelated gamepads untouched. Tool downloads remain disabled on this static mirror.'
    }
  },
  {
    selector: '[data-convert-knots]',
    tip: {
      title: '8-Point / 10-Point Curve Switch',
      body: 'Switches between 8-point and onboard 10-point response curve editing, resampling your current curve live.',
      tip: '10-point curves require Center T2 (0.4) firmware. Share Codes auto-resample 10 → 8 points on export so older 0.3 controllers can still import them.',
      tech: '10-point curves use 0.1% steps, compact onboard storage, and pin point 10 at 100% → 100%. (On 8-point curves, Classic 0.26+ unlocks point 8 while Legend pins it at 100%.)'
    }
  },
  {
    selector: '[data-reset-inputs]',
    tip: {
      title: 'Reset Even Inputs',
      body: 'Spaces curve input positions evenly again (10% steps on 10-point curves).'
    }
  },
  {
    selector: '#tuneApply',
    tip: {
      title: 'Apply Settings',
      body: 'Writes your Stick Feel changes to the controller and reads them back to confirm. Edits stay local on this page until you click Apply Settings.'
    }
  },
  {
    selector: '.grade-title',
    tip: {
      title: 'ADC Hysteresis Grade (A–F, G–H)',
      body: 'Ignores tiny raw sensor flicker before output moves. A holds steadiest; F turns hysteresis off (0 counts). G (Smooth) and H (Smooth+) only differ from F when Precision sampling is ON on the Right Stick or Shift Right Stick.',
      options: {
        'A–C': 'Firm grip (4, 3, 2 counts). Hides tremor, feels slightly sticky on tiny moves.',
        'D–E': 'Light grip (0.5, 0.25 counts). Balanced feel for most games.',
        'F': 'Off (0 counts). Rawest response with zero dead resistance.',
        'G (Smooth · Beta)': 'With Precision sampling ON (Right / Shift only), lighter and slightly quicker micro-feel than H.',
        'H (Smooth+ · Beta)': 'With Precision sampling ON (Right / Shift only), smoother and slightly steadier micro-feel than G.'
      },
      tip: 'Start on E or F for fine aiming. On Left Stick, G and H behave the same as F (only the preset’s Window/Bypass/Polar values apply).',
      tech: 'A–F = {4, 3, 2, 0.5, 0.25, 0} counts (0.11+). With Precision sampling ON, G feels slightly lighter and faster than H; older 0.3 builds load saved G/H profiles as F. Same on Classic CE40U 0.41.'
    }
  },
  {
    selector: '.sample-algorithm .tune-row',
    tip: {
      title: 'Sampling Algorithm',
      body: 'Chooses how the firmware reads raw stick sensor data. Right Stick and Shift Right Stick only.',
      options: {
        'Standard': 'Original sampling method. G and H act identically to F here.',
        'Precision': 'Newer sampler (default on 0.34.2+ / 0.4) for cleaner small-movement tracking and G / H support.'
      },
      tip: 'Leave on Precision unless you specifically want the older Standard feel.',
      tech: 'Left Stick always uses Standard sampling. Older intermediate sampling settings automatically convert to Precision on Right Stick in CE40U 0.4.'
    }
  },
  {
    selector: '#filterControls .tune-row',
    tip: {
      title: 'Low-Latency Mode 2.0',
      body: 'Efficiency optimization introduced in 0.4 that trims internal stick-processing overhead at high sampling rates while keeping the same response feel.',
      options: {
        'Standard': 'Original 0.3 stick-processing timing.',
        'Low-Latency': 'Lower-overhead 0.4 processing mode.'
      },
      tip: 'Works at any USB polling rate, including 128 kHz / 2000 Hz. Safe to leave ON.',
      tech: 'Replaces Low-Latency Mode 1.0, retired in 0.4. Same on Classic CE40U 0.41.'
    }
  },
  {
    selector: '#tuneRates > summary',
    tip: {
      title: 'Sampling & Polling Rates',
      body: 'Sampling Rate (kHz) is how fast the controller reads the sticks inside. USB Polling Rate (Hz) is how often it reports those updates to your PC.',
      tip: '64 kHz sampling with 2000 Hz polling keeps smoothing delay under 0.5 ms.'
    }
  },
  {
    selector: '#leftWindowRange, #rightWindowRange, #shiftRightWindowRange',
    tip: {
      title: 'Smoothing Window Slider',
      body: 'Sets how many stick reads in a row get averaged (1 = off / rawest, 32 = smoothest). Higher sampling rates shrink the millisecond delay.',
      tip: '16 samples = 2.0 ms @ 8 kHz, 0.25 ms @ 64 kHz, 0.125 ms @ 128 kHz.'
    }
  },
  {
    selector: '#leftThresholdRange, #rightThresholdRange, #shiftRightThresholdRange',
    tip: {
      title: 'Flick Bypass Threshold Slider',
      body: 'The left half zooms in on 0–64 so common values are easier to pick; the right half covers 64–1024. Lower = resets smoothing sooner on fast flicks. Slide all the way left (0) to disable bypass.',
      tip: 'Needs 2 consecutive fast jumps (delta per scan) in the same direction so stray noise won’t trip it.'
    }
  },
  {
    selector: '.axis-flips',
    tip: {
      title: 'Axis Flip',
      body: 'Inverts left/right (X) or up/down (Y) inside the controller itself — handy if a game has no invert toggle.',
      tech: 'Supported and saved per profile on newer Classic CE40U 0.4 rebuilds (earlier builds display as 0.4 Original). Supported on Ultimate Legend (saved per profile on compatible 0.4 rebuilds).'
    }
  },
  {
    selector: '#leftMode',
    tip: {
      title: 'Quick Presets (A–H)',
      body: 'One-click bundles that set Grade, Smoothing, Flick Bypass, and Radial/Angular Stability together.',
      options: {
        'A Steady': 'Heavy smoothing and firm straight-line hold. Good if your hands shake slightly.',
        'B Precise': 'Smooth with firm push-depth control for careful small moves.',
        'C Balanced': 'Light smoothing for everyday movement. Safe starting point.',
        'D Tracking': 'No hysteresis and no Radial/Angular lock — best for smooth strafing and tracking.',
        'E Agile': 'Shorter smoothing window for fast left/right strafes.',
        'F Snappy': 'Instant stops and quick flick bypass with medium Radial/Angular hold.',
        'G Smooth (Beta)': 'Smooth glide with Polar off (acts as F = 0 hysteresis on Left Stick).',
        'H Smooth+ (Beta)': 'Steadier glide with Polar off (acts as F = 0 hysteresis on Left Stick).'
      },
      tip: 'Open Expert Mode below to tweak any single value.',
      tech: 'G/H presets default to Window 16 / Bypass 24, or 32 / 80 at 128 kHz on 0.32+ builds. Left Stick always uses Standard sampling.'
    }
  },
  {
    selector: '#rightMode, #shiftRightMode',
    tip: {
      title: 'Quick Presets (A–H)',
      body: 'One-click bundles that set Grade, Smoothing, Flick Bypass, and (on base Right Stick) Radial/Angular Stability together.',
      options: {
        'A Steady': 'Heavy smoothing and firm straight-line hold. Good for steady aim.',
        'B Precise': 'Smooth with firm push-depth control for small crosshair nudges.',
        'C Balanced': 'Light smoothing that balances micro-aim and turning.',
        'D Tracking': 'No hysteresis and no Radial/Angular lock — best for steady tracking.',
        'E Agile': 'Shorter smoothing window for quick direction flips.',
        'F Snappy': 'No hysteresis, quick flick bypass, and medium Radial/Angular hold for wide flicks.',
        'G Smooth (Beta)': 'Polar off; with Precision sampling ON, lighter and slightly quicker micro-feel than H.',
        'H Smooth+ (Beta)': 'Polar off; with Precision sampling ON, smoother and slightly steadier micro-feel than G.'
      },
      tip: 'For pure raw output: Grade F, Window 1, Bypass 0, Radial Off, Angular Off.',
      tech: 'G/H presets default to Window 16 / Bypass 24, or 32 / 80 at 128 kHz on 0.32+ builds. Shift Layer omits Radial/Angular.'
    }
  },
  {
    selector: '#legendStockKeys',
    tip: STOCK_KEYS_TIP
  },
  {
    selector: '#legendKeys .lno-head h2',
    tip: LEGEND_KEY_TIP
  },
  {
    selector: '#legendKeys .lno-tools label',
    tip: LEGEND_PROFILE_TIP
  },
  {
    selector: '#legendKeys .lno-turbo [data-el="turboMode"] > span',
    tip: LEGEND_TURBO_TIP
  },
  {
    selector: '#legendKeys [data-el="directTrigger"]',
    tip: LEGEND_MACRO_TRIGGER_TIP
  },
  {
    selector: '#legendKeys [data-el="macroTrigger"]',
    tip: LEGEND_MACRO_TRIGGER_TIP
  },
  {
    selector: '#legendTriggers .tune-row h2',
    tip: LEGEND_TRIGGERS_TIP
  },
  {
    selector: '#triggerCalibration [data-trigger-note]',
    tip: LEGEND_CAL_TIP
  }
];

const RESPONSE_FIELD_TIPS = {
  '0': {
    title: 'Inner Deadzone',
    body: 'Ignores small movement near center to hide stick drift (0–99.9%). Higher stops more drift but adds a wider “dead” spot before your aim moves.',
    tip: 'Leave at 0% if your game already has a deadzone slider so they don’t stack.',
    tech: '0.1% steps supported on firmware 0.27+; Inner + Outer must stay under 100%.'
  },
  '1': {
    title: 'Outer Deadzone',
    body: 'Makes the stick hit 100% output before touching the physical shell edge (0–99.9%). Handy if a worn stick falls short or you want faster full-tilt turns.',
    tip: 'Leave at 0% unless you want a shorter stick throw.',
    tech: '0.1% steps supported on firmware 0.27+; Inner + Outer must stay under 100%.'
  },
  '2': {
    title: 'Anti-Deadzone',
    body: 'Skips straight past a small center zone to cancel a built-in deadzone a game won’t let you lower (0–99.9%). Can cause drift if the game has no deadzone of its own.',
    tip: 'Leave at 0% unless a game forces a large deadzone.',
    tech: '0.1% steps supported on firmware 0.27+.'
  },
  '3': {
    title: 'X Sensitivity',
    body: 'Multiplies left/right stick output speed (0–200%). 100% is normal.'
  },
  '4': {
    title: 'Y Sensitivity',
    body: 'Multiplies up/down stick output speed (0–200%). 100% is normal.'
  },
  '5': {
    title: 'Squareness Blend',
    body: 'Only works when Boundary Shape is set to Circle-to-Square. Higher pulls diagonal corners further out toward a square (0–100%).',
    tip: 'Useful if a game needs stronger diagonal reach at lower sensitivity. Keep Circle if diagonals already hit full speed.'
  },
  '6': {
    title: 'Axial Snap',
    body: 'Pulls nearly straight horizontal or vertical pushes onto exact 0°/90° lines (0–40%). Can make diagonal aim feel sticky.',
    tip: 'Leave at 0% for most games so diagonal movement and aim stay smooth.'
  }
};

// Shared floating popover state
let pop, popTitle, popBody, popList, popTip, popTech, activeBtn = null, hideTimer = null;

function ensurePopover() {
  if (pop) return;
  pop = document.createElement('div');
  pop.className = 'ht-pop';
  pop.id = 'helpTipPopover';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  pop.innerHTML =
    '<div class="ht-pop-head"><strong class="ht-pop-title"></strong><button type="button" class="ht-pop-close" aria-label="Close help">&times;</button></div>' +
    '<p class="ht-pop-body"></p>' +
    '<ul class="ht-pop-list" hidden></ul>' +
    '<p class="ht-pop-tip" hidden></p>' +
    '<p class="ht-pop-tech" hidden></p>';
  document.body.append(pop);
  popTitle = pop.querySelector('.ht-pop-title');
  popBody = pop.querySelector('.ht-pop-body');
  popList = pop.querySelector('.ht-pop-list');
  popTip = pop.querySelector('.ht-pop-tip');
  popTech = pop.querySelector('.ht-pop-tech');
  pop.querySelector('.ht-pop-close').addEventListener('click', closeTip);
  pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  pop.addEventListener('mouseleave', scheduleClose);
}

function scheduleClose() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(closeTip, 140);
}

function closeTip() {
  clearTimeout(hideTimer);
  if (pop) pop.hidden = true;
  if (activeBtn) {
    activeBtn.setAttribute('aria-expanded', 'false');
    activeBtn = null;
  }
}

function optionLabelFor(selectEl, value) {
  if (!selectEl) return value;
  const opt = Array.from(selectEl.options).find(o => o.value === value || o.textContent.trim() === value);
  return opt ? opt.textContent.trim() : value;
}

function openTip(btn, tip, targetSelect) {
  ensurePopover();
  clearTimeout(hideTimer);
  if (activeBtn && activeBtn !== btn) activeBtn.setAttribute('aria-expanded', 'false');
  activeBtn = btn;
  btn.setAttribute('aria-expanded', 'true');

  popTitle.textContent = tip.title;
  popBody.textContent = tip.body;

  if (tip.options && Object.keys(tip.options).length) {
    const currentVal = targetSelect ? targetSelect.value : null;
    const currentText = targetSelect?.selectedOptions?.[0]?.textContent?.trim() || null;
    popList.replaceChildren();
    for (const [key, desc] of Object.entries(tip.options)) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = optionLabelFor(targetSelect, key) + ': ';
      li.append(strong, document.createTextNode(desc));
      if (currentVal !== null && (key === currentVal || key === currentText)) {
        li.classList.add('ht-current');
      }
      popList.append(li);
    }
    popList.hidden = false;
  } else {
    popList.hidden = true;
  }

  if (tip.tip) {
    popTip.textContent = tip.tip;
    popTip.hidden = false;
  } else {
    popTip.hidden = true;
  }

  if (tip.tech) {
    popTech.textContent = tip.tech;
    popTech.hidden = false;
  } else {
    popTech.hidden = true;
  }

  pop.hidden = false;
  const r = btn.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const margin = 10;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
  let top = r.bottom + 8;
  if (top + ph > window.innerHeight - margin && r.top - ph - 8 >= margin) {
    top = r.top - ph - 8;
  } else if (top + ph > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - ph - margin);
  }
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

function makeBadge(tip, targetSelect) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ht-btn';
  btn.textContent = '?';
  btn.setAttribute('aria-label', 'Help: ' + tip.title);
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'helpTipPopover');

  let focusOpenedAt = 0;
  const show = () => openTip(btn, tip, targetSelect);
  btn.addEventListener('mouseenter', show);
  btn.addEventListener('focus', () => {
    focusOpenedAt = performance.now();
    show();
  });
  btn.addEventListener('mouseleave', scheduleClose);
  btn.addEventListener('blur', () => {
    setTimeout(() => {
      if (activeBtn === btn && !pop?.matches(':hover')) closeTip();
    }, 100);
  });
  btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (activeBtn === btn && pop && !pop.hidden && performance.now() - focusOpenedAt > 250) closeTip();
    else show();
  });
  return btn;
}

function applyOptionTitles(selectEl, optionsMap) {
  if (!selectEl || !optionsMap) return;
  for (const opt of selectEl.options) {
    if (opt.disabled && !opt.value) continue;
    const desc = optionsMap[opt.value] || optionsMap[opt.textContent.trim()];
    if (desc && !opt.title) opt.title = desc;
  }
}

function attachToHost(host, tip, targetSelect, key) {
  if (!host || host.dataset.htBound === key) return;
  if (host.querySelector('.ht-btn[data-ht-key="' + CSS.escape(key) + '"]')) return;
  host.dataset.htBound = key;
  const badge = makeBadge(tip, targetSelect);
  badge.dataset.htKey = key;

  // .response-bound is a CSS grid: col 1 holds label text, col 2/-1 holds select.
  if (host.classList.contains('response-bound')) {
    const sel = host.querySelector(':scope > select');
    const wrap = document.createElement('span');
    wrap.className = 'ht-label-wrap';
    while (host.firstChild && host.firstChild !== sel) wrap.append(host.firstChild);
    wrap.append(badge);
    host.insertBefore(wrap, sel);
    return;
  }
  // Never nest a button inside another button (#legendStockKeys); place beside it.
  if (host.tagName === 'BUTTON') {
    if (host.parentElement?.querySelector('.ht-btn[data-ht-key="' + CSS.escape(key) + '"]')) return;
    host.after(badge);
    return;
  }
  // For select triggers inside a label, append after the select so layout stays neat.
  if (host.tagName === 'SELECT') {
    if (host.parentElement?.querySelector('.ht-btn[data-ht-key="' + CSS.escape(key) + '"]')) return;
    host.after(badge);
    return;
  }
  const inlineTitle = host.matches('.grade-title, .sample-algorithm .tune-row, #filterControls .tune-row') ? host.querySelector(':scope > strong, :scope > h3')
    : host.matches('#tuneRates > summary') ? host.querySelector('#tuneRateTitle')
    : null;
  if (inlineTitle) {
    inlineTitle.append(badge);
    return;
  }
  const small = host.querySelector(':scope > small');
  if (small) {
    host.insertBefore(badge, small);
    return;
  }
  const firstControl = host.querySelector(':scope > select, :scope > input');
  if (firstControl) host.insertBefore(badge, firstControl);
  else host.append(badge);
}

function hostForControl(el) {
  if (!el) return null;
  if (el.id) {
    const explicit = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (explicit) return explicit;
  }
  if (el.id === 'cmReadFactory') return el;
  const wrapping = el.closest('label');
  if (wrapping) return wrapping;
  return el.parentElement;
}

function decorate() {
  for (const [id, tip] of Object.entries(TIP_BY_ID)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (id === 'cmReadFactory') {
      const existing = el.parentElement?.querySelector('.ht-btn[data-ht-key="cmReadFactory"]');
      if (existing) existing.hidden = el.hidden;
      if (el.hidden) continue;
    }
    if (el.tagName === 'SELECT') applyOptionTitles(el, tip.options);
    const host = hostForControl(el);
    if (host) attachToHost(host, tip, el.tagName === 'SELECT' ? el : null, id);
  }

  for (const sel of document.querySelectorAll('select[data-bound]')) {
    applyOptionTitles(sel, BOUND_TIP.options);
    const host = sel.closest('label') || sel.parentElement;
    if (host) attachToHost(host, BOUND_TIP, sel, 'bound');
  }

  for (const sel of document.querySelectorAll('select[aria-label="Stick direction"]')) {
    applyOptionTitles(sel, DIRECTION_TIP.options);
    if (!sel.title) sel.title = DIRECTION_TIP.body;
    const prev = sel.previousElementSibling;
    if (sel.parentElement && !sel.parentElement.querySelector(':scope > .ht-btn[data-ht-dir="1"]')) {
      const badge = makeBadge(DIRECTION_TIP, sel);
      badge.dataset.htDir = '1';
      if (prev) sel.after(badge); else sel.before(badge);
    }
  }

  for (const field of document.querySelectorAll('.response-field[data-field]')) {
    const tip = RESPONSE_FIELD_TIPS[field.dataset.field];
    const label = field.querySelector('label');
    if (tip && label) attachToHost(label, tip, null, 'resp-' + field.dataset.field);
  }

  for (const { selector, tip } of SECTION_TIPS) {
    for (const node of document.querySelectorAll(selector)) {
      if (selector === '#leftMode' || selector === '#rightMode, #shiftRightMode') {
        const heading = node.parentElement?.querySelector('h3');
        if (heading) attachToHost(heading, tip, null, selector);
      } else {
        attachToHost(node, tip, null, selector);
      }
    }
  }
}

let rafId = null;
function scheduleDecorate() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    decorate();
  });
}

export function mountHelpTips() {
  ensurePopover();
  decorate();

  const observer = new MutationObserver(scheduleDecorate);
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeTip();
  });
  document.addEventListener('click', e => {
    if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest('.ht-btn')) {
      closeTip();
    }
  });
  window.addEventListener('resize', closeTip);
}
