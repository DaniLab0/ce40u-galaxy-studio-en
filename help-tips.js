// Help tooltips for dropdowns, sliders, and 0.3 controls.
// Read-only UI overlay. Never touches HID packets, values, or event handlers.

const STEP_OPTS = {
  '1': 'Off. Every stick reading goes through as is.',
  '2': 'Hides 1-count sensor flicker.',
  '4': 'Clears light shake without making slow turns jerky.',
  '8': 'Common pick for movement sticks.',
  '16': 'Steadier, though slow aiming starts to feel notched.',
  '32': 'Blocks heavy shake. You will feel steps when moving slow.',
  '64': 'Very coarse. Small movements jump in chunks.',
  'custom': 'Type any whole number from 1 to 255 (1 turns it off).'
};

const SNAP_OPTS = {
  '0': 'Off. Quickest left-right reversals.',
  '1': 'Light (~10 ms hold from 50%). Catches small spring bounce.',
  '2': 'Adaptive (~12 ms dynamic). Changes with how hard you let go.',
  '3': 'Strong (~20 ms hold from 0%). Kills big bounce, can slow quick counter-flicks.'
};

const WINDOW_OPTS = {
  '1': 'No averaging. Instant, raw noise included.',
  '2': '2 reads. Slight noise cut (0.25 ms at 8 kHz, 0.03 ms at 64 kHz).',
  '4': '4 reads. Light cleanup (0.50 ms at 8 kHz, 0.06 ms at 64 kHz).',
  '8': '8 reads. Steadier (1.0 ms at 8 kHz, 0.125 ms at 64 kHz, 0.063 ms at 128 kHz).',
  '16': '16 reads. Noticeably smoother (2.0 ms at 8 kHz, 0.25 ms at 64 kHz, 0.125 ms at 128 kHz).',
  '32': '32 reads. Heaviest averaging (4.0 ms at 8 kHz, 0.50 ms at 64 kHz, 0.25 ms at 128 kHz).'
};

const RADIAL_OPTS = {
  '0': 'Off. Leaves push distance alone.',
  '1': 'Light (125 µs). Takes minor wobble off rim holds.',
  '2': 'Medium (250 µs). Steadies shaky rim pressure. Fast flicks skip it.',
  '3': 'Strong (500 µs). Steadiest distance, softer push-and-pull feel.'
};

const TURN_OPTS = {
  '0': 'Off. Stick angle reacts right away.',
  '1': 'Light (125 µs). Cuts tiny sideways drift on straight pushes.',
  '2': 'Medium (250 µs). Keeps lines straighter, softens small turns a bit.',
  '3': 'Strong (500 µs). Locks straight pushes hard. Quick nudges lag slightly.'
};

const BOUND_OPTS = {
  '0': 'Natural stick shape with no reshaping.',
  '1': 'Round ring (0.7071 max diagonal). Good for racing and Rocket League at 1.45+ sens.',
  '2': 'Blends the round edge toward a square using Squareness Blend.',
  '3': 'Lets diagonals hit 100% on both X and Y together.'
};

const TRIGGER_OPTS = {
  '0': 'Starts as soon as you click Start Recording.',
  '3277': 'Waits until a stick moves past 10%.',
  '16384': 'Waits until a stick hits 50%. Good for flick tests.',
  '26214': 'Waits until a stick hits 80%. Good for snapback tests.'
};

const STRIDE_OPTS = {
  '1': 'Keeps every batch. Most detail, shortest clip.',
  '2': 'Keeps every 2nd batch. Twice as long.',
  '4': 'Keeps every 4th batch.',
  '8': 'Keeps every 8th batch.',
  '16': 'Keeps every 16th batch. Works well for slow circles.',
  '32': 'Keeps every 32nd batch.',
  '64': 'Keeps every 64th batch.',
  '128': 'Keeps every 128th batch. Longest clip, lowest detail.'
};

