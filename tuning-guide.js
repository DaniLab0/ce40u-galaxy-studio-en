// Side drawer hosting three standalone read-only views:
// What's New (0.42 vs 0.41), All Settings (reference wall), and Tuning Guide.

const VIEW_META = {
  'whats-new': {
    title: "What's New",
    badge: '0.42 vs 0.41',
    badgeClass: 'tg-badge tg-badge-new',
    wide: false,
    toggleId: 'whatsNewToggle'
  },
  'all-settings': {
    title: 'All Settings',
    badge: 'Reference · 0.42',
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
        Compares this English mirror (synced with <strong>0.42</strong>) against <strong>0.41</strong>, <strong>0.4</strong>, and <strong>0.3</strong>.
        <strong>0.42</strong> adds a third controller card for <strong>ZDDS4</strong> (stock reader/editor, live input tester, and Galaxy <code>0.42 D4</code> support), while <strong>Classic CE40U</strong> and <strong>Ultimate Legend (ZDU01)</strong> stay on firmware <code>0.41</code>.
      </p>

      <div class="tg-card">
        <h3>What Changed in 0.42 (ZDDS4)</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>New ZDDS4 Home Card &amp; 3-Controller Layout:</b> Adds <strong>ZDDS4</strong> alongside Classic CE40U and Ultimate Legend with a teal accent card (Dark &amp; Light themes) and a 3-device picker in the <strong>Connection Guide</strong>.</li>
          <li><b>Stock ZDDS4 Viewer &amp; Editor:</b> Reads profiles <code>1&ndash;4</code>, button mappings, turbo, up to 20-step extra-button macros, stick deadzones, LT/RT Long/Short trigger travel, 3-zone lighting, and wired USB polling rate (<code>250&ndash;8000 Hz</code>). Writes are blocked by <strong>Read-Only Lock</strong> and limited to verified stock <code>v1.1.0</code> firmware on the active slot. Includes live Gamepad API input monitoring plus JSON &amp; CSV export.</li>
          <li><b>Galaxy 0.41 D2&ndash;D4 &amp; 0.42 D4 Recognition:</b> Recognizes <code>D42&ndash;D45</code> firmware tags (<code>0.41 D2&ndash;D4</code> and <code>0.42 D4</code>) through the existing Legend/Galaxy tuning workspace, including Custom Center, triggers, lighting, and slot linking.</li>
          <li><b>CE40U &amp; Ultimate Legend Unchanged:</b> No new CE40U or ZDU01 firmware releases were published with <code>0.42</code>; both remain at <code>0.41</code>.</li>
          <li><b>Firmware Flashing Stays Disabled:</b> Use <strong>Official Updater &nearr;</strong> in the sidebar to install or recover ZDDS4 <code>0.42 D4</code>, CE40U, or Ultimate Legend firmware on the official CN site.</li>
        </ul>
      </div>

      <div class="tg-card">
        <h3>Quick Diff: 0.4 to 0.41</h3>
        <div class="tg-diff-list">
          <div class="tg-diff-card">
            <div class="tg-diff-title">Advanced Calibration</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Single shared center layer</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span>Supports up to <strong>&plusmn;15% per-axis</strong> range with independent axis sampling</span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Custom Center Priority</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Single saved offset layer</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span><strong>Two layers</strong> per profile: Custom Center takes priority when set; clearing it restores the saved Advanced Calibration center</span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Factory Calibration Reset</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Resets current calibration</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span>Resets Custom Center, Advanced Center, and measured outer rim across <strong>all 4 profiles</strong></span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Onboard Profile Slots</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Basic slot save/switch</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span><strong>Legend:</strong> linked onboard slots (on supported 0.41 builds) + rename/delete saved profiles<br><strong>0.41 Linked Edition:</strong> switching onboard profiles (1 to 4) or power-cycling keeps button &amp; back-paddle slots synced to the same slot number</span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Back Paddles &amp; Macros</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Standard Legend macros</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span><strong>Classic 0.41:</strong> up to 20-step macros on supported back &amp; extra buttons (even press <code>2&ndash;30,000 ms</code>, delay <code>0&ndash;60,000 ms</code>; requires a compatible button-module version)</span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Stick Feel Filtering</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>G/H Precision, Anti-Snapback &amp; Low-Latency Mode 2.0</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span><strong>Classic CE40U 0.41:</strong> behaves the same as <code>0.4</code> &mdash; existing 0.4 presets carry over without retuning</span>
            </div>
          </div>
          <div class="tg-diff-card">
            <div class="tg-diff-title">Save Diagnostics &amp; Lighting</div>
            <div class="tg-diff-row tg-diff-old">
              <span class="tg-ver-tag">0.4</span>
              <span>Generic save errors</span>
            </div>
            <div class="tg-diff-row tg-diff-new">
              <span class="tg-ver-tag tg-ver-tag-new">0.41</span>
              <span>Detailed save error codes with <strong>Copy Error Details</strong> + smarter lighting power/brightness handling</span>
            </div>
          </div>
        </div>
      </div>

      <div class="tg-card">
        <h3>What Changed in 0.41</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>Expanded Advanced Calibration (&plusmn;15% per Axis):</b> Both Classic CE40U and Ultimate Legend <code>0.41</code> support up to <strong>&plusmn;15% per-axis range</strong> with independent axis sampling.</li>
          <li><b>Two-Layer Center Calibration (Custom + Advanced):</b> Custom Center takes priority when set. Clearing Custom Center restores the saved Advanced Calibration center instead of dropping straight to zero. Both layers persist across power cycles with each onboard profile, while staying compatible with older <code>0.4</code> saved configs.</li>
          <li><b>Factory Calibration Reset Note:</b> Running a full <strong>Factory Calibration</strong> resets Custom Center, Advanced Center, and measured outer rim values across all four onboard profiles once it succeeds.</li>
          <li><b>Legend Onboard Slot Linking &amp; Save Diagnostics:</b> Supported Ultimate Legend <code>0.41</code> builds keep Galaxy profiles aligned with matching onboard slots (lighting, mappings, macros, and turbo), and all <code>0.27+</code> profiles support renaming or deleting the selected saved slot. When unlocked, edits apply live and auto-save with a status banner (<code>pending</code> / <code>saved</code> at bottom-right; warnings/errors inline below the top bar) plus <strong>Copy Error Details</strong> on diagnostic failures. Note: while <strong>Read-Only Lock</strong> is ON, all writes and auto-saves stay blocked.</li>
          <li><b>Legend Lighting Polish:</b> Setting brightness to <code>0%</code> turns the zone off and stays at <code>0%</code> until a later edit (power, effect, or color) restores <code>85%</code> brightness. Pure black emits no light on Solid/Breathing (re-enabling without picking a color resets black to white). Sliders apply live after a short <code>~130 ms</code> pause instead of waiting for release.</li>
          <li><b>Classic 0.41 Macros &amp; Linked Profiles:</b> Classic <code>0.41</code> supports up to 20 steps per macro on supported back and extra buttons. Press duration accepts even values from <code>2 ms</code> to <code>30,000 ms</code>; delay accepts even values from <code>0 ms</code> to <code>60,000 ms</code>. Availability also requires a compatible button-module version alongside <code>0.41</code> firmware. On <code>0.41 Linked Edition</code>, switching onboard profiles (<code>1</code> to <code>4</code>) or power-cycling automatically keeps button and back-paddle slots synced to the same slot number.</li>
          <li><b>Stick Feel Filtering Unchanged (Classic CE40U 0.41):</b> On Classic CE40U <code>0.41</code>, Stick Feel filtering (including <strong>G/H Precision</strong>, <strong>Anti-Snapback</strong>, and <strong>Low-Latency Mode 2.0</strong>) behaves the same as <code>0.4</code>, so existing <code>0.4</code> presets carry over without retuning.</li>
          <li><b>0.41 / 0.41 Revision / 0.41 Linked Edition &amp; Share Codes:</b> Classic CE40U <code>0.41</code>, <code>0.41 Revision</code>, and <code>0.41 Linked Edition</code> (plus Legend linked and non-linked <code>0.41</code> variants) are all released, non-beta builds. Share Codes treat all of them as <code>0.41</code>, and existing <code>GS1-</code> codes stay compatible.</li>
          <li><b>Redesigned Workbench Shell &amp; Light / Dark Mode:</b> Synced with the new Galaxy Studio layout — collapsible left sidebar, sticky header with model &amp; profile slot controls, Sun/Moon Light &amp; Dark theme toggle, orbital CE40U/ZDU01 cards, and Quick-Tune shortcuts — while keeping Read-Only Lock, What&apos;s New / All Settings / Tuning Guide drawers, Official Updater, and offline ZIP download.</li>
          <li><b>Share Codes + JSON Config Backup:</b> Added the full <code>.json</code> config backup/import card directly beneath <code>GS1-</code> Share Codes (plus a shortcut to <strong>My Presets</strong>), and fixed both Ultimate Legend <code>0.41</code> onboard slot-linking detection and Classic CE40U <code>0.41 Linked Edition</code> calibration recognition on connect.</li>
        </ul>
      </div>

      <div class="tg-card">
        <h3>Earlier Highlights Kept from 0.4</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>Classic CE40U Independent X / Y Axis Flip (<code>0.4</code> Rebuild):</b> Adds independent Left/Right Stick X and Y inversion on supported Classic <code>0.4</code> rebuilds, saved with the current profile. Earlier Classic <code>0.4</code> builds without axis flip display as <strong><code>0.4 (Original)</code></strong>. Share Codes now allow Axis Flip on supported Classic <code>0.4</code> controllers too.</li>
          <li><b>Custom Center (<code>Calibration &rarr; Custom Center</code>):</b> Interactive drag/stepper center adjustment without modifying factory calibration (<code>&plusmn;5%</code> Classic / <code>&plusmn;10%</code> Legend, up to <strong><code>&plusmn;50%</code> on Center T2</strong>). Includes 512-frame Auto-Zero, live zoomed plot, integrated 32-direction Outer-Ring Test, AC04 file loader, and Undo / Restore Previous. Guarded by Read-Only Lock.</li>
          <li><b>Onboard 10-Point Response Curves:</b> Adds compact 10-point curve storage on <code>0.4</code> controllers, with one-click switching between 8 and 10 points (live resampling) and <strong>Reset Even Inputs</strong>.</li>
          <li><b>Shift Layer (<code>Stick Feel &rarr; Shift Layer</code>):</b> Second Right Stick feel preset while holding <code>LB</code>, <code>LT</code>, <code>RB</code>, or <code>RT</code> (newer Shift firmware unlocks <code>NONE / RB / RT</code>), including its own Sampling Algorithm toggle (4-slot persistent save is Ultimate Legend <code>0.4+</code> only).</li>
          <li><b>Rumble <code>R2</code> &amp; Trigger <code>T1</code> (Ultimate Legend):</b> Independent Left/Right motor intensity with self-test pulse (guarded by Read-Only Lock), plus Trigger <code>T1</code> Long/Short travel toggle, 0&ndash;100% start/full-output endpoints (auto-saved on release when unlocked), and Restore Auto-Detect.</li>
          <li><b>Experimental Grades, Sampling &amp; Low-Latency Mode 2.0:</b> Exposes <strong>G / H</strong> feel presets (<strong>G</strong> feels slightly lighter and faster than <strong>H</strong> with Precision sampling ON; older <code>0.3</code> builds load saved G/H profiles as <code>F</code>), <strong>Standard / Precision</strong> Right Stick Sampling Algorithm, and <strong>Low-Latency Mode 2.0</strong> (an efficiency optimization introduced in <code>0.4</code> that trims internal stick-processing overhead at high sampling rates while keeping the same response feel).</li>
          <li><b>Connection Repair &amp; Read Factory Center:</b> Adds a WebHID reconnect helper button (tool downloads remain disabled on this static mirror) and a read-only Classic 4-axis factory calibration viewer.</li>
          <li><b>Interrupted Profile Switch Guard:</b> Tracks the affected profile slot after incomplete or interrupted profile switches so original slots are not silently overwritten.</li>
          <li><b>Legacy Return Damping Removed:</b> Drops the old return damping switch from Advanced Calibration and clears legacy saved damping values cleanly on save (warns if an old profile still has it set).</li>
          <li><b>Share Codes Compatibility:</b> Supports <code>0.4</code> and <code>0.41</code>, <strong>G / H</strong> grades, and Classic <code>0.4</code> <strong>Axis Flip</strong>. Onboard 10-point curves automatically resample to 8 points on export (so older <code>0.3</code> controllers can still import them), and legacy Trigger import/export skips <code>Trigger T1</code> safely with a notice.</li>
          <li><b>Legend Native Mapping Note:</b> Upstream CN updated its older extension-button mapper to a newer migration flow; this mirror keeps its unified native button-mapping UI (stock &amp; Galaxy) intact.</li>
        </ul>
      </div>

      <div class="tg-card">
        <h3>Earlier Highlights Kept from 0.3</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>Firmware 0.3 &amp; Legend Tags:</b> Classic <code>0.3</code> detection plus Legend <code>L9M</code> (M4 restore), <code>L9R</code> (reset), <code>L95</code> (<code>0.29.5</code>), and <code>L30</code> (<code>0.3</code>).</li>
          <li><b>Outer Rim Test:</b> Live circularity sweep under <strong>Calibration &rarr; Outer Rim Test</strong>. Spin both sticks along the shell rim to plot the 32 directional peaks used for scoring, showing average error and <strong>Min reach %</strong> once all 32 directions fill in (<code>0%</code> blue to <code>15%+</code> red), with cached-frame and disconnect guards. Works via USB trace or standard Gamepad API.</li>
          <li><b>Restore Defaults:</b> New highlighted top-bar button resets the active factory profile slot (requires Classic <code>RS1</code> firmware or Legend <code>L9R</code> / <code>L95</code> / <code>L30</code>) and verifies all 16 standard buttons after rebooting state. Blocked while Read-Only Lock is ON.</li>
          <li><b>M3 &amp; M4 Triangle Keys:</b> Legend Mapping now includes <strong>M3 (Left Triangle, default Toggle Lights)</strong> and <strong>M4 (Right Triangle, default NS Screenshot)</strong>, with safety prompts before overwriting M4 on firmware that cannot restore NS Screenshot alone.</li>
          <li><b>Updated Mapping UI:</b> Adds a Diagram / List toggle, inline SVG icons, live readout showing Controller Output + browser-detected keyboard keys, connector lines on all extra buttons, and grouped QWERTY rows for phones.</li>
          <li><b>Save Behavior (0.3 vs 0.41):</b> Earlier <code>0.3</code> builds used explicit <strong>Apply</strong> buttons for Legend Stick Feel, Deadzones/Curves, legacy Triggers, Turbo, Profile Names, and Home LED. On <code>0.41</code> with Read-Only Lock OFF, Stick Feel, curves, Axis Flip, Shift Layer, Trigger T1, and Lighting apply live and auto-save; Read-Only Lock blocks every write when ON.</li>
          <li><b>One-Sided Calibration Protection:</b> Editing curves or boundaries on <code>L95</code> / <code>L30</code> no longer disables measured rim correction on the other stick, and profile calibration mismatches now show a <strong>Go to Factory Calibration</strong> button.</li>
          <li><b>Legend Trigger Default Note:</b> Resetting a legacy trigger side now sets <code>4% / 0%</code> (down from <code>7%</code>). If your micro-switch triggers still self-fire below 7%, bump Start Deadzone to <code>7%+</code> manually.</li>
          <li><b>Dual-Mode Advanced Calibration (UL <code>0.3</code> Rebuild):</b> Rebuilt Ultimate Legend <code>0.3</code> firmware adds the 4-step <strong>Calibration &rarr; Advanced Calibration</strong> tab (Resting Center, 4-Way Recenter, 4-Way Endpoint, 8-Way Rim) alongside <strong>Factory Calibration</strong>, with post-save verification. Also adds numbered steps, animated stick-direction guides, live per-axis cues (with fallback for earlier <code>0.3</code> builds), a notice explaining that passing the first two steps (<strong>Resting Center</strong> + <strong>4-Way Recenter</strong>) is enough to apply, clearer error/saved states, stick-feel save verification, one-time retry on interrupted profile-load requests, profile-switch safety guards, and blank-board slot-1 default setup before copying to a new slot. Also fixed connecting an Ultimate Legend from the top bar after opening <strong>Preview Share Code</strong>.</li>
          <li><b>Stability &amp; Save-Protection Improvements:</b>
            On startup, mismatched older stick calibration is skipped while feel and curve settings still load, free profile slots are called out, and mismatched slot switches are canceled instead of overwriting data. Restore Defaults verifies firmware support before resetting; Trigger Calibration adds a 3-second busy timeout and no longer requires stick calibration first; Legend calibration saves perform double-readback verification across factory and module calibration modes; and Classic controller status reporting handles calibration flags more reliably.
          </li>
          <li><b>Share Codes Compatibility:</b> Stick Feel, Deadzones, Curves, Profile Names, U2 Turbo, and Triggers keep the same wire format between <code>0.29.4</code> and <code>0.3</code> (so existing <code>GS1-</code> codes stay compatible). Export automatically skips default M3/M4 slots, and older bridges without triangle support skip M3/M4 on import with a note.</li>
        </ul>
      </div>

      <div class="tg-card">
        <h3>Official Firmware Release Notes</h3>
        <ul class="tg-opts" style="border-top:0;padding-top:0;margin-top:0;gap:7px">
          <li><b>CE40U <code>0.41</code>:</b> Supports up to <strong>&plusmn;15% per-axis</strong> Advanced Calibration with independent axis sampling; Custom Center takes priority when set, clearing Custom Center restores the saved Advanced Calibration center, and both layers persist across power cycles with each onboard profile while staying compatible with older <code>0.4</code> saved configs. Adds up to 20-step macros on supported back and extra buttons (even press duration <code>2&ndash;30,000 ms</code>, even delay <code>0&ndash;60,000 ms</code>; requires a compatible button-module version alongside <code>0.41</code> firmware). On <code>0.41 Linked Edition</code>, switching onboard profiles (<code>1</code> to <code>4</code>) or power-cycling automatically keeps button and back-paddle slots synced to the same slot number.</li>
          <li><b>Ultimate Legend <code>0.41</code>:</b> Same <strong>&plusmn;15% per-axis Advanced Calibration</strong> and two-layer Custom Center / Advanced Calibration center behavior persisting across power cycles with each onboard profile (compatible with older <code>0.4</code> saved configs), plus onboard profile rename/delete support.</li>
          <li><b>CE40U <code>0.4</code>:</b> Adds independent Left/Right Stick X and Y axis flip (saved with the active profile), updates Classic USB device name to <code>经典方程 Galaxy</code>, and includes Custom Center and onboard 10-point response curves.</li>
          <li><b>Ultimate Legend <code>0.4</code>:</b> Adds Custom Center, onboard 10-point response curves, Rumble <code>R2</code>, Trigger <code>T1</code>, and interrupted profile-switch overwrite protection.</li>
          <li><b>CE40U <code>0.3</code>:</b> Fixes an issue where some sticks could not reach the full outer rim after calibration. After updating, open <strong>Factory Calibration</strong>, release both sticks, start, spin 3 full circles along the rim, release, and finish.</li>
          <li><b>Ultimate Legend <code>0.3</code>:</b> Fixes an issue where older saved profiles failed to load when switching slots. Old profiles using <strong>G</strong> or <strong>H</strong> base grades now load as <strong>base F</strong> while keeping curves and axis flips. Users already on <code>0.3</code> can click <strong>Reinstall</strong>. Supports both <strong>Factory Calibration</strong> and <strong>Advanced Calibration</strong>.</li>
          <li><b>Ultimate Legend <code>0.29.5</code> (<code>L95</code>):</b> Restores current profile defaults, refines M3/M4 mapping and key readout, and adds Outer Rim Test.</li>
          <li><b>CE40U <code>0.29.4</code>:</b> Updated upstream notes add restoring current profile defaults, better post-calibration profile switching, Outer Rim Test, and one-click Turn Off All Turbo.</li>
          <li><b>Legend Factory <code>1.24</code>:</b> Restores stock U2 from the June 9, 2026 kit (recalibrate afterward).</li>
        </ul>
        <p class="tg-note" style="margin-top:8px"><em>Note:</em> This mirror does not download, bundle, or host firmware files. The notes above summarize official firmware releases.</p>
      </div>

      <div class="tg-callout">
        <strong>Still disabled on this mirror:</strong> This site stays a translated web tool, not a firmware installer. Firmware flashing, tool downloads, and online server features remain disabled on this static mirror; use <strong>Official Updater ↗</strong> in the top bar for official updates or Factory 1.09 / 1.24 recovery.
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
          <div class="tg-item-top"><strong>Save Behavior &amp; Apply Buttons<span class="tg-new-tag">0.41</span></strong><span class="tg-pill">Behavior</span></div>
          <p>When Read-Only Lock is OFF, Ultimate Legend <code>0.41</code> applies edits live and auto-saves them to the active profile slot with a status banner (<code>pending</code> / <code>saved</code> at bottom-right; warnings/errors inline below the top bar) and protects unconfirmed slots after interrupted switches. Classic CE40U auto-saves after <code>900 ms</code> when profiles exist, and Legend <strong>Trigger T1</strong> auto-saves on release. When Read-Only Lock is ON, every write and auto-save stays blocked.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Restore Defaults<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">Top Bar</span></div>
          <p>Resets the active factory profile slot after confirmation and reads back all 16 standard buttons to verify. Requires Classic <code>RS1</code> firmware or Ultimate Legend <code>L9R</code> / <code>L95</code> / <code>L30</code>. Blocked while Read-Only Lock is on.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Official Updater ↗</strong><span class="tg-pill">External Link</span></div>
          <p>Opens a link to <code>ce40u.michong.vip</code> for official firmware flashing or Factory 1.09 / 1.24 recovery. Static and offline copies never flash firmware.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Download Site (ZIP)</strong><span class="tg-pill">ZIP ~2.3 MB</span></div>
          <p>Downloads this site as plain HTML, CSS, JS, images, and small local server scripts so you can run it without internet.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>What&apos;s New / All Settings / Tuning Guide<span class="tg-new-tag">0.42</span></strong><span class="tg-pill">Read-Only</span></div>
          <p>Three separate top-bar panels: changelog (<code>0.42 vs 0.41</code>), this full reference list, and game starting points.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-feel" data-tg-sec="feel">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Stick Feel</h3><span class="tg-tag">Classic &amp; Legend</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Quick Presets (A&ndash;H)</strong><span class="tg-pill">Bundle</span></div>
          <p>Each button sets five values at once: Grade, Smoothing Window, Flick Bypass, Radial Stability, and Angular Stability. Only <strong>D: Tracking</strong> (and beta <strong>G / H</strong>) leave both polar filters off. <strong>F: Snappy</strong> still sets Medium (250 &micro;s) Radial and Angular.</p>
          <table class="tg-mini">
            <thead><tr><th>Preset</th><th>Grade</th><th>Win</th><th>Bypass</th><th>Radial / Angular</th></tr></thead>
            <tbody>
              <tr><td>A: Steady</td><td>D</td><td>32</td><td>64</td><td>Strong / Strong</td></tr>
              <tr><td>B: Precise</td><td>E</td><td>32</td><td>48</td><td>Strong / Med</td></tr>
              <tr><td>C: Balanced</td><td>E</td><td>32</td><td>40</td><td>Light / Light</td></tr>
              <tr><td>D: Tracking</td><td>F</td><td>32</td><td>32</td><td>Off / Off</td></tr>
              <tr><td>E: Agile</td><td>D</td><td>16</td><td>32</td><td>Med / Light</td></tr>
              <tr><td>F: Snappy</td><td>F</td><td>16</td><td>24</td><td>Med / Med</td></tr>
              <tr><td>G: Smooth (Beta)</td><td>G</td><td>16*</td><td>24*</td><td>Off / Off</td></tr>
              <tr><td>H: Smooth+ (Beta)</td><td>H</td><td>16*</td><td>24*</td><td>Off / Off</td></tr>
            </tbody>
          </table>
          <p class="tg-note" style="margin-top:6px">*On 0.32+ builds at 128 kHz, G and H convert to Window <code>32</code> and Bypass <code>80</code>. On Left Stick, grade G/H acts as <code>F (0)</code> hysteresis.</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Step (Output Hysteresis)</strong><span class="tg-pill">1&ndash;255</span></div>
          <p>Ignores tiny shake until the stick moves a set amount, so resting wobble won't jitter your aim or movement. Higher = calmer but steppier. <em>Technical:</em> measured in raw counts out of 32,767 (<code>8 &asymp; 0.024%</code>), and skipped when crossing center or hitting full tilt so 0% and 100% always register.</p>
          <ul class="tg-opts">
            <li><code>1</code> <b>Fine/Off</b> (Legend: Ultra-Fine): Off. Every tiny change passes through.</li>
            <li><code>2</code> <b>Very Fine</b> (Legend: Fine): Hides 1-count flicker (<code>~0.003%</code>).</li>
            <li><code>4</code> <b>Smooth</b>: Light jitter cleanup (<code>~0.012%</code>); slow aim stays fine.</li>
            <li><code>8</code> <b>Balanced</b>: Common choice for movement sticks (<code>~0.024%</code>).</li>
            <li><code>16</code> <b>Stable</b>: Calmer (<code>~0.049%</code>), though slow aim starts to feel slightly notched.</li>
            <li><code>32</code> <b>Stepped</b> (Legend: Coarse): Heavy shake filter (<code>~0.098%</code>) with visible steps.</li>
            <li><code>64</code> <b>Coarse</b> (Legend: Heavy Coarse): Big jumps between readings (<code>~0.195%</code>).</li>
            <li><code>Custom</code>: Any whole number from 1 to 255 (higher = stronger filter).</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Snapback</strong><span class="tg-pill">Dropdown</span></div>
          <p>When you let go from a hard push, the spring can whip past center and briefly trigger the opposite way. This dampens that quick rebound. <em>Technical:</em> arms past 70% throw (perpendicular &le;40%), runs inside 24 ms of release, and cancels immediately past 65% opposite push.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> No bounce filtering. Fastest side-to-side reversals.</li>
            <li><b>Light:</b> Catches small bounce (~10 ms recovery ramp starting at 50% output).</li>
            <li><b>Adaptive:</b> Adjusts automatically to how hard the stick snaps back (~12 ms dynamic; adjusts duration based on release speed).</li>
            <li><b>Strong:</b> Stops heavy bounce (~20 ms mute from 0% output). Can slow rapid back-and-forth flicks.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Axis Flip (X / Y)</strong><span class="tg-pill">Legend / CE40U 0.4</span></div>
          <p>Inverts left/right or up/down inside the controller itself. Supported and saved per profile on newer Classic CE40U <code>0.4</code> rebuilds (earlier builds display as <code>0.4 Original</code>); Ultimate Legend supports Axis Flip and saves it per profile on compatible <code>0.4</code> rebuilds.</p>
        </div>

        <div class="tg-subhead">Expert Mode</div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>ADC Hysteresis Grade (A&ndash;F, plus G / H)</strong><span class="tg-pill">Buttons</span></div>
          <p>Controls how much raw sensor flicker the stick ignores before output moves. <strong>A</strong> holds steadiest; <strong>F</strong> turns hysteresis off (<code>0</code> counts). On <code>0.4</code>, <strong>G (Smooth)</strong> and <strong>H (Smooth+)</strong> apply smoother <strong>Right / Shift-only Precision sampling</strong> modes &mdash; G feels slightly lighter and quicker than H. <strong>Left Stick always uses Standard sampling</strong>, so G and H behave identically to F on the left stick.</p>
          <ul class="tg-opts">
            <li><b>Base hysteresis (0.11+):</b> <code>A 4.00</code> &middot; <code>B 3.00</code> &middot; <code>C 2.00</code> &middot; <code>D 0.50</code> &middot; <code>E 0.25</code> &middot; <code>F 0.00</code> counts (0.6&ndash;0.10 used <code>D 1.00, E 0.50</code>).</li>
            <li><b><code>G</code> (Smooth &middot; Beta):</b> Slightly lighter and quicker micro-feel with Precision sampling ON.</li>
            <li><b><code>H</code> (Smooth+ &middot; Beta):</b> Slightly smoother and steadier micro-feel than G with Precision sampling ON. Older <code>0.3</code> builds load saved G/H profiles as <code>F</code>.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Smoothing Window</strong><span class="tg-pill">1&ndash;32 samples</span></div>
          <p>Averages this many sensor reads in a row to cut noise. Bigger = smoother but slightly softer; smaller = snappier but noisier. <code>Window 1</code> with <code>Bypass 0</code> and <code>Grade F</code> acts as a direct pass-through. Real delay depends on Stick Sampling Rate:</p>
          <table class="tg-mini">
            <thead><tr><th>Samples</th><th>8 kHz</th><th>64 kHz</th><th>128 kHz</th></tr></thead>
            <tbody>
              <tr><td>1 (Off)</td><td>no avg</td><td>no avg</td><td>no avg</td></tr>
              <tr><td>2</td><td>0.25 ms</td><td>0.031 ms</td><td>0.016 ms</td></tr>
              <tr><td>4</td><td>0.50 ms</td><td>0.063 ms</td><td>0.031 ms</td></tr>
              <tr><td>8</td><td>1.00 ms</td><td>0.125 ms</td><td>0.063 ms</td></tr>
              <tr><td>16</td><td>2.00 ms</td><td>0.25 ms</td><td>0.125 ms</td></tr>
              <tr><td>32</td><td>4.00 ms</td><td>0.50 ms</td><td>0.25 ms</td></tr>
            </tbody>
          </table>
        </div>

        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Flick Bypass Threshold<span class="tg-new-tag">0.29.4+ Slider</span></strong><span class="tg-pill">0 or 4&ndash;1024</span></div>
          <p>Resets smoothing during fast flicks so quick turns stay instant. Lower = triggers sooner; higher = stays smoothed longer; <code>0</code> skips bypass completely. The left half zooms into <code>0&ndash;64</code>; the right half covers <code>64&ndash;1024</code>. <em>Technical:</em> waits for <strong>2 consecutive fast jumps (delta per scan)</strong> in the same direction so a single noise spike won't trigger it.</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Radial Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Steadies how far out from center you're pushing — useful for even arcs or steady speed without wavy pressure. Fast flicks skip it automatically. <em>Technical:</em> time constants are <code>0 / 125 / 250 / 500 &micro;s</code>; activates above <code>2%</code> throw for small <code>&le;0.59%</code> per-tick changes.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> No push-depth smoothing.</li>
            <li><b>Light:</b> 0.125 ms (125 &micro;s) time constant.</li>
            <li><b>Medium:</b> 0.25 ms (250 &micro;s) time constant.</li>
            <li><b>Strong:</b> 0.50 ms (500 &micro;s) time constant.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Angular Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Steadies the direction you're pushing so tiny hand wobble doesn't drift a straight line. Big fast turns skip it automatically. <em>Technical:</em> shares the same <code>0 / 125 / 250 / 500 &micro;s</code> time constants; activates above <code>2%</code> throw for small <code>&le;0.59%</code> per-tick changes.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> Angle updates immediately.</li>
            <li><b>Light:</b> 0.125 ms (125 &micro;s). Trims small wobble.</li>
            <li><b>Medium:</b> 0.25 ms (250 &micro;s). Straighter lines, slightly softer micro-turns.</li>
            <li><b>Strong:</b> 0.50 ms (500 &micro;s). Holds straight pushes firmly.</li>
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
          <p>Four saved slots on the controller. Switching, saving, renaming, or deleting writes to the device (blocked while locked). In 0.3, Legend profile names use the explicit <strong>Save Name</strong> button again.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Shift Layer<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">Stick Feel</span></div>
          <p>Secondary Right Stick feel preset active only while holding <code>LB</code>, <code>LT</code>, <code>RB</code>, or <code>RT</code> (earlier Shift firmware: LB/LT only; newer Shift firmware: adds NONE/RB/RT). Omits Radial/Angular, Step, and Anti-Snapback, while supporting Precision sampling and G / H presets. 4-slot persistent save is Ultimate Legend <code>0.4+ / 0.41</code>.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Grades G / H, Sampling Algorithm &amp; Low-Latency Mode 2.0<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">Beta</span></div>
          <p><strong>Low-Latency Mode 2.0</strong> is an efficiency optimization introduced in <code>0.4</code> that trims internal stick-processing overhead at high sampling rates while keeping the same response feel. Works at any USB polling rate, including <code>128 kHz / 2000 Hz</code>. Low-Latency Mode 1.0 was retired in <code>0.4</code>. (Same on Classic CE40U <code>0.41</code>.)</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Rumble R2<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">Legend</span></div>
          <p>Independent Left / Right motor strength sliders (stored as <code>0&ndash;100%</code> attenuation), <strong>Mute Both</strong>, <strong>Restore Default</strong>, and <code>~0.25 s</code> self-test pulses (blocked while Read-Only Lock is on or muted by U1). <em>Diagnostics:</em> shows U1 mute status, L/R driver pin state, PA3 power level, and timer activity (<code>2 s</code> stale check).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Undo / Load Connect-Time Feel / Restore Default</strong><span class="tg-pill">Footer</span></div>
          <p><b>Undo Changes</b> reverts unapplied edits. <b>Load Connect-Time Feel</b> (Legend) restores what was on the controller when you plugged it in. <b>Restore Default Feel</b> resets stick feel settings back to defaults (asks to confirm).</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-dz" data-tg-sec="dz">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Deadzone &amp; Curves</h3><span class="tg-tag">Response / Triggers</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Inner Deadzone</strong><span class="tg-pill">0&ndash;99.9%</span></div>
          <p>Ignores small movement near center to hide drift (<code>0.1%</code> steps on firmware <code>0.27+</code>; Inner + Outer &lt; 100%). Leave at <code>0%</code> if your game has its own deadzone slider, or the two stack.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Outer Deadzone</strong><span class="tg-pill">0&ndash;99.9%</span></div>
          <p>Hits 100% output before the stick reaches the physical shell edge (<code>0.1%</code> steps on firmware <code>0.27+</code>; Inner + Outer &lt; 100%).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Deadzone</strong><span class="tg-pill">0&ndash;99.9%</span></div>
          <p>Pushes output outward right away to cancel a built-in game deadzone you can't turn down (<code>0.1%</code> steps on firmware <code>0.27+</code>). Leave at <code>0%</code> otherwise.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>X / Y Sensitivity</strong><span class="tg-pill">0&ndash;200%</span></div>
          <p>Scales horizontal and vertical speed separately. <code>100%</code> leaves it unchanged.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Boundary Shape</strong><span class="tg-pill">Dropdown</span></div>
          <p>Controls how far the stick registers when you push diagonally into a shell corner:</p>
          <ul class="tg-opts">
            <li><b>Raw:</b> No reshaping; uses the shell's natural corner reach.</li>
            <li><b>Circle:</b> Round ring — diagonals hit 100% total distance (<code>~71%</code> X and Y each, <code>0.7071</code>). Good for racing and Rocket League at 1.45+ sens.</li>
            <li><b>Circle-to-Square:</b> Blends between a round ring and a square using Squareness Blend.</li>
            <li><b>Square:</b> Boosts corners so diagonals hit 100% on both X and Y together (faster diagonal turns).</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Squareness Blend</strong><span class="tg-pill">0&ndash;100%</span></div>
          <p>Only active when Boundary Shape is set to <b>Circle-to-Square</b>. Higher pulls diagonal corners closer to a square.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Axial Snap</strong><span class="tg-pill">0&ndash;40%</span></div>
          <p>Pulls pushes that are close to flat horizontal or vertical onto exact 0&deg;/90&deg; lines. Can make diagonal aim feel sticky, so keep at <code>0%</code> for FPS, Racing, and Rocket League.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Response Curve (8-Point / Cubic Bezier)</strong><span class="tg-pill">Curve</span></div>
          <p><b>Linear</b> (1:1) is best when the game handles its own curve. Presets: <b>Quick, Precise, Steady, Digital, Dynamic</b>. <b>Cubic Bezier</b> lets you drag Start and End handles. Classic <code>0.26+</code> unlocks Point 8; Legend pins Point 8 at <code>100% &rarr; 100%</code>. Legend curves send when you click <strong>Apply Settings</strong>.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>CE40U Triggers (Start / End Deadzone)</strong><span class="tg-pill">LT / RT</span></div>
          <p><b>Start DZ</b> ignores light touches at the top of the pull. <b>End DZ</b> hits full 100% sooner (60&ndash;80% feels like a hair-trigger).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Onboard 10-Point Response Curves<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">Curve</span></div>
          <p>Requires <strong>Center T2</strong> firmware. Uses <code>0.1%</code> steps, compact onboard storage, and pins Point 10 at <code>100% &rarr; 100%</code>. Includes live 8/10-point resampling and <strong>Reset Even Inputs</strong> (10% steps).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Trigger Deadzone &amp; Trigger T1<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">LT / RT</span></div>
          <p>On <code>Trigger T1</code> (<code>L30</code> with T1 support), adds <strong>Long / Short Travel</strong> and <code>0&ndash;100%</code> Start / Full-Output endpoints that auto-save on release when unlocked. Calibration enforces <code>|start &minus; end| &ge; 240</code> (<code>0..4095</code>) and saves to the active boot profile slot; <strong>Restore Auto-Detect</strong> runs two verified save passes. Older <code>0.3</code> resets to <code>4% / 0%</code> with explicit <strong>Apply &amp; Verify</strong>.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-cal" data-tg-sec="cal">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Calibration</h3><span class="tg-tag">Lab / Tests</span></div>

        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Factory Calibration (3 Full Circles)<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">Faceplate On</span></div>
          <p>Quick daily calibration flow. Rotate both sticks smoothly for 3 full circles along the rim with the faceplate snapped on. On Legend <code>L95</code> / <code>L30</code>, editing curves or boundaries on one stick keeps calibrated rim correction intact on the other, and profile mismatches link straight here via <strong>Go to Factory Calibration</strong>. On <code>0.41</code>, completing Factory Calibration resets Custom Center, Advanced Center, and measured outer rim values across all four profiles.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Advanced Calibration (4-Step)<span class="tg-new-tag">0.41</span></strong><span class="tg-pill">CE40U / UL L30</span></div>
          <p>Available on Classic CE40U and rebuilt Ultimate Legend <code>0.3 / 0.4 / 0.41</code>. Lets you calibrate Resting Center, 4-Way Recenter, 4-Way Endpoint, and 8-Way Rim one step at a time, toggle active calibration switches, inspect raw values, and verify the saved shape on readback. On <code>0.41</code>, supports up to <strong>&plusmn;15% per-axis range</strong> with independent axis sampling. Custom Center takes priority when set; clearing Custom Center restores the saved Advanced Calibration center, and both layers persist across power cycles with each onboard profile while staying compatible with older <code>0.4</code> saved configs. Passing the first two steps (<strong>Resting Center</strong> + <strong>4-Way Recenter</strong>) is enough to apply — Endpoint and Rim are optional if your sticks don't pass them. Clearing Advanced Center keeps Custom Center intact; toggling <strong>Advanced Center Offset</strong> resets outer rim defaults.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Custom Center<span class="tg-new-tag">0.41</span></strong><span class="tg-pill">T2 &plusmn;50%</span></div>
          <p>Interactive resting-center editor (<code>&plusmn;5%</code> Classic / <code>&plusmn;10%</code> Legend, up to <strong><code>&plusmn;50%</code> on Center T2 / <code>0.41</code></strong>) with 512-frame Auto-Zero, zoomed plot, integrated 32-direction Outer-Ring Test, and a read-only <code>AC04</code> file viewer. Leaves factory calibration untouched. On <code>0.41</code>, Custom Center takes priority when set; clearing Custom Center restores the saved Advanced Calibration center instead of dropping to zero. Editing Custom Center resets that stick&rsquo;s custom outer rim to default. Both layers persist across power cycles with each onboard profile while staying compatible with older <code>0.4</code> saved configs; clear and save both layers on each slot before rolling back firmware.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Outer Rim Test<span class="tg-new-tag">0.3 New</span></strong><span class="tg-pill">32 Directions</span></div>
          <p>Checks how evenly both sticks reach the outer edge under <strong>Calibration &rarr; Outer Rim Test</strong>. Plots all 32 scoring directions once filled (<code>0%</code> blue = round circle to <code>15%+</code> red = uneven/short). <strong>Outer Rim Error</strong> is the average roundness error; <strong>Min reach %</strong> shows the shortest direction so one clipped angle can't hide behind a good average.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Read Factory Center &amp; Connection Repair<span class="tg-new-tag">0.4</span></strong><span class="tg-pill">Diagnostics</span></div>
          <p>Read-only viewer for Classic 4-axis factory calibration counts, plus a WebHID reconnect helper button (clears stale browser permission for this controller only; tool downloads remain disabled on this static mirror).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Calibration Switches</strong><span class="tg-pill">Faceplate On</span></div>
          <ul class="tg-opts">
            <li><b>Center Offset Calibration:</b> Zeroes out resting stick drift.</li>
            <li><b>Center Return Damping (Removed in 0.4):</b> Retired in 0.4 and clears cleanly on save.</li>
            <li><b>8-Direction Rim Calibration:</b> Maps full outer travel in 8 directions.</li>
            <li><b>Circular Magnitude Cap:</b> Keeps diagonal travel inside a round circle.</li>
          </ul>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Trigger Calibration (3-Press)<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">LT / RT</span></div>
          <p>Reads rest position and 3 full trigger pulls without touching stick calibration. In 0.3, Classic CE40U dropped the old stick-calibration prerequisite and both models keep roughly a <strong>4%</strong> initial deadzone floor (raise Start DZ to 7%+ manually if micro-switch triggers self-fire).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Resting Noise / Recenter Drift / Endpoint Reach</strong><span class="tg-pill">Checks</span></div>
          <p>Quick checks showing idle wobble, return-to-center error, and full rim reach.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Recording Start Trigger (Trigger Mode)</strong><span class="tg-pill">Dropdown</span></div>
          <p>When a 512-frame diagnostic recording starts: immediately on click, or once either stick passes <code>10%</code>, <code>50%</code> (flicks), or <code>80%</code> (snapback). Not related to the LT/RT triggers.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Capture Stride / Record Stride</strong><span class="tg-pill">1&ndash;128</span></div>
          <p>Every recording holds 512 snapshots. <code>1</code> saves every sample (highest detail, shortest clip); <code>16&ndash;32</code> works well for slow circles; <code>128</code> skips samples to record the longest time span.</p>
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
          <div class="tg-item-top"><strong>Output Trace (<code>LC7</code> family)<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">Legend</span></div>
          <p>On Legend <code>LC7</code>, <code>L94</code>, <code>L9M</code>, <code>L9R</code>, <code>L95</code>, and <code>L30</code> (<code>0.3</code>) firmware, trigger calibration reads physical sensor travel, while Button Test and the live output bar read the final remapped controller and keyboard output.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-more" data-tg-sec="more">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Buttons, Lighting &amp; More</h3><span class="tg-tag">Extras</span></div>

        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Factory Button Mapping<span class="tg-new-tag">0.29.4+</span></strong><span class="tg-pill">Stock ZDU01</span></div>
          <p>Appears on the Ultimate Legend connect card for stock factory firmware. Lets you edit button remaps, combos, Turbo, and macros without flashing Galaxy firmware.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Native Button Mapping<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">U1 · Profiles 1&ndash;4</span></div>
          <p>Adds a <strong>Diagram / List</strong> toggle, inline SVG icons, live readout bar (Controller Output + browser-detected keyboard keys), connector lines, and grouped mobile QWERTY rows for the 16 standard buttons. Supports gamepad remaps, dual-key combos, keyboard keys (incl. Scroll Lock, Num Lock, Menu), and on stock ZDU01 also <b>Toggle Lights</b> / <b>Screenshot</b>. Profile switching needs stock ZDU01, <code>LC6</code>, <code>LC7</code>, <code>L94</code>, <code>L9M</code>, <code>L9R</code>, <code>L95</code>, or <code>L30</code> (<code>0.3</code>).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Extra Buttons &amp; 20-Step Macros<span class="tg-new-tag">0.3 / 0.41</span></strong><span class="tg-pill">8 Slots (M1&ndash;M4)</span></div>
          <p>Now maps <strong>8 extra buttons</strong> (defaults: M1/M2 = LT/RT, <strong>M3 Left Triangle = Toggle Lights</strong>, <strong>M4 Right Triangle = NS Screenshot</strong>, LM/RM = LS/RS, LK/RK = LB/RB) to a single key or a macro up to <strong>20 steps</strong>. Press duration accepts even values from <code>2 ms</code> to <code>30,000 ms</code>; delay accepts even values from <code>0 ms</code> to <code>60,000 ms</code>, with <b>Hold</b> or <b>Tap / Toggle</b>, optional <b>Loop</b>, and live recording. On Classic <code>0.41</code>, 20-step macros on supported back and extra buttons also require a compatible button-module version alongside <code>0.41</code> firmware. Restoring M4 NS Screenshot alone requires <code>L9M</code>, <code>L9R</code>, <code>L95</code>, or <code>L30</code> (<code>0.3</code>).</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Legend Native &amp; Legacy Turbo<span class="tg-new-tag">0.3</span></strong><span class="tg-pill">1&ndash;30 /sec</span></div>
          <p>Native Button Mapping offers <b>Off</b>, <b>Semi-Auto</b> (while held), or <b>Full-Auto</b> at <code>1&ndash;30</code> presses per second. Legacy U2 Turbo (<b>Turbo (Hold-to-Repeat)</b> tab) uses fixed <code>5 / 10 / 15 / 20</code> per second speeds and now waits for <strong>Apply Turbo</strong> (plus a <strong>Turn Off All Turbo</strong> button).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Primary / Secondary Output &amp; Keyboard Picker</strong><span class="tg-pill">CE40U</span></div>
          <p>CE40U dual-key dialog. <b>Primary</b> is the main button sent to your PC (set both to None to disable). <b>Secondary</b> presses a second button at the same time. In 0.3, the keyboard picker waits for an explicit <strong>Save</strong> button and keeps your first key when turning combo mode off.</p>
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
            <li><b>Other special states:</b> Unread or legacy keyboard-map states are left untouched.</li>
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
          <p>Power switch, effect (Solid / Breathing / Rainbow / Flow), brightness, and RGB color. On <code>0.41</code>, setting brightness to <code>0%</code> turns the zone off until a later edit restores <code>85%</code>; pure black emits no light on Solid/Breathing (re-enabling without picking a color resets black to white); sliders apply live after a short <code>~130 ms</code> pause (blocked while locked).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Oversampling &amp; Anti-Jitter</strong><span class="tg-pill">Classic Non-U2</span></div>
          <p>Oversampling averages multiple sensor reads (steadier, slightly slower on rapid flips). Anti-Jitter reduces tiny flicker at rest or slow speeds.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Webpage Shortcut</strong><span class="tg-pill">0.26+ FW</span></div>
          <p>Stores an HTTPS URL on the controller for the Windows launcher app (online features are disabled on this static mirror). Shortcut options: Off, Back+Start, Back, Start, LS+RS (hold 0.8 s), XInput Slot 1&ndash;4.</p>
        </div>
        <div class="tg-item tg-item-row-new">
          <div class="tg-item-top"><strong>Share Codes<span class="tg-new-tag">0.41 Ready</span></strong><span class="tg-pill">GS1- Compact</span></div>
          <p>Exports and imports profiles as a short checksummed <code>GS1-…</code> code (or <code>.txt</code>) with zero calibration data, supporting firmware up to <code>0.41</code>, <strong>G / H</strong> grades, and Classic <code>0.4</code> <strong>Axis Flip</strong> (skipping default M3/M4 triangle slots automatically). Onboard 10-point curves resample to 8 points on export so older <code>0.3</code> controllers can still import them, and legacy Trigger import/export skips <code>Trigger T1</code> safely with a notice. Left and Right Stick are checked by default; <b>Response Curves</b>, <b>Triggers</b>, <b>Turbo (U2)</b>, and <b>Button Mapping &amp; Macros</b> are unchecked by default. Codes from newer schemas, newer firmware, or unknown tags are blocked.</p>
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
            <strong>Quick Preset Heads-Up:</strong> Main <code>A&ndash;H</code> buttons overwrite Grade, Smoothing Window, Flick Bypass, Radial, and Angular together. <strong>F: Snappy</strong> still sets Medium (<code>250 &micro;s</code>) Radial &amp; Angular; <strong>D: Tracking</strong> (and beta <strong>G / H</strong>) leave both polar filters off. For raw unfiltered output, set Expert Mode to <code>Grade F</code>, <code>Window 1</code>, <code>Bypass 0</code>, <code>Radial Off</code>, <code>Angular Off</code>.
          </div>
          <div class="tg-mech">
            <h3>Filter Mechanics Reference</h3>
            <dl>
              <dt>Step (Output Hysteresis)</dt>
              <dd><code>&le; 1</code> is off (raw counts out of <code>32,767</code>; skips center crossings and full rim).</dd>
              <dt>Grades G / H &amp; Precision (0.4)</dt>
              <dd>With Precision sampling ON (Right / Shift only), <code>G</code> (Smooth) feels slightly lighter and quicker than <code>H</code> (Smooth+); Left Stick always uses Standard sampling, and older <code>0.3</code> builds load saved G/H profiles as <code>F</code>.</dd>
              <dt>Radial &amp; Angular Stability</dt>
              <dd>Time constants <code>125 / 250 / 500 &micro;s</code> (Light / Medium / Strong). Activates above <code>2%</code> throw for small <code>&le;0.59%</code> per-tick changes.</dd>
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
