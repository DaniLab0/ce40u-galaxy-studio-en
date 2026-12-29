// Help tooltips for dropdowns, sliders, and 0.3 controls.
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
  '1': 'Saves every single sample batch. Highest detail, shortest recording.',
  '2': 'Saves every 2nd batch. Twice as long, half the detail.',
  '4': 'Saves every 4th batch.',
  '8': 'Saves every 8th batch.',
  '16': 'Saves every 16th batch. Good for slow circles.',
  '32': 'Saves every 32nd batch.',
  '64': 'Saves every 64th batch.',
  '128': 'Saves every 128th batch. Longest recording, lowest detail.'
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
    body: 'Ignores tiny shake until the stick moves a set amount, so resting wobble won’t make your movement jitter. Higher = calmer but steppier. Technical: measured in raw counts out of 32,767 (e.g., 8 ≈ 0.024%); bypassed when crossing center or hitting the rim so 0% and 100% always register.',
    options: STEP_OPTS,
    tip: '1–4 feels crisp. 4–8 calms a twitchy movement stick.'
  },
  rightStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Ignores tiny shake until the aim stick moves a set amount, stopping small tremor from jiggling your crosshair. Higher = steadier but steppier on slow tracking. Technical: raw counts out of 32,767; bypassed at center and full tilt.',
    options: STEP_OPTS,
    tip: 'Stay around 1–4 for aiming. Higher values make slow tracking jump.'
  },
  leftSnap: {
    title: 'Anti-Snapback (Left Stick)',
    body: 'When you let go from a hard push, the spring can whip past center and briefly trigger the opposite direction. This dampens that bounce. Technical: arms past 70% throw (≤40% sideways), acts within 24 ms of release, and cancels instantly if you push past 65% the other way.',
    options: SNAP_OPTS,
    tip: 'Start at Off or Light. Strong can delay fast counter-strafes or half-flips.'
  },
  rightSnap: {
    title: 'Anti-Snapback (Right Stick)',
    body: 'Stops your crosshair from briefly kicking backward when you release the stick after a hard flick. Technical: arms past 70% throw (≤40% sideways), acts within 24 ms of release, and cancels past 65% opposite push.',
    options: SNAP_OPTS,
    tip: 'Leave it Off unless you actually see bounce-back when you let go.'
  },
  leftWindow: {
    title: 'Smoothing Window',
    body: 'Averages several stick reads in a row to calm down jitter. Bigger number = smoother but slightly softer; smaller = snappier but noisier. Technical: actual lag in ms depends on Stick Sampling Rate.',
    options: WINDOW_OPTS,
    tip: 'At 64 or 128 kHz, 16 samples is only 0.125–0.25 ms. At 8 kHz it is 2 ms.'
  },
  rightWindow: {
    title: 'Smoothing Window',
    body: 'Averages recent stick reads to steady your aim. Higher sampling rates shrink the real delay so you can smooth out noise without adding noticeable lag.',
    options: WINDOW_OPTS,
    tip: 'At 64–128 kHz, 4–16 suits most aiming setups; lower (1–4) feels more immediate and raw.'
  },
  leftThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Automatically pauses smoothing during quick snaps so fast moves stay instant. Lower number = kicks in more easily; higher = stays smoothed longer. Technical: needs 2 fast jumps (delta per scan) in a row so one noise spike won’t trip it.',
    tip: 'Enter 4–1024, or 0 to keep smoothing always on (bypass off).'
  },
  rightThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Turns smoothing off during fast aim flicks so quick turns don’t feel sluggish. Lower = triggers sooner; higher = harder to trigger. Technical: waits for 2 consecutive fast jumps so stray blips won’t trip it.',
    tip: '24–48 suits most FPS setups. 0 turns bypass off.'
  },
  leftRadial: {
    title: 'Radial Stability',
    body: 'Steadies how far out from center you’re pushing — great for smooth throttle/steering arcs without wavy pressure. Big fast moves skip it automatically (only runs above 2% throw and for small ≤0.59% per-tick changes).',
    options: RADIAL_OPTS,
    tip: 'Light or Medium helps hold clean steering arcs. Leave Off for raw, unsmoothed response.'
  },
  rightRadial: {
    title: 'Radial Stability',
    body: 'Steadies push-depth wobble on the aim stick so slow drags feel even. Fast flicks bypass it automatically (only runs above 2% throw and for small ≤0.59% per-tick changes).',
    options: RADIAL_OPTS,
    tip: 'F: Snappy turns this on (Medium) too. D: Tracking is the only A–F preset with both Radial and Angular off.'
  },
  leftTurn: {
    title: 'Angular Stability',
    body: 'Steadies the direction you’re pushing so tiny sideways hand wobble doesn’t drift a straight line. Fast turns skip it automatically (only runs above 2% throw and for small ≤0.59% per-tick changes).',
    options: TURN_OPTS,
    tip: 'Usually Off for racing or games needing sharp directional changes.'
  },
  rightTurn: {
    title: 'Angular Stability',
    body: 'Steadies small angle wobble on the aim stick so horizontal tracking stays cleaner. Big turns skip it automatically (only runs above 2% throw and for small ≤0.59% per-tick changes).',
    options: TURN_OPTS,
    tip: 'Off or Light keeps tiny tracking adjustments quick.'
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
    body: 'Turns on a second Right Stick feel preset that activates while you hold your chosen trigger or bumper, then switches back when you let go. Useful if you want steadier aiming while holding aim-down-sights or another action button.'
  },
  shiftTrigger: {
    title: 'Shift Hold Trigger',
    body: 'Picks which button activates the Shift Layer Right Stick feel while held. Choose Unset to disable trigger switching.',
    options: {
      'NONE': 'No button assigned (disables Shift Layer switching).',
      'LB': 'Hold Left Bumper (LB) to activate Shift Right Stick feel.',
      'LT': 'Hold Left Trigger (LT) to activate Shift Right Stick feel.',
      'RB': 'Hold Right Bumper (RB) to activate Shift Right Stick feel.',
      'RT': 'Hold Right Trigger (RT) to activate Shift Right Stick feel.'
    }
  },
  shiftRightWindow: {
    title: 'Shift Smoothing Window',
    body: 'Averages consecutive reads on the Right Stick while Shift Layer is held. Bigger = steadier; smaller = quicker.',
    options: WINDOW_OPTS
  },
  shiftRightThreshold: {
    title: 'Shift Flick Bypass Threshold',
    body: 'Pauses smoothing during fast Right Stick flicks while Shift Layer is held. Technical: 2 consecutive fast jumps above this per-scan delta bypass averaging (0 = always smooth).',
    tip: 'Enter 0 or 4–1024.'
  },
  lowLatency: {
    title: 'Low-Latency Mode (Experimental)',
    body: 'Cuts internal stick-processing wait time on compatible beta firmware so changes reach USB sooner. Turn it off if you notice extra micro-jitter or want standard 0.3 timing.',
    tip: 'Requires USB Polling Rate at 8000 Hz to take full effect.'
  },
  cmReadFactory: {
    title: 'Read Factory Center',
    body: 'Read-only check that displays the 4-axis low, center, and high 16-bit counts stored by factory firmware (protocol 0x15). Does not change any values.'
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
  title: 'Legend Native Mapping (0.3)',
  body: 'Standard buttons can be remapped to gamepad buttons, 2-key combos, keyboard keys, or 1–30/sec Turbo. The 8 extra buttons (M1, M2, M3/Left Triangle, M4/Right Triangle, LM, RM, LK, RK) take a single key or a macro up to 20 steps.',
  tip: 'Use Diagram / List at the top right to switch views. Restoring M4 NS Screenshot alone needs L9M, L9R, L95, or 0.3 (L30) firmware.'
};