const AUTO_KIND_OPTS = {
  'snap': 'Checks Off, Light, Adaptive, and Strong on natural release bounce (Step locked at 1).',
  'reverse': 'Tests whether Anti-Snapback slows flicks to the opposite side.',
  'step': 'Compares Step 1, 8, 32, and 128 on slow pushes (Anti-Snapback off).',
  'usb': 'Checks real packet rate from 1000 to 8000 Hz (1000 Hz only on slower USB ports).',
  'dual': 'Sweeps both sticks at 8000 Hz (needs High-Speed USB).',
  'micro': 'Compares Grades D, E, and F (D8, E8, F8, F32) on slow vertical moves.',
  'still': 'Records both sticks sitting still at F32 to measure resting noise.'
};

const SHORTCUT_KEY_OPTS = {
  'off': 'No shortcut combo.',
  'back-start': 'Hold Back + Start for 0.8 s to open the link.',
  'back': 'Hold Back for 0.8 s.',
  'start': 'Hold Start for 0.8 s.',
  'ls-rs': 'Hold both stick clicks (LS + RS) for 0.8 s.'
};

const TIP_BY_ID = {
  leftStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Waits until the stick moves this many counts (out of 32,767) before sending a new value. Skipped when crossing center or hitting the rim.',
    options: STEP_OPTS,
    tip: '1 to 4 keeps things sharp. 4 to 8 calms down a twitchy movement stick.'
  },
  rightStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Waits until the stick moves this many counts (out of 32,767) before updating aim. Skipped at center and at full tilt.',
    options: STEP_OPTS,
    tip: 'Stay around 1 to 4 for aiming. Higher values make slow tracking jump.'
  },
  leftSnap: {
    title: 'Anti-Snapback (Left Stick)',
    body: 'Letting go from a hard push (>70%) can make the spring whip past center. This mutes that brief rebound for up to 24 ms and drops off if you push past 65% the other way.',
    options: SNAP_OPTS,
    tip: 'Start at Off or Light. Strong can delay fast counter-strafes or half-flips.'
  },
  rightSnap: {
    title: 'Anti-Snapback (Right Stick)',
    body: 'Hides brief spring bounce past center after letting go from a hard flick (>70%). Cancels as soon as you push past 65% the opposite way.',
    options: SNAP_OPTS,
    tip: 'Leave it Off unless you see your crosshair kick back when you let go.'
  },
  leftWindow: {
    title: 'Smoothing Window',
    body: 'Averages this many sensor reads in a row to cut down noise. How many milliseconds that takes depends on Stick Sampling Rate.',
    options: WINDOW_OPTS,
    tip: 'At 64 or 128 kHz, 16 reads is only 0.125 to 0.25 ms. At 8 kHz it is 2 ms.'
  },
  rightWindow: {
    title: 'Smoothing Window',
    body: 'Averages recent sensor reads to steady aim. Faster sampling rates shrink the actual time delay.',
    options: WINDOW_OPTS,
    tip: 'Most FPS players sit at 4 to 16 (on 64–128 kHz). Rocket League players usually run 1 to 4.'
  },
  leftThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Turns smoothing off during fast flicks. Needs 2 fast jumps in a row so one random blip won’t trip it.',
    tip: 'Enter 4 to 1024 (lower triggers sooner), or 0 to turn bypass off.'
  },
  rightThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Skips the smoothing window on quick aim flicks. Waits for 2 fast jumps in a row to ignore stray noise spikes.',
    tip: '24 to 48 works for most FPS setups. 0 turns it off.'
  },
  leftRadial: {
    title: 'Radial Stability',
    body: 'Smooths changes in how far the stick is pushed out. Ignores moves under 2% and single-tick jumps over 0.59%.',
    options: RADIAL_OPTS,
    tip: 'Light or Medium helps hold clean steering arcs. Leave Off for raw Rocket League.'
  },
  rightRadial: {
    title: 'Radial Stability',
    body: 'Smooths distance wobble on the aim stick. Ignores moves under 2% and single-tick jumps over 0.59%.',
    options: RADIAL_OPTS,
    tip: 'F: Rapid Snap sets this to Medium too. Only D: Tracking leaves both polar filters off.'
  },
  leftTurn: {
    title: 'Angular Stability',
    body: 'Smooths small side-to-side angle wobble so straight pushes stay straighter. Ignores moves under 2% and jumps over 0.59%.',
    options: TURN_OPTS,
    tip: 'Usually Off for racing and Rocket League.'
  },
  rightTurn: {
    title: 'Angular Stability',
    body: 'Smooths small angle wobble on the aim stick. Ignores moves under 2% and fast jumps over 0.59%.',
    options: TURN_OPTS,
    tip: 'Off or Light keeps micro-tracking quick.'
  },
  labTrigger: {
    title: 'Trigger Mode',
    body: 'Sets whether the 512-frame recording starts right away or waits for a stick push.',
    options: TRIGGER_OPTS
  },
  labStride: {
    title: 'Capture Stride',
    body: 'Every clip holds 512 points total. Smaller stride zooms in on fast flicks; larger stride records longer.',
    options: STRIDE_OPTS,
    tip: 'Use 1 for flicks and latency, 16 to 32 for slow stick circles.'
  },
  labHistory: {
    title: 'Session Recordings',
    body: 'Switch between 512-frame clips saved during this session so you can compare them or export CSV files.',
    tip: 'Clips clear when you reload or unplug.'
  },
  autoKind: {
    title: 'Test Item',
    body: 'Runs a guided test that swaps settings temporarily in RAM and prints the results side by side.',
    options: AUTO_KIND_OPTS
  },
  autoSide: {
    title: 'Stick',
    body: 'Which stick to test: Left (movement/steering) or Right (camera/aim).'
  },
  autoReps: {
    title: 'Runs per Level',
    body: 'How many tries you run for each setting.',
    options: {
      '1': '1 try per setting.',
      '3': '3 tries per setting and keeps the middle score so one bad pull doesn’t skew it.'
    }
  },
  shortcutKey: {
    title: 'Controller Shortcut',
    body: 'Hold this combo for 0.8 s to open your webpage with the Windows launcher app.',
    options: SHORTCUT_KEY_OPTS,
    tip: 'Needs the local Windows launcher. Off on this static mirror.'
  },
  shortcutPad: {
    title: 'XInput Controller Slot',
    body: 'Which Windows player slot (1 to 4) listens for the shortcut.',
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
    tip: 'Set both Primary and Secondary to None to turn the button off.'
  },
  mappingSecond: {
    title: 'Secondary Output',
    body: 'Fires a second button at the same time (like A + RB). Leave at None for a normal single button.'
  },
  oversamplingToggle: {
    title: 'Oversampling',
    body: 'Averages several sensor reads per update to calm the stick down. Fast back-and-forth flips can feel a bit slower.'
  },
  antiJitterToggle: {
    title: 'Anti-Jitter',
    body: 'Cuts tiny sensor flicker at rest or slow speeds. Needs firmware that supports it.'
  },
  usbRateLabel: {
    title: 'USB Polling Rate',
    body: 'How often the controller reports to your PC over USB (250 Hz = 4 ms, 1000 Hz = 1 ms, 2000 Hz = 0.5 ms, 8000 Hz = 0.125 ms).',
    tip: '2000 Hz is plenty for most PCs. Only use 4000–8000 Hz if you don’t drop packets.'
  },
  stickStep: {
    title: 'Step (Output Hysteresis)',
    body: 'Shake filter shared by both sticks. 1 turns it off. Higher numbers ignore bigger wobbles before sending a change.'
  }
};

