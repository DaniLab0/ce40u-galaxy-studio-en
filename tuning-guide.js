// Side drawer hosting three standalone read-only views:
// What's New (0.29.4 vs 0.29.3), All Settings (reference wall), and Tuning Guide.

const VIEW_META = {
  'whats-new': {
    title: "What's New",
    badge: '0.29.4 vs 0.29.3',
    badgeClass: 'tg-badge tg-badge-new',
    wide: false,
    toggleId: 'whatsNewToggle'
  },
  'all-settings': {
    title: 'All Settings',
    badge: 'Reference · 0.29.4',
    badgeClass: 'tg-badge tg-badge-ref',
    wide: true,
    toggleId: 'allSettingsToggle'
  },
  guide: {
    title: 'Game Tuning Guide',
    badge: 'Read-Only Reference',
    badgeClass: 'tg-badge',
    wide: false,
    toggleId: 'tuningGuideToggle'
  }
};

const DRAWER_HTML = `
  <div class="tg-head">
    <div>
      <h2 id="tgDrawerTitle">Game Tuning Guide</h2>
      <span class="tg-badge" id="tgDrawerBadge">Read-Only Reference</span>
    </div>
    <button type="button" class="tg-close" id="tuningGuideClose" aria-label="Close panel">&times;</button>
  </div>
  <div class="tg-scroll" id="tgScroll">

    <section id="tgViewWhatsNew" class="tg-panel" aria-labelledby="tgDrawerTitle" hidden>
      <p class="tg-whatsnew-lead">
        This compares the current English mirror (synced with CN web driver <strong>0.29.4</strong>) against the previous <strong>0.29.3</strong> release.
        The 0.29.4 update is mainly for the <strong>Ultimate Legend (ZDU01)</strong>, which adds firmware tag <code>L94</code>. The <strong>CE40U</strong> is still on <code>0.29.3</code>.
      </p>

      <div class="tg-card">
        <h3>Quick Diff: 0.29.3 to 0.29.4</h3>
        <table class="tg-diff-table">
          <thead>
            <tr><th>Area</th><th>0.29.3</th><th>0.29.4</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>Saving edits</td>
              <td>Manual Apply / Save buttons</td>
              <td>Auto-syncs live when Read-Only Lock is off</td>
            </tr>
            <tr>
              <td>Legend button map</td>
              <td>Legacy U2 mapping table</td>
              <td>Native U1 protocol with Profiles 1&ndash;4, combos, keyboard keys, Turbo, and 20-step macros</td>
            </tr>
            <tr>
              <td>Stock ZDU01</td>
              <td>Needed Galaxy firmware first</td>
              <td><strong>Factory Button Mapping</strong> works straight from the connect card</td>
            </tr>
            <tr>
              <td>Legend triggers</td>
              <td>No dedicated trigger panel</td>
              <td>Auto-saving deadzone panel (7% default) plus 3-press travel calibration</td>
            </tr>
            <tr>
              <td>Trigger readout</td>
              <td>Single report path</td>
              <td>On <code>LC7</code>/<code>L94</code>, calibration reads physical F5 travel while Button Test reads final U1 output (F11)</td>
            </tr>
            <tr>
              <td>Stick Feel UI</td>
              <td>Separate Legacy Presets dropdown</td>
              <td>Dropdown removed; unified Expert Mode with a dual-scale Flick Bypass slider</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="tg-card">
        <h3>What Actually Changed</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>Auto-Save (Live Sync):</b> Most Apply buttons are gone. With Read-Only Lock off, changes to deadzones, curves, lights, profiles, and stick feel send right away and finish before you switch pages or unplug. With Read-Only Lock on (the default), nothing is sent or queued for later.</li>
          <li><b>Legend Native Button Mapping:</b> Moves to the controller's own U1 channel (<code>legend-native-protocol.js</code>). You get an interactive SVG controller map for the 16 standard buttons (dual-key combos, keyboard keys, 1&ndash;30/s Turbo) and the 6 extra buttons (<code>M1, M2, LM, RM, LK, RK</code>) with single remaps or macros up to 20 steps. Live recording captures both gamepad and keyboard inputs.</li>
          <li><b>Firmware Gating for Bridges:</b> Older Galaxy bridges (<code>LC4</code>/<code>LC5</code>) have fewer U1 features (for example, only a single 20 ms hold / 40 ms gap macro step). Switching Profiles 1&ndash;4 from the web page needs stock ZDU01, <code>LC6</code>, <code>LC7</code>, or <code>L94</code>. On earlier versions, switch profiles on the controller and hit Reload.</li>
          <li><b>Factory Button Mapping:</b> Plug in a stock Ultimate Legend and a <strong>Factory Button Mapping</strong> button appears on the connect card. You can edit buttons, combos, and macros without installing custom firmware.</li>
          <li><b>Legend Trigger Deadzone &amp; Calibration:</b> Empty boot profiles default to <strong>7%</strong> deadzone when unlocked because micro-switch triggers can trigger on their own below 7%. Edits save to your boot profile about 0.45 s after you stop dragging. The 3-press calibration measures rest and full pull without touching stick calibration.</li>
          <li><b>Two Upstream Quirks Worth Knowing:</b> First, the Chinese site's trigger calibration message says <em>end</em> deadzone &ge;7%, while the code actually sets a 7% minimum on the <em>start</em> deadzone (which matches how self-triggering happens). Second, <code>LC7</code> and <code>L94</code> split raw F5 trigger travel (used for calibration) from final F11 trigger output (shown in Button Test and the live output bar).</li>
          <li><b>Zoomed Flick Bypass Slider:</b> Expert Mode's Flick Bypass slider gives the lower half of the track to <code>0&ndash;64</code> so common FPS values are easier to hit, and packs <code>64&ndash;1024</code> into the upper half. You can still type exact numbers or nudge by 1 with arrow keys.</li>
          <li><b>Legacy Presets Dropdown Removed:</b> Upstream dropped the old Legacy Presets dropdown in 0.29.4. If you liked one of those feels, the manual Grade / Window / Bypass / Polar recipes are kept in <strong>All Settings &rarr; Stick Feel</strong>.</li>
        </ul>
      </div>

      <div class="tg-callout">
        <strong>Still disabled on this mirror:</strong> This site stays a translated web tool, not a firmware installer. Server endpoints (<code>/api/releases</code>, <code>/api/transfer/</code>, <code>/stage2/</code>, and <code>/api/shortcut</code>) remain blocked. Use <strong>Firmware Updates (External)</strong> in the top bar for official updates or Factory 1.09 recovery.
      </div>
    </section>

    <section id="tgViewAllSettings" class="tg-panel tg-ref-panel" aria-labelledby="tgDrawerTitle" hidden>
      <div class="tg-filter-bar" role="group" aria-label="Filter settings by section">
        <button type="button" class="tg-chip is-active" data-tg-filter="all">All</button>
        <button type="button" class="tg-chip tg-chip-feel" data-tg-filter="feel">Stick Feel</button>
        <button type="button" class="tg-chip tg-chip-dz" data-tg-filter="dz">Deadzone &amp; Curves</button>
        <button type="button" class="tg-chip tg-chip-cal" data-tg-filter="cal">Calibration</button>
        <button type="button" class="tg-chip tg-chip-more" data-tg-filter="more">Buttons &amp; More</button>
        <button type="button" class="tg-chip tg-chip-bar" data-tg-filter="bar">Top Bar</button>
      </div>

      <section class="tg-sec tg-sec-bar" data-tg-sec="bar">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Top Bar &amp; Safety</h3><span class="tg-tag">Controls</span></div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Read-Only Lock</strong><span class="tg-pill">Default ON</span></div>
          <p>Blocks every controller write while ON: auto-saves, slot switches, calibration saves, and button remaps. Turns back ON every time you reload the page. Unlock it when you want changes to send.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Auto-Save (Live Sync)<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">Behavior</span></div>
          <p>Replaces most Apply buttons. When Read-Only Lock is off, edits send shortly after you change a control and finish before switching tabs or disconnecting. Locked edits get dropped instead of saved up for later.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Firmware Updates (External)</strong><span class="tg-pill">Info Only</span></div>
          <p>Opens a link to <code>ce40u.michong.vip</code> for official firmware flashing or Factory 1.09 recovery. Static and offline copies never flash firmware.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Offline Copy</strong><span class="tg-pill">ZIP ~2.0 MB</span></div>
          <p>Downloads this site as plain HTML, CSS, JS, images, and small local server scripts so you can run it without internet.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>What&apos;s New / All Settings / Tuning Guide<span class="tg-new-tag">Updated</span></strong><span class="tg-pill">Read-Only</span></div>
          <p>Three separate top-bar panels: changelog (<code>0.29.4 vs 0.29.3</code>), this full reference list, and game starting points.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-feel" data-tg-sec="feel">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Stick Feel</h3><span class="tg-tag">u2-tune / legend-tune</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Quick Presets (A&ndash;F)</strong><span class="tg-pill">Bundle</span></div>
          <p>Each button sets five values at once: Grade, Smoothing Window, Flick Bypass, Radial Stability, and Angular Stability. Only <strong>D: Tracking</strong> leaves both polar filters off. <strong>F: Rapid Snap</strong> still sets Medium (250 &micro;s) Radial and Angular.</p>
          <table class="tg-mini">
            <thead><tr><th>Preset</th><th>Grade</th><th>Win</th><th>Bypass</th><th>Radial / Angular</th></tr></thead>
            <tbody>
              <tr><td>A: Steady</td><td>D</td><td>32</td><td>64</td><td>Strong / Strong</td></tr>
              <tr><td>B: Precision</td><td>E</td><td>32</td><td>48</td><td>Strong / Med</td></tr>
              <tr><td>C: Balanced</td><td>E</td><td>32</td><td>40</td><td>Light / Light</td></tr>
              <tr><td>D: Tracking</td><td>F</td><td>32</td><td>32</td><td>Off / Off</td></tr>
              <tr><td>E: Agile</td><td>D</td><td>16</td><td>32</td><td>Med / Light</td></tr>
              <tr><td>F: Rapid Snap</td><td>F</td><td>16</td><td>24</td><td>Med / Med</td></tr>
            </tbody>
          </table>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Step (Output Hysteresis)</strong><span class="tg-pill">1&ndash;255</span></div>
          <p>Holds the output still until the stick moves by this many counts (out of 32,767). It skips this check when crossing center or hitting the outer edge so you still hit 0 and 100%.</p>
          <ul class="tg-opts">
            <li><code>1</code> <b>Fine/Off</b> (Legend: Ultra-Fine): Off. Every tiny change is sent.</li>
            <li><code>2</code> <b>Very Fine</b> (Legend: Fine): Hides 1-count flicker.</li>
            <li><code>4</code> <b>Smooth</b>: Light shake cleanup; slow aim stays fine.</li>
            <li><code>8</code> <b>Balanced</b>: Common choice for movement sticks.</li>
            <li><code>16</code> <b>Stable</b>: Calmer, though slow aim can feel slightly notched.</li>
            <li><code>32</code> <b>Stepped</b> (Legend: Coarse): Heavy shake filter with visible steps.</li>
            <li><code>64</code> <b>Coarse</b> (Legend: Heavy Coarse): Big jumps between readings.</li>
            <li><code>Custom</code>: Any whole number from 1 to 255.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Snapback</strong><span class="tg-pill">Dropdown</span></div>
          <p>When you let go of a stick from a full push, the spring can whip past center and trigger the opposite way for a split second. This mutes that rebound (arms past 70% throw with perpendicular &le;40%, runs inside 24 ms of release, and cancels right away past 65% opposite push).</p>
          <ul class="tg-opts">
            <li><b>Off:</b> No damping. Fastest side-to-side reversals.</li>
            <li><b>Light:</b> ~10 ms hold starting from 50% strength.</li>
            <li><b>Adaptive:</b> ~12 ms hold scaled to how hard the stick snapped back.</li>
            <li><b>Strong:</b> ~20 ms hold starting from 0%. Stops big bounce, can slow quick counter-flicks.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Axis Flip (X / Y)</strong><span class="tg-pill">Legend</span></div>
          <p>Flips left/right or up/down in the controller hardware. Useful for games that don't have an invert option.</p>
        </div>

        <div class="tg-subhead">Expert Mode</div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>ADC Hysteresis Grade (A&ndash;F)</strong><span class="tg-pill">Buttons</span></div>
          <p>How much tiny wobble the raw sensor has to overcome before changing direction. Higher letters resist less. On firmware 0.11+ (including <code>0.29.3</code> and <code>0.29.4</code>): <code>A 4.00</code> &middot; <code>B 3.00</code> &middot; <code>C 2.00</code> &middot; <code>D 0.50</code> &middot; <code>E 0.25</code> &middot; <code>F 0.00 (off)</code>. Older 0.6&ndash;0.10 firmware used <code>D 1.00</code> and <code>E 0.50</code>.</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Smoothing Window</strong><span class="tg-pill">1&ndash;32 scans</span></div>
          <p>Averages this many recent sensor reads to cut noise. How long that takes in milliseconds depends on your Stick Sampling Rate:</p>
          <table class="tg-mini">
            <thead><tr><th>Scans</th><th>8 kHz</th><th>64 kHz</th><th>128 kHz</th></tr></thead>
            <tbody>
              <tr><td>1 (Off)</td><td>no avg</td><td>no avg</td><td>no avg</td></tr>
              <tr><td>2</td><td>0.25 ms</td><td>0.03 ms</td><td>0.016 ms</td></tr>
              <tr><td>4</td><td>0.50 ms</td><td>0.06 ms</td><td>0.031 ms</td></tr>
              <tr><td>8</td><td>1.00 ms</td><td>0.125 ms</td><td>0.063 ms</td></tr>
              <tr><td>16</td><td>2.00 ms</td><td>0.25 ms</td><td>0.125 ms</td></tr>
              <tr><td>32</td><td>4.00 ms</td><td>0.50 ms</td><td>0.25 ms</td></tr>
            </tbody>
          </table>
        </div>

        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Flick Bypass Threshold<span class="tg-new-tag">0.29.4 Slider</span></strong><span class="tg-pill">0 or 4&ndash;1024</span></div>
          <p>Turns smoothing off during fast flicks so quick turns stay snappy. It waits for 2 fast jumps in a row so one random glitch won't trip it. In 0.29.4, the left half of the slider zooms into <code>0&ndash;64</code> for easier fine picking; the right half covers <code>64&ndash;1024</code>. Lower kicks in sooner, and <code>0</code> disables bypass.</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Radial Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Smooths how far out from center the stick is pushed. Good for steady circles along the shell rim. Ignores moves under 2% throw and jumps over 0.59% in a single tick.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> No distance smoothing.</li>
            <li><b>Light:</b> 125 &micro;s time constant.</li>
            <li><b>Medium:</b> 250 &micro;s.</li>
            <li><b>Strong:</b> 500 &micro;s.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Angular Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Smooths tiny side-to-side angle wobble so straight pushes drift less. Ignores moves under 2% throw and jumps over 0.59% in a single tick.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> Angle updates immediately.</li>
            <li><b>Light:</b> 125 &micro;s. Trims small wobble.</li>
            <li><b>Medium:</b> 250 &micro;s. Straighter lines, slightly softer micro-turns.</li>
            <li><b>Strong:</b> 500 &micro;s.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Legacy Presets (Dropdown Removed in 0.29.4)</strong><span class="tg-pill">Reference</span></div>
          <p>If you want one of the old presets from 0.29.3, plug these values into <b>Expert Mode</b> manually:</p>
          <ul class="tg-opts">
            <li><b>Legacy A (Steady):</b> Grade A, Win 32, Bypass 64, R Strong, T Med.</li>
            <li><b>Legacy B (Precision):</b> Grade B, Win 32, Bypass 48, R Med, T Light.</li>
            <li><b>Legacy C (Balanced):</b> Grade C, Win 16, Bypass 32, R Light, T Light.</li>
            <li><b>Legacy E (Agile):</b> Grade E, Win 4, Bypass 16, Polar Off.</li>
            <li><b>Legacy F (True Raw):</b> Grade F, Win 1, Bypass 8, Polar Off.</li>
            <li><b>Old Filter Combos (keep your Grade):</b> Direct 1-Scan (<code>1 / 8 / Off</code>), Responsive (<code>4 / 16 / Off</code>), Balanced (<code>8 / 32 / Off</code>), Snap Stop (<code>4 / 12 / Off</code>), Tracking (<code>16 / 24 / R Light, T Off</code>), Precision (<code>32 / 32 / R Light, T Light</code>).</li>
          </ul>
        </div>

        <div class="tg-subhead">Rates &amp; Profiles</div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Stick Sampling Rate</strong><span class="tg-pill">up to 128 kHz</span></div>
          <p>How fast the controller reads its stick sensors (<code>64 kHz</code> = 13.5 MHz ADC, <code>128 kHz</code> = 27 MHz ADC). Use 64 kHz or higher so smoothing windows stay under half a millisecond.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>USB Polling Rate</strong><span class="tg-pill">250&ndash;8000 Hz</span></div>
          <p>How often the controller sends updates to your PC (<code>1000 Hz</code> = 1 ms, <code>2000 Hz</code> = 0.5 ms, <code>8000 Hz</code> = 0.125 ms). 4000&ndash;8000 Hz needs High-Speed USB and a port that doesn't drop packets.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Dual-Stick Performance Mode</strong><span class="tg-pill">Classic</span></div>
          <p>Sets Window and Flick Bypass on both sticks at once and bumps sampling to at least 64 kHz.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Controller Profiles (Slots 1&ndash;4)</strong><span class="tg-pill">Onboard</span></div>
          <p>Four saved slots on the controller. Switching, saving, renaming, or deleting writes to the device (blocked while locked). In 0.29.4, profile name edits auto-save instead of using a Save Name button.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Undo / Load Connect-Time Feel / Restore Default</strong><span class="tg-pill">Footer</span></div>
          <p><b>Undo Changes</b> reverts unapplied edits. <b>Load Connect-Time Feel</b> (Legend) restores what was on the controller when you plugged it in. <b>Restore Default Feel</b> resets stick feel settings back to defaults (asks to confirm).</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-dz" data-tg-sec="dz">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Deadzone &amp; Curves</h3><span class="tg-tag">Response / Triggers</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Inner Deadzone</strong><span class="tg-pill">0&ndash;99%</span></div>
          <p>Ignores small movement near center to hide drift. Leave at <code>0%</code> if your game has its own deadzone slider, or the two stack.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Outer Deadzone</strong><span class="tg-pill">0&ndash;99%</span></div>
          <p>Hits 100% output before the stick reaches the physical shell edge.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Deadzone</strong><span class="tg-pill">0&ndash;99%</span></div>
          <p>Pushes output outward right away to cancel a built-in game deadzone you can't turn down. Leave at <code>0%</code> otherwise.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>X / Y Sensitivity</strong><span class="tg-pill">0&ndash;200%</span></div>
          <p>Scales horizontal and vertical speed separately. <code>100%</code> leaves it unchanged.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Boundary Shape</strong><span class="tg-pill">Dropdown</span></div>
          <p>Sets how far diagonals reach when you push into a shell corner:</p>
          <ul class="tg-opts">
            <li><b>Raw:</b> Natural sensor shape.</li>
            <li><b>Circle:</b> Round ring (<code>0.7071</code> diagonal). Good for racing and Rocket League at 1.45+ sens.</li>
            <li><b>Circle-to-Square:</b> Blends round edges toward a square using Squareness Blend.</li>
            <li><b>Square:</b> Lets diagonals hit 100% on both X and Y at the same time.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Squareness Blend</strong><span class="tg-pill">0&ndash;100%</span></div>
          <p>Only active when Boundary Shape is set to <b>Circle-to-Square</b>.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Axial Snap</strong><span class="tg-pill">0&ndash;40%</span></div>
          <p>Snaps pushes that are close to flat horizontal or vertical onto exact 0&deg;/90&deg; lines. Keep at <code>0%</code> for FPS, Racing, and Rocket League.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Response Curve (8-Point / Cubic Bezier)</strong><span class="tg-pill">Curve</span></div>
          <p><b>Linear</b> (1:1) is best when the game handles its own curve. Presets: <b>Quick, Precise, Steady, Digital, Dynamic</b>. <b>Cubic Bezier</b> lets you drag Start and End handles. On 0.29.4, curve edits auto-sync without an Apply This Side button.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>CE40U Triggers (Start / End Deadzone)</strong><span class="tg-pill">LT / RT</span></div>
          <p><b>Start DZ</b> ignores light touches up to that travel %. <b>End DZ</b> hits full 100% sooner (60&ndash;80% feels like a hair-trigger).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Trigger Deadzone<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">7% Default</span></div>
          <p>Dedicated LT/RT panel for Ultimate Legend (<code>0&ndash;99%</code>; Start + End must add up below 100%). Applies live when unlocked and saves to the boot profile about <code>0.45 s</code> after you stop moving a slider. Untouched empty profiles default to <strong>7%</strong> because micro-switch triggers can fire by themselves below 7%. Blocked while Read-Only Lock is on.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-cal" data-tg-sec="cal">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Calibration</h3><span class="tg-tag">Lab / Tests</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Calibration Switches</strong><span class="tg-pill">Faceplate On</span></div>
          <ul class="tg-opts">
            <li><b>Center Offset Calibration:</b> Zeroes out resting stick drift.</li>
            <li><b>Center Return Damping:</b> Helps sticks settle cleanly after release.</li>
            <li><b>8-Direction Rim Calibration:</b> Maps full outer travel in 8 directions.</li>
            <li><b>Circular Magnitude Cap:</b> Keeps diagonal travel inside a round circle.</li>
          </ul>
          <p class="tg-note">In 0.29.4, calibration shape switches auto-apply when unlocked (manual Apply Calibration buttons were removed).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Trigger Calibration (3-Press)<span class="tg-new-tag">Legend 0.29.4</span></strong><span class="tg-pill">LT / RT</span></div>
          <p>Reads rest position and 3 full trigger pulls without touching stick calibration. On <b>Ultimate Legend</b>, start deadzone is always kept at <strong>7% minimum</strong> to prevent false clicks (note: upstream's text says end deadzone, while the code clamps start deadzone). On <b>CE40U</b>, requires calibration flag <code>flags &amp; 5</code> and sends F12 op 5.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Resting Noise / Recenter Drift / Endpoint Reach</strong><span class="tg-pill">Checks</span></div>
          <p>Quick checks showing idle wobble, return-to-center error, and full rim reach.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Trigger Mode / Start Mode</strong><span class="tg-pill">Dropdown</span></div>
          <p>When a 512-frame high-speed capture starts: immediately on click, or once any axis passes <code>10%</code>, <code>50%</code> (flicks), or <code>80%</code> (snapback).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Capture Stride / Record Stride</strong><span class="tg-pill">1&ndash;128</span></div>
          <p>Every clip holds 512 points. <code>1</code> saves every batch (most detail, shortest clip); <code>16&ndash;32</code> works well for slow circles; <code>128</code> records the longest span.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Session Recordings History</strong><span class="tg-pill">Dropdown</span></div>
          <p>Switches between 512-frame clips from this browser session for comparison or CSV export. Clears on refresh or disconnect.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Auto Test: Test Item</strong><span class="tg-pill">Dropdown</span></div>
          <ul class="tg-opts">
            <li><code>snap</code>: Compares Anti-Snapback Off / Light / Adaptive / Strong (Step = 1).</li>
            <li><code>reverse</code>: Checks if Anti-Snapback slows opposite-direction flicks.</li>
            <li><code>step</code>: Compares Step 1, 8, 32, and 128 on slow pushes (Snap = Off).</li>
            <li><code>usb</code>: Measures real packet rate across 1000&ndash;8000 Hz.</li>
            <li><code>dual</code>: Sweeps both sticks at 8000 Hz (needs High-Speed USB).</li>
            <li><code>micro</code>: Compares D8, E8, F8, and F32 on slow Y-axis pushes.</li>
            <li><code>still</code>: Records both sticks untouched at F32 (resting noise).</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Auto Test: Stick &amp; Runs per Level</strong><span class="tg-pill">Dropdowns</span></div>
          <p>Pick Left or Right Stick, and either <code>1 run</code> (quick) or <code>3 runs - Median</code> (throws out bad tries).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Latency Test</strong><span class="tg-pill">Read-Only</span></div>
          <p>Measures delay inside the controller from finished ADC scan to USB send (doesn't include PC, game, or monitor lag).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Output Trace (<code>LC7</code> / <code>L94</code>)<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">Legend</span></div>
          <p>On Legend <code>LC7</code> and <code>L94</code> firmware, trigger calibration reads physical sensor travel (F5), while Button Test and the live output bar read the final remapped U1 output (F11).</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-more" data-tg-sec="more">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Buttons, Lighting &amp; More</h3><span class="tg-tag">Extras</span></div>

        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Factory Button Mapping<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">Stock ZDU01</span></div>
          <p>Appears on the Ultimate Legend connect card for stock factory firmware. Lets you edit button remaps, combos, Turbo, and macros without flashing Galaxy firmware.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Native Button Mapping<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">U1 · Profiles 1&ndash;4</span></div>
          <p>Interactive SVG diagram + portable grid for the 16 standard buttons. Supports gamepad remaps, dual-key combos, keyboard keys (incl. Scroll Lock, Num Lock, Menu), and on stock ZDU01 also <b>Toggle Lights</b> / <b>Screenshot</b>. Profile switching from the page needs stock ZDU01, <code>LC6</code>, <code>LC7</code>, or <code>L94</code>. On <code>LC7</code>/<code>L94</code>, LT and RT can be remapped too. If legacy U2 mappings exist, writes pause until you power-cycle and reload.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Extra Buttons &amp; 20-Step Macros<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">M1/M2/LM/RM/LK/RK</span></div>
          <p>Maps rear paddles and extra bumpers (defaults: M1/M2 = LT/RT, LM/RM = LS/RS, LK/RK = LB/RB) to a single key or a macro up to <strong>20 steps</strong>. Hold time is <code>2&ndash;30,000 ms</code> and gap is <code>0&ndash;60,000 ms</code> (multiples of 2 ms), with <b>Hold</b> or <b>Tap / Toggle</b> trigger, optional <b>Loop</b>, and live gamepad + keyboard recording. Older Galaxy bridges without full U1 support allow only 1 gamepad step (20 ms hold / 40 ms gap).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Native Turbo<span class="tg-new-tag">0.29.4</span></strong><span class="tg-pill">1&ndash;30 /sec</span></div>
          <p>Inside the native Button Mapping picker: <b>Off</b>, <b>Semi-Auto</b> (repeats while held), or <b>Full-Auto</b> (keeps repeating), at <code>1&ndash;30</code> presses per second. Legacy U2 Turbo (<b>Turbo (Hold-to-Repeat)</b> tab) still uses fixed <code>5 / 10 / 15 / 20</code> per second speeds.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Primary / Secondary Output</strong><span class="tg-pill">CE40U</span></div>
          <p>CE40U dual-key dialog. <b>Primary</b> is the main button sent to your PC (set both to None to turn a button off). <b>Secondary</b> presses a second button at the same time (like A + RB).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Stick Direction (Bindings Picker)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Turns a button into a full-tilt stick push: <code>1&ndash;4</code> Left Stick (Left / Right / Up / Down), <code>5&ndash;8</code> Right Stick (Left / Right / Up / Down).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Button Output Choice (Legend 0.29.3 / Legacy)</strong><span class="tg-pill">Old U2</span></div>
          <ul class="tg-opts">
            <li><b>Raw Output:</b> Keeps the factory button.</li>
            <li><b>Controller buttons:</b> D-Pad, Start/Back, L3/R3, LB/RB, Xbox Home, A/B/X/Y, LT/RT (M3 can toggle lights).</li>
            <li><b>Keyboard key:</b> Sends that key while held (multi-key OK).</li>
            <li><b>Disabled:</b> Sends nothing.</li>
            <li><b>Unread (-1) / Legacy keyboard map (-2):</b> Special states left untouched.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Select Controller (Button Test)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Picks which connected browser gamepad to show live inputs for.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Game Category &amp; Themes (My Presets)</strong><span class="tg-pill">Local Only</span></div>
          <p>Saved in your browser only. Categories: <b>FPS, Racing, Action, Custom</b>. Themes: Sage, Night, Warm Orange.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Rumble / Vibration</strong><span class="tg-pill">0&ndash;100%</span></div>
          <p>Max rumble strength for the Left and Right motors.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Home LED / Lighting</strong><span class="tg-pill">LED</span></div>
          <p>Power switch, effect (Solid / Breathing / Rainbow / Flow), brightness, and RGB color. Live-updates as you drag when unlocked.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Oversampling &amp; Anti-Jitter</strong><span class="tg-pill">Classic Non-U2</span></div>
          <p>Oversampling averages multiple sensor reads (steadier, slightly slower on rapid flips). Anti-Jitter reduces tiny flicker at rest or slow speeds.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Webpage Shortcut</strong><span class="tg-pill">0.26+ FW</span></div>
          <p>Stores an HTTPS URL on the controller for the Windows launcher app (API is disabled on this static mirror). Shortcut options: Off, Back+Start, Back, Start, LS+RS (hold 0.8 s), XInput Slot 1&ndash;4.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Share Codes<span class="tg-new-tag">New</span></strong><span class="tg-pill">GS1- Compact</span></div>
          <p>Exports and imports profiles as a short checksummed <code>GS1-…</code> code (or <code>.txt</code>) with zero calibration data. Pick which tabs to include: Left and Right Stick are separate and checked by default; <b>Response Curves</b>, <b>Triggers</b>, <b>Turbo (U2)</b>, and <b>Button Mapping &amp; Macros</b> (custom remaps/macros only) are separate boxes and unchecked by default. Codes from newer schemas, newer firmware, or unknown tags are blocked. CE40U and Ultimate Legend can cross-import shared tabs with warnings (Legend triggers can clamp Start DZ to &ge;7%). Pick live-only or replace Profile 1&ndash;4.</p>
        </div>
      </section>
    </section>

    <section id="tgViewGuide" class="tg-panel" aria-labelledby="tgDrawerTitle">
      <details class="tg-universal" id="tgUniversal">
        <summary>Universal Setup &amp; Real Firmware Math</summary>
        <div class="tg-universal-body">
          <ul>
            <li><strong>Calibrate assembled:</strong> Calibrate with the faceplate snapped on. Check that <em>Resting Noise</em> and <em>Recenter Drift</em> sit well inside your in-game deadzone.</li>
            <li><strong>Don't double up deadzones:</strong> Keep controller <em>Inner Deadzone</em> at <code>0%</code> if the game already has a deadzone slider. Leave <em>Anti-Deadzone</em> at <code>0%</code> unless a game forces a big deadzone you can't lower.</li>
            <li><strong>Sampling &amp; Polling:</strong> Use at least <code>64 kHz</code> sampling (<code>13.5 MHz</code> ADC) and <code>2000 Hz</code> USB polling. At <code>8 kHz</code>, a 16&ndash;32 scan window takes <code>2&ndash;4 ms</code>. At <code>64&ndash;128 kHz</code> it's only <code>0.125&ndash;0.50 ms</code>. Only bump to <code>128 kHz</code> / <code>4000&ndash;8000 Hz</code> if resting noise stays low and your PC doesn't drop USB packets.</li>
          </ul>
          <div class="tg-callout">
            <strong>Quick Preset Heads-Up:</strong> Main <code>A&ndash;F</code> buttons overwrite Grade, Smoothing Window, Flick Bypass, Radial, and Angular together. <strong>F: Rapid Snap</strong> still sets Medium (<code>250 &micro;s</code>) Radial &amp; Angular; <strong>D: Tracking</strong> is the only A&ndash;F button with both polar filters off. For raw unfiltered output, set Expert Mode to <code>Grade F</code>, <code>Window 1</code>, <code>Radial Off</code>, <code>Angular Off</code>.
          </div>
          <div class="tg-mech">
            <h3>Filter Mechanics Reference</h3>
            <dl>
              <dt>Step (Output Hysteresis)</dt>
              <dd><code>&le; 1</code> is off (raw counts out of <code>32,767</code>; skips center crossings and full rim).</dd>
              <dt>Radial &amp; Angular Stability</dt>
              <dd>Time constants <code>125 / 250 / 500 &micro;s</code> (Light / Medium / Strong). Skips below <code>2%</code> throw and past a <code>0.59%</code> single-tick jump.</dd>
              <dt>Anti-Snapback</dt>
              <dd>Arms past <code>70%</code> deflection (perpendicular <code>&le; 40%</code>), triggers within <code>24 ms</code> of release (<strong>Light:</strong> <code>10 ms</code> from <code>50%</code> gain; <strong>Adaptive:</strong> <code>12 ms</code> dynamic; <strong>Strong:</strong> <code>20 ms</code> from <code>0%</code> gain), and cancels past <code>65%</code> opposite push.</dd>
              <dt>Window Duration Math</dt>
              <dd>16-scan window = <code>2.0 ms</code> @ 8 kHz &middot; <code>0.25 ms</code> @ 64 kHz &middot; <code>0.125 ms</code> @ 128 kHz.</dd>
            </dl>
          </div>
        </div>
      </details>

      <div class="tg-tabs" role="tablist" aria-label="Game tuning guides">
        <button type="button" role="tab" id="tgTabFps" data-tg-tab="fps" aria-selected="true" aria-controls="tgPanelFps">FPS</button>
        <button type="button" role="tab" id="tgTabRacing" data-tg-tab="racing" aria-selected="false" aria-controls="tgPanelRacing">Racing</button>
        <button type="button" role="tab" id="tgTabRl" data-tg-tab="rl" aria-selected="false" aria-controls="tgPanelRl">Rocket League</button>
      </div>

      <section id="tgPanelFps" class="tg-panel" role="tabpanel" aria-labelledby="tgTabFps">
        <p class="tg-games">CS2 &middot; Apex Legends &middot; Warzone &middot; Halo &middot; Deadlock</p>
        <div class="tg-card">
          <h3>Left Stick (Movement)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Curve</th><td>Linear</td></tr>
              <tr><th>Inner / Outer DZ</th><td>0% / 0%</td></tr>
              <tr><th>Boundary Shape</th><td>Raw or Circle</td></tr>
              <tr><th>Step</th><td>4&ndash;8</td></tr>
              <tr><th>Anti-Snapback</th><td>Off or Light (stops release bounce without delaying counter-strafes)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="tg-card">
          <h3>Right Stick (Aim)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Curve</th><td>Linear (use the game's own curve unless it lacks one)</td></tr>
              <tr><th>Axial Snap</th><td>0% (keeps diagonals from sticking)</td></tr>
              <tr><th>Grade (Expert)</th><td>Grade E (0.25) or F (0.00)</td></tr>
              <tr><th>Smoothing Window</th><td>4&ndash;16 (at 64&ndash;128 kHz)</td></tr>
              <tr><th>Flick Bypass</th><td>24&ndash;48</td></tr>
              <tr><th>Radial / Angular</th><td>Off or Light (or start from <strong>D: Tracking</strong> / <strong>C: Balanced</strong>)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="tg-card">
          <h3>Triggers</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Start DZ</th><td>2&ndash;5% (7%+ on Legend micro-switch triggers)</td></tr>
              <tr><th>End DZ</th><td>60&ndash;80% for hair-trigger pulls if you don't have physical stops</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="tgPanelRacing" class="tg-panel" role="tabpanel" aria-labelledby="tgTabRacing" hidden>
        <p class="tg-games">Forza &middot; F1 &middot; Assetto Corsa &middot; Dirt Rally</p>
        <div class="tg-card">
          <h3>Left Stick (Steering)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Boundary Shape</th><td>Circle (even arcs around the rim)</td></tr>
              <tr><th>Axial Snap</th><td>0%</td></tr>
              <tr><th>Radial Stability</th><td>Light&ndash;Medium (steadies arc depth)</td></tr>
              <tr><th>Angular Stability</th><td>Off (keeps small steering nudges sharp)</td></tr>
              <tr><th>Step</th><td>1&ndash;4</td></tr>
              <tr><th>Grade (Expert)</th><td>Grade E (0.25) or F (0.00)</td></tr>
              <tr><th>Smoothing Window</th><td>8&ndash;16 (at 64&ndash;128 kHz)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="tg-card">
          <h3>Steering Curve</h3>
          <p class="tg-copy">Use <strong>Linear</strong> for direct feel, or a mild <strong>Precise / Cubic Bezier</strong> curve with a flatter <code>0&ndash;35%</code> slope to calm straight-line twitching.</p>
        </div>
        <div class="tg-card">
          <h3>Triggers (Throttle / Brake)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Start DZ</th><td>0&ndash;2% (7%+ on Legend micro-switch triggers)</td></tr>
              <tr><th>End DZ</th><td>0&ndash;5% (keeps full range for trail-braking)</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="tgPanelRl" class="tg-panel" role="tabpanel" aria-labelledby="tgTabRl" hidden>
        <p class="tg-games">Rocket League</p>
        <div class="tg-card">
          <h3>Left Stick (Car / Aerial Control)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Curve</th><td>Linear</td></tr>
              <tr><th>Inner / Outer DZ</th><td>0% / 0%</td></tr>
              <tr><th>Axial Snap</th><td>0%</td></tr>
              <tr><th>In-Game X/Y Sens</th><td>100%</td></tr>
            </tbody>
          </table>
        </div>
        <div class="tg-card">
          <h3>Boundary Shape Math</h3>
          <p class="tg-copy">At <code>0.05</code> in-game deadzone and <code>1.45+</code> aerial/steering sensitivity, strict <strong>Circle</strong> (<code>0.7071</code> diagonal) already reaches full <code>1.00</code> diagonal pitch and yaw. Use <strong>Raw</strong> or slight <strong>Squareness Blend</strong> only below <code>1.35</code> sens.</p>
        </div>
        <div class="tg-card">
          <h3>Stick Feel &amp; Snapback</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Sampling Rate</th><td><code>64 kHz</code> or <code>128 kHz</code> (avoid 8 kHz)</td></tr>
              <tr><th>Grade (Expert)</th><td>Grade F (0.00), Window 1, Bypass 8, Polar Off</td></tr>
              <tr><th>Smoothing Window</th><td>1&ndash;4</td></tr>
              <tr><th>Radial / Angular</th><td>Off / Off</td></tr>
              <tr><th>Step</th><td>1&ndash;4</td></tr>
              <tr><th>Anti-Snapback</th><td>Start <strong>Off</strong>; only use <strong>Light</strong> if a capture shows release bounce crossing your in-game deadzone (stronger settings can delay fast half-flips and speedflips)</td></tr>
            </tbody>
          </table>
        </div>
        <div class="tg-card">
          <h3>Triggers (Drive / Reverse)</h3>
          <table class="tg-table">
            <tbody>
              <tr><th>Start DZ</th><td>2&ndash;5% (7%+ on Legend micro-switch triggers)</td></tr>
              <tr><th>End DZ</th><td>5&ndash;10% (hits full throttle cleanly while keeping feathered dribble control)</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </section>

    <p class="tg-foot">Read-only reference. Nothing here writes to your controller. Unlock Read-Only Lock in the top bar before changing settings.</p>
  </div>
`;