const LEGEND_PROFILE_TIP = {
  title: 'Factory Profile Slot (1–4)',
  body: 'Chooses which onboard profile slot you are viewing or editing. Switching slots from the browser requires stock ZDU01, LC6, LC7, L94, L9M, L9R, L95, or L30 (0.3) firmware.',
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
  title: 'Legend Trigger Deadzone (0.3)',
  body: 'Start ignores light touches at the top of the pull; End hits 100% earlier for a hair-trigger feel. Start + End must stay under 100%. Edits wait until you click Apply & Verify.',
  tip: 'Resetting defaults to 4% / 0%, though some micro-switch triggers still self-fire below 7% Start Deadzone.'
};

const LEGEND_CAL_TIP = {
  title: '3-Press Trigger Calibration',
  body: 'Measures resting trigger position and 3 full pulls without touching your stick calibration. Sets at least a 4% starting deadzone on 0.3 (bump to 7%+ manually if triggers self-fire).'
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
      tip: 'Needs RS1 firmware on Classic CE40U, or L9R / L95 / L30 (0.3) on Ultimate Legend.'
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
      body: 'Calibrates Resting Center, 4-Way Recenter, 4-Way Endpoint, and 8-Way Rim one step at a time, with toggles for all 4 calibration switches. Passing the first two steps is enough to apply — Endpoint and Rim are optional if they keep failing.',
      tip: 'Works on Classic CE40U and rebuilt Ultimate Legend 0.3 (0xf0..0xff F7 marker). Use Factory Calibration for quick daily setup.'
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
      body: 'Ignores tiny sensor flicker when you stop or barely move the stick. Lower letters hold steadier; higher letters respond faster to small nudges.',
      options: {
        'A–C': 'Firm grip (4, 3, 2 counts). Hides tremor, feels slightly sticky on tiny moves.',
        'D–E': 'Light grip (0.5, 0.25 counts). Balanced feel for most games.',
        'F': 'Off (0 counts). Rawest response with zero dead resistance.',
        'G (Fluid · Beta)': 'Experimental grade on compatible firmware. Low-friction, smooth micro-movement.',
        'H (Calm · Beta)': 'Experimental grade like G, tuned slightly steadier and calmer.'
      },
      tip: 'Start on E or F for fine aiming. G and H appear on both sticks if your firmware supports them.',
      tech: 'Technical: Counts shown are for 0.11+ firmware (0.6–0.10 used D = 1, E = 0.5). G/H internals are closed-source inside the firmware; on release Legend 0.3, saved G/H profiles load as F.'
    }
  },
  {
    selector: '.sample-algorithm .tune-row',
    tip: {
      title: 'Sampling Algorithm',
      body: 'Chooses how the firmware reads raw stick sensor data. Right Stick and Shift Right Stick only.',
      options: {
        'Standard': 'The original stick sampling method.',
        'Precision': 'Newer sampler (default on 0.34.2+ / 0.4) for cleaner small-movement tracking.'
      },
      tip: 'Leave on Precision unless you specifically like the older Standard feel.',
      tech: 'Technical: Left Stick is locked to Standard in firmware. Grade-byte flag 0x20 = Precision, 0x00 = Standard (legacy 0x10 converts on edit); internal DSP math is closed-source.'
    }
  },
  {
    selector: '#filterControls .tune-row',
    tip: {
      title: 'Low-Latency Mode 2.0',
      body: 'Changes the order in which stick filters run so updates reach USB sooner. Replaces the older Low-Latency Mode 1.0 toggle on compatible 0.4 builds.',
      options: {
        'Standard': 'Original 0.3 filter order.',
        'Low-Latency': 'Grouped batch-filter order for lower processing delay.'
      },
      tip: 'Works at any USB polling rate — unlike 1.0, it isn’t locked to 8000 Hz.',
      tech: 'Technical: SET byte 33 bit 6 (0x40) vs 0x10 for legacy 1.0. Exact DSP timing lives inside the closed-source firmware.'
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
    selector: '#leftWindowRange, #rightWindowRange',
    tip: {
      title: 'Smoothing Window Slider',
      body: 'Sets how many stick reads in a row get averaged (1 = off / rawest, 32 = smoothest). Higher sampling rates shrink the millisecond delay.',
      tip: '16 samples = 2.0 ms @ 8 kHz, 0.25 ms @ 64 kHz, 0.125 ms @ 128 kHz.'
    }
  },
  {
    selector: '#leftThresholdRange, #rightThresholdRange',
    tip: {
      title: 'Flick Bypass Threshold Slider',
      body: 'The left half zooms in on 0–64 so common values are easier to pick; the right half covers 64–1024. Lower = pauses smoothing sooner on fast flicks. Slide all the way left (0) to disable bypass.',
      tip: 'Needs 2 fast jumps in a row so stray noise won’t turn smoothing off.'
    }
  },
  {
    selector: '.axis-flips',
    tip: {
      title: 'Axis Flip',
      body: 'Inverts left/right (X) or up/down (Y) inside the controller itself — handy if a game has no invert toggle.'
    }
  },
  {
    selector: '#leftMode',
    tip: {
      title: 'Quick Presets (A–H)',
      body: 'One-click bundles that set Grade, Smoothing, Flick Bypass, and Radial/Angular Stability together.',
      options: {
        'A Steady': 'Heavy smoothing and strongest straight-line hold. Best for shaky hands.',
        'B Precise': 'Smooth with firm push-depth control for careful small moves.',
        'C Balanced': 'Light smoothing all around. Safe everyday starting point.',
        'D Tracking': 'No hysteresis and no Radial/Angular lock — best for smooth tracking.',
        'E Agile': 'Shorter smoothing window for fast direction changes.',
        'F Snappy': 'No hysteresis, quick flick bypass, medium Radial/Angular hold.',
        'G Fluid (Beta)': 'Experimental G grade with Polar off — light, low-friction feel.',
        'H Calm (Beta)': 'Experimental H grade with Polar off — like G, slightly steadier.'
      },
      tip: 'Open Expert Mode below to tweak any single value.',
      tech: 'G/H only appear on supported firmware (Window 16 / Bypass 24, or 32 / 80 at 128 kHz on 0.32+ builds).'
    }
  },
  {
    selector: '#rightMode',
    tip: {
      title: 'Quick Presets (A–H)',
      body: 'One-click bundles that set Grade, Smoothing, Flick Bypass, and Radial/Angular Stability together.',
      options: {
        'A Steady': 'Heavy smoothing and strongest straight-line hold. Best for shaky hands.',
        'B Precise': 'Smooth with firm push-depth control for careful micro-aim.',
        'C Balanced': 'Light smoothing all around. Safe everyday starting point.',
        'D Tracking': 'No hysteresis and no Radial/Angular lock — best for smooth tracking.',
        'E Agile': 'Shorter smoothing window for fast target swaps.',
        'F Snappy': 'No hysteresis, quick flick bypass, medium Radial/Angular hold.',
        'G Fluid (Beta)': 'Experimental G grade with Polar off — light, low-friction tracking.',
        'H Calm (Beta)': 'Experimental H grade with Polar off — like G, slightly steadier.'
      },
      tip: 'For pure raw output: Grade F, Window 1, Radial Off, Angular Off.',
      tech: 'G/H only appear on supported firmware (Window 16 / Bypass 24, or 32 / 80 at 128 kHz on 0.32+ builds).'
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
    body: 'Ignores small movement near center to hide stick drift (0–99%). Higher stops more drift but adds a wider “dead” spot before your aim moves.',
    tip: 'Leave at 0% if your game already has a deadzone slider so they don’t stack.'
  },
  '1': {
    title: 'Outer Deadzone',
    body: 'Makes the stick hit 100% output before touching the physical shell edge (0–99%). Handy if a worn stick falls short or you want faster full-tilt turns.',
    tip: 'Leave at 0% unless you want a shorter stick throw.'
  },
  '2': {
    title: 'Anti-Deadzone',
    body: 'Skips straight past a small center zone to cancel a built-in deadzone a game won’t let you lower (0–99%). Can cause drift if the game has no deadzone of its own.',
    tip: 'Leave at 0% unless a game forces a large deadzone.'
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

  const show = () => openTip(btn, tip, targetSelect);
  btn.addEventListener('mouseenter', show);
  btn.addEventListener('focus', show);
  btn.addEventListener('mouseleave', scheduleClose);
  btn.addEventListener('blur', () => {
    setTimeout(() => {
      if (activeBtn === btn && !pop?.matches(':hover')) closeTip();
    }, 100);
  });
  btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (activeBtn === btn && pop && !pop.hidden) closeTip();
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
      if (selector === '#leftMode' || selector === '#rightMode') {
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