const BOUND_TIP = {
  title: 'Boundary Shape',
  body: 'Controls what happens when you push diagonally into the corner of the shell.',
  options: BOUND_OPTS,
  tip: 'In Rocket League, 1.45+ sens already hits full diagonal pitch and yaw on Circle.'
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
  body: 'Standard buttons support gamepad remaps, dual-key combos, keyboard keys, and 1–30/s Turbo. Eight extra buttons (M1, M2, M3/Left Triangle, M4/Right Triangle, LM, RM, LK, RK) take a single key or a macro up to 20 steps.',
  tip: 'Use Diagram / List at the top right to switch views. Restoring M4 NS Screenshot needs L9M, L9R, L95, or 0.3 (L30) firmware.'
};

const LEGEND_PROFILE_TIP = {
  title: 'Factory Profile Slot (1–4)',
  body: 'Switches which onboard profile you are viewing or editing. Needs stock ZDU01, LC6, LC7, L94, L9M, L9R, L95, or L30 (0.3) firmware to switch from the webpage.',
  tip: 'On older bridges, switch profiles on the controller and click Reload.'
};

const LEGEND_TURBO_TIP = {
  title: 'Turbo Mode (1–30/sec)',
  body: 'Off sends one normal press. Semi-Auto repeats while you hold the button. Full-Auto keeps repeating automatically. Speed goes from 1 to 30 presses per second.'
};