export function mountTuningGuide() {
  if (document.getElementById('tuningGuideDrawer')) return;

  const toggles = {
    'whats-new': document.getElementById('whatsNewToggle'),
    'all-settings': document.getElementById('allSettingsToggle'),
    guide: document.getElementById('tuningGuideToggle')
  };

  const backdrop = document.createElement('div');
  backdrop.id = 'tuningGuideBackdrop';
  backdrop.className = 'tg-backdrop';
  backdrop.hidden = true;

  const drawer = document.createElement('aside');
  drawer.id = 'tuningGuideDrawer';
  drawer.className = 'tg-drawer';
  drawer.setAttribute('aria-label', 'Reference Drawer');
  drawer.hidden = true;
  drawer.innerHTML = DRAWER_HTML;

  document.body.append(backdrop, drawer);

  const titleEl = drawer.querySelector('#tgDrawerTitle');
  const badgeEl = drawer.querySelector('#tgDrawerBadge');
  const closeBtn = drawer.querySelector('#tuningGuideClose');
  const scroller = drawer.querySelector('#tgScroll');
  const views = {
    'whats-new': drawer.querySelector('#tgViewWhatsNew'),
    'all-settings': drawer.querySelector('#tgViewAllSettings'),
    guide: drawer.querySelector('#tgViewGuide')
  };
  const guideTabs = Array.from(drawer.querySelectorAll('[data-tg-tab]'));
  const guidePanels = {
    fps: drawer.querySelector('#tgPanelFps'),
    racing: drawer.querySelector('#tgPanelRacing'),
    rl: drawer.querySelector('#tgPanelRl')
  };
  const filterBtns = Array.from(drawer.querySelectorAll('[data-tg-filter]'));
  const refSections = Array.from(drawer.querySelectorAll('[data-tg-sec]'));

  let activeView = null;

  function syncButtons() {
    for (const [key, btn] of Object.entries(toggles)) {
      if (btn) btn.setAttribute('aria-expanded', String(activeView === key && !drawer.hidden));
    }
  }

  function close() {
    drawer.hidden = true;
    backdrop.hidden = true;
    activeView = null;
    document.body.classList.remove('guide-open', 'guide-wide');
    drawer.classList.remove('tg-wide');
    syncButtons();
  }

  function openView(id) {
    if (!views[id]) return;
    if (!drawer.hidden && activeView === id) {
      close();
      return;
    }
    activeView = id;
    const meta = VIEW_META[id];
    titleEl.textContent = meta.title;
    badgeEl.textContent = meta.badge;
    badgeEl.className = meta.badgeClass;
    drawer.setAttribute('aria-label', meta.title);

    for (const [key, panel] of Object.entries(views)) {
      panel.hidden = key !== id;
    }

    drawer.hidden = false;
    backdrop.hidden = false;
    document.body.classList.add('guide-open');
    document.body.classList.toggle('guide-wide', meta.wide);
    drawer.classList.toggle('tg-wide', meta.wide);
    if (scroller) scroller.scrollTop = 0;
    syncButtons();
  }

  function selectGuideTab(id) {
    for (const tab of guideTabs) {
      const active = tab.dataset.tgTab === id;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const [key, panel] of Object.entries(guidePanels)) {
      panel.hidden = key !== id;
    }
    if (scroller) scroller.scrollTop = 0;
  }

  function applyFilter(cat) {
    for (const btn of filterBtns) {
      const active = btn.dataset.tgFilter === cat;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const sec of refSections) {
      sec.hidden = cat !== 'all' && sec.dataset.tgSec !== cat;
    }
  }

  for (const [key, btn] of Object.entries(toggles)) {
    btn?.addEventListener('click', () => openView(key));
  }
  closeBtn?.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !drawer.hidden) close();
  });
  for (const tab of guideTabs) {
    tab.addEventListener('click', () => selectGuideTab(tab.dataset.tgTab));
  }
  for (const btn of filterBtns) {
    btn.addEventListener('click', () => applyFilter(btn.dataset.tgFilter));
  }

  applyFilter('all');
  selectGuideTab('fps');
  close();
}