const LEGEND_MACRO_TRIGGER_TIP = {
  title: 'Macro Trigger Mode',
  body: 'Hold runs the macro while the button is pressed. Tap / Toggle starts it on one press and stops or finishes depending on Loop.'
};

const LEGEND_TRIGGERS_TIP = {
  title: 'Legend Trigger Deadzone (0.3)',
  body: 'Start ignores light pulls; End hits 100% sooner. Start + End must stay below 100%. Click Apply & Verify to send your changes.',
  tip: 'Resetting defaults to 4% / 0%, though some micro-switch triggers still self-fire below 7% start deadzone.'
};

const LEGEND_CAL_TIP = {
  title: '3-Press Trigger Calibration',
  body: 'Measures rest position and 3 full pulls without changing stick calibration. Floors start deadzone at 4% on 0.3 (raise to 7%+ if your triggers self-fire).'
};

const STOCK_KEYS_TIP = {
  title: 'Factory Button Mapping',
  body: 'Shows up for stock Ultimate Legend (ZDU01) controllers. Lets you remap buttons, combos, Turbo, and 20-step macros without installing custom firmware.'
};

const SECTION_TIPS = [
  {
    selector: '#restoreDefaults',
    tip: {
      title: 'Restore Defaults',
      body: 'Resets mappings, macros, and defaults on the active factory profile slot, then reads back all 16 standard buttons to confirm.',
      tip: 'Needs RS1 test firmware on Classic CE40U, or L9R / L95 / L30 (0.3) on Ultimate Legend.'
    }
  },
  {
    selector: '[data-page="outerTest"], #outerTest .outer-tools p',
    tip: {
      title: 'Outer Rim Test',
      body: 'Live circularity sweep for both sticks. Spin each stick along the rim to fill all 32 directions and see average radius error and minimum reach % (0% blue to 15%+ red).',
      tip: 'Reads USB trace when connected to Galaxy firmware, or standard Gamepad API otherwise.'
    }
  },
  {
    selector: '[data-page="tuneAdvanced"], #labAdvanced h3',
    tip: {
      title: 'Advanced Calibration (4-Step)',
      body: 'Measures Resting Center, 4-Way Recenter, 4-Way Endpoint, and 8-Way Rim one step at a time, with toggles for all 4 calibration switches.',
      tip: 'Works on Classic CE40U and rebuilt Ultimate Legend 0.3 (0xf0..0xff F7 marker). Use Factory Calibration for daily quick setup.'
    }
  },
  {
    selector: '#tuneApply',
    tip: {
      title: 'Apply Settings',
      body: 'Sends your Stick Feel draft to the controller and verifies readback. Unapplied changes stay local until you click Apply Settings.'
    }
  },
  {
    selector: '.grade-title',
    tip: {
      title: 'ADC Hysteresis Grade',
      body: 'How much tiny wobble the raw sensor ignores before changing direction. On 0.11+ firmware (through 0.3): A = 4.00, B = 3.00, C = 2.00, D = 0.50, E = 0.25, F = 0.00 (off). Older 0.6–0.10 used D = 1.00 and E = 0.50.',
      tip: 'Use E or F for minimal resistance.'
    }
  },
  {
    selector: '#tuneRates > summary',
    tip: {
      title: 'Sampling & Polling Rates',
      body: 'Sampling Rate (kHz) is how fast the controller reads the sticks. Polling Rate (Hz) is how often it reports to your PC over USB.',
      tip: '64 kHz sampling with 2000 Hz polling keeps smoothing delay under 0.5 ms.'
    }
  },
  {
    selector: '#leftWindowRange, #rightWindowRange',
    tip: {
      title: 'Smoothing Window Slider',
      body: 'Sets how many stick reads in a row get averaged (1 = off, 32 = smoothest). Higher sampling rates cut the millisecond delay.',
      tip: '16 scans = 2.0 ms @ 8 kHz, 0.25 ms @ 64 kHz, 0.125 ms @ 128 kHz.'
    }
  },
  {
    selector: '#leftThresholdRange, #rightThresholdRange',
    tip: {
      title: 'Flick Bypass Threshold Slider',
      body: 'The left half of the track zooms in on 0–64 so common values are easier to pick. The right half covers 64–1024. Drag all the way left (0) to turn bypass off.',
      tip: 'Waits for 2 fast jumps in a row so stray noise won’t turn smoothing off.'
    }
  },
  {
    selector: '.axis-flips',
    tip: {
      title: 'Axis Flip',
      body: 'Flips left/right (X) or up/down (Y) in hardware. Handy if a game lacks an invert option.'
    }
  },
  {
    selector: '#leftMode',
    tip: {
      title: 'Quick Presets (A–F)',
      body: 'Sets Grade, Window, Flick Bypass, Radial, and Angular at once. D: Tracking is the only A–F button with both polar filters off. F: Rapid Snap still turns on Medium (250 µs) Radial and Angular.',
      tip: 'Open Expert Mode to adjust each knob on its own.'
    }
  },
  {
    selector: '#rightMode',
    tip: {
      title: 'Quick Presets (A–F)',
      body: 'Sets Grade, Window, Flick Bypass, Radial, and Angular at once. D: Tracking is the only A–F button with both polar filters off. F: Rapid Snap still turns on Medium (250 µs) Radial and Angular.',
      tip: 'For pure raw output: Grade F, Window 1, Radial Off, Angular Off.'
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
    body: 'Ignores tiny movement near center to hide drift (0–99%).',
    tip: 'Leave at 0% if your game already has a deadzone slider so they don’t stack.'
  },
  '1': {
    title: 'Outer Deadzone',
    body: 'Hits 100% output before the stick reaches the shell edge (0–99%).',
    tip: 'Leave at 0% unless you want a shorter stick throw.'
  },
  '2': {
    title: 'Anti-Deadzone',
    body: 'Pushes output outward from center to counter a forced in-game deadzone (0–99%).',
    tip: 'Leave at 0% unless a game has a deadzone you can’t lower.'
  },
  '3': {
    title: 'X Sensitivity',
    body: 'Scales left/right speed (0–200%). 100% is normal.'
  },
  '4': {
    title: 'Y Sensitivity',
    body: 'Scales up/down speed (0–200%). 100% is normal.'
  },
  '5': {
    title: 'Squareness Blend',
    body: 'Only active when Boundary Shape is Circle-to-Square. Higher pulls diagonals closer to a square corner (0–100%).',
    tip: 'Handy in Rocket League under 1.35 sens. Above 1.45, stick with Circle.'
  },
  '6': {
    title: 'Axial Snap',
    body: 'Pulls nearly straight pushes onto exact 0°/90° lines (0–40%).',
    tip: 'Leave at 0% for FPS, Racing, and Rocket League so diagonals don’t stick.'
  }
};

// Shared floating popover state
let pop, popTitle, popBody, popList, popTip, activeBtn = null, hideTimer = null;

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
    '<p class="ht-pop-tip" hidden></p>';
  document.body.append(pop);
  popTitle = pop.querySelector('.ht-pop-title');
  popBody = pop.querySelector('.ht-pop-body');
  popList = pop.querySelector('.ht-pop-list');
  popTip = pop.querySelector('.ht-pop-tip');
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
  const inlineTitle = host.matches('.grade-title') ? host.querySelector(':scope > strong')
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
  const wrapping = el.closest('label');
  if (wrapping) return wrapping;
  return el.parentElement;
}

function decorate() {
  for (const [id, tip] of Object.entries(TIP_BY_ID)) {
    const el = document.getElementById(id);
    if (!el) continue;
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
