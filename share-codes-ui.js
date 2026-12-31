import {
  SHARE_SCHEMA, MODEL_LABELS, SUPPORTED_MAX_FW,
  encodeShareCode, decodeShareCode, planShareImport,
  summarizeStickFeel, summarizeStickResponse, summarizeCurves, summarizeTriggers, summarizeMappings
} from './share-codes.js?v=44';
import { guardWrite, confirmDestructive } from './safety.js';

const SECTION_DEFS = [
  { key: 'stickFeel', label: 'Stick Feel', desc: 'Rates, grade, window, bypass, polar, step, snapback, flip', defaultOn: true },
  { key: 'leftStick', label: 'Left Stick', desc: 'Deadzones, sens, squareness, axial snap', defaultOn: true },
  { key: 'rightStick', label: 'Right Stick', desc: 'Deadzones, sens, squareness, axial snap', defaultOn: true },
  { key: 'curves', label: 'Response Curves', desc: 'Left & Right 8-point / Bezier curves (10-point curves export resampled to 8 points; off by default)', defaultOn: false },
  { key: 'triggers', label: 'Triggers (LT / RT)', desc: 'Start and End deadzones (off by default)', defaultOn: false },
  { key: 'name', label: 'Profile Name', desc: 'Up to 24 characters', defaultOn: true },
  { key: 'turbo', label: 'Turbo (U2)', desc: 'Legacy U2 hold-to-repeat mask', defaultOn: false },
  { key: 'mappings', label: 'Button Mapping & Macros', desc: 'Custom remaps/macros, same model only (off by default)', defaultOn: false }
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function summarizeSection(key, value) {
  if (value === undefined || value === null) return '—';
  if (key === 'stickFeel') return summarizeStickFeel(value);
  if (key === 'leftStick' || key === 'rightStick') return summarizeStickResponse(value);
  if (key === 'curves') return summarizeCurves(value);
  if (key === 'triggers') return summarizeTriggers(value);
  if (key === 'name') return value || '(empty)';
  if (key === 'turbo') return value ? `0x${value.toString(16)}` : 'Off';
  if (key === 'mappings') return summarizeMappings(value);
  return String(value);
}

export function mountShareCodes(root, adapter) {
  root.innerHTML = `
    <article class="sc-card" aria-labelledby="scExportTitle">
      <div class="sc-head">
        <h2 id="scExportTitle">Export Share Code</h2>
        <span class="sc-pill" id="scDevicePill">Not connected</span>
      </div>
      <p class="sc-sub">Creates a copy-paste code from your currently loaded controller settings. Calibration (center offset, 8-direction rim, resting noise, trigger travel) is never included.</p>
      <div class="sc-checks" id="scExportChecks">
        ${SECTION_DEFS.map(d => `
          <label class="sc-check" data-exp-wrap="${d.key}">
            <input type="checkbox" data-exp="${d.key}" ${d.defaultOn ? 'checked' : ''}>
            <span><strong>${esc(d.label)}</strong><small data-exp-hint="${d.key}">${esc(d.desc)}</small></span>
          </label>
        `).join('')}
      </div>
      <div class="sc-actions">
        <button type="button" class="button button-accent" id="scGenBtn">Generate Code</button>
        <button type="button" class="button button-outline" id="scCopyBtn" disabled>Copy Code</button>
        <button type="button" class="button button-ghost" id="scSaveFileBtn" disabled>Save .txt</button>
      </div>
      <textarea class="sc-textarea" id="scExportOut" readonly placeholder="Click Generate Code to build a GS1-… share code." aria-label="Exported share code"></textarea>
      <p class="sc-status" id="scExportStatus" role="status"></p>
      <p class="sc-note">Tip: To export a different saved profile slot, load it first under Stick Feel → Profiles so you don't overwrite anything here.</p>
    </article>

    <article class="sc-card" aria-labelledby="scImportTitle">
      <div class="sc-head">
        <h2 id="scImportTitle">Import Share Code</h2>
        <span class="sc-pill" id="scSchemaPill">Supports schema v${SHARE_SCHEMA}</span>
      </div>
      <p class="sc-sub">Preview works even while Read-Only Lock is ON. Codes from a newer format or newer firmware are blocked. Pick which tabs to import — unchecked tabs stay untouched.</p>
      <textarea class="sc-textarea" id="scImportIn" placeholder="Paste a GS1-… share code here." aria-label="Paste share code to import"></textarea>
      <div class="sc-actions">
        <button type="button" class="button button-outline" id="scPreviewBtn">Preview Code</button>
        <button type="button" class="button button-ghost" id="scLoadFileBtn">Load .txt</button>
        <input type="file" id="scImportFile" accept=".txt,text/plain" hidden>
        <button type="button" class="button button-ghost" id="scClearBtn">Clear</button>
      </div>

      <div id="scPreviewArea" hidden>
        <div class="sc-meta-row" id="scMetaRow"></div>
        <div class="sc-alert sc-alert-bad" id="scBlockerBox" hidden></div>
        <div class="sc-alert sc-alert-warn" id="scWarnBox" hidden></div>
        <div class="sc-checks" id="scImportChecks">
          ${SECTION_DEFS.map(d => `
            <label class="sc-check" data-imp-wrap="${d.key}">
              <input type="checkbox" data-imp="${d.key}" ${d.defaultOn ? 'checked' : ''}>
              <span><strong>${esc(d.label)}</strong><small data-imp-hint="${d.key}">${esc(d.desc)}</small></span>
            </label>
          `).join('')}
        </div>
        <label class="sc-clamp-row" id="scClampRow" hidden>
          <input type="checkbox" id="scClampTriggers" checked>
          <span>Clamp Trigger Start DZ to &ge; 7% (recommended for Legend micro-switch triggers)</span>
        </label>
        <table class="sc-diff" id="scDiffTable">
          <thead><tr><th>Tab</th><th>Current</th><th>Incoming</th></tr></thead>
          <tbody id="scDiffBody"></tbody>
        </table>
        <label class="sc-target-row" id="scTargetWrap">
          <span>Where to apply</span>
          <select id="scTargetSelect">
            <option value="live">Apply live only (don't save to a profile slot)</option>
          </select>
        </label>
        <div class="sc-actions">
          <button type="button" class="button button-accent" id="scApplyBtn">Import Selected</button>
          <button type="button" class="button button-outline" id="scBackupBtn">Copy Backup Code</button>
        </div>
      </div>

      <p class="sc-status" id="scImportStatus" role="status"></p>
    </article>

    <article class="sc-card" aria-labelledby="scJsonTitle">
      <div class="sc-head">
        <h2 id="scJsonTitle">JSON Config Backup (.json)</h2>
        <span class="sc-pill">Full File · Local</span>
      </div>
      <p class="sc-sub">Upstream Galaxy Studio&rsquo;s <code>.json</code> config format (<code>ce40u-studio-draft</code> v3). Unlike compact <code>GS1-</code> Share Codes above, <code>.json</code> files are meant for full local backups on factory / legacy CE40U sessions rather than cross-controller sharing. Also check <strong>My Presets</strong> for local browser preset export.</p>
      <div class="sc-actions">
        <button type="button" class="button button-outline" id="scJsonImportBtn" disabled>&uarr; Import .json</button>
        <button type="button" class="button button-outline" id="scJsonExportBtn" disabled>&darr; Export .json</button>
        <button type="button" class="button button-ghost" id="scOpenPresetsBtn">Open My Presets</button>
      </div>
      <p class="sc-note" id="scJsonHint">Buttons automatically unlock when a compatible controller state is connected and Read-Only Lock is OFF (for import).</p>
    </article>
  `;

  const q = sel => root.querySelector(sel);
  const expOut = q('#scExportOut');
  const expStatus = q('#scExportStatus');
  const impIn = q('#scImportIn');
  const impStatus = q('#scImportStatus');
  const previewArea = q('#scPreviewArea');
  const targetSelect = q('#scTargetSelect');

  let decoded = null;
  let currentSnapshot = null;
  let currentTarget = null;
  let currentPlan = null;
  let busy = false;
  const userChoice = Object.fromEntries(SECTION_DEFS.map(d => [d.key, d.defaultOn]));

  function setStatus(el, msg, isErr = false) {
    el.textContent = msg || '';
    el.classList.toggle('is-error', isErr);
  }

  function refreshExportAvailability() {
    const info = adapter.getInfo();
    const pill = q('#scDevicePill');
    pill.textContent = info.connected
      ? `${MODEL_LABELS[info.model]} · ${info.fw || 'unknown'}`
      : 'Not connected';
    pill.className = info.connected ? 'sc-pill' : 'sc-pill sc-pill-warn';

    const supported = {
      stickFeel: info.supportsStickFeel,
      leftStick: info.supportsResponse,
      rightStick: info.supportsResponse,
      curves: info.supportsResponse,
      triggers: info.supportsTriggers,
      name: (info.profileFormat ?? 0) >= 27,
      turbo: info.supportsTurbo,
      mappings: info.supportsMappings
    };
    for (const d of SECTION_DEFS) {
      const box = q(`[data-exp="${d.key}"]`);
      const wrap = q(`[data-exp-wrap="${d.key}"]`);
      const hint = q(`[data-exp-hint="${d.key}"]`);
      const ok = info.connected && supported[d.key];
      box.disabled = !ok || busy;
      wrap.classList.toggle('is-disabled', !ok);
      if (!info.connected) hint.textContent = 'Connect controller first';
      else if (!supported[d.key]) hint.textContent = 'Not supported on this mode/firmware';
      else hint.textContent = d.desc;
    }
    q('#scGenBtn').disabled = !info.connected || busy;
    q('#scCopyBtn').disabled = !expOut.value;
    q('#scSaveFileBtn').disabled = !expOut.value;
  }

  function populateSlots(slotsInfo, supportsSlots) {
    const initialized = targetSelect.dataset.initialized === '1';
    const prev = initialized
      ? (targetSelect.value || 'live')
      : (supportsSlots && slotsInfo?.boot ? String(slotsInfo.boot) : 'live');
    targetSelect.replaceChildren();
    const liveOpt = document.createElement('option');
    liveOpt.value = 'live';
    liveOpt.textContent = "Apply live only (don't save to a profile slot)";
    targetSelect.append(liveOpt);
    if (supportsSlots && slotsInfo) {
      for (let i = 1; i <= 4; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        const saved = !!(slotsInfo.mask & (1 << (i - 1)));
        const name = slotsInfo.names?.[i - 1]?.trim();
        const tag = slotsInfo.boot === i ? 'Boot' : saved ? 'Saved' : 'Empty';
        opt.textContent = `Replace Profile ${i} (${name ? name + ' · ' : ''}${tag})`;
        targetSelect.append(opt);
      }
    }
    targetSelect.dataset.initialized = '1';
    if ([...targetSelect.options].some(o => o.value === prev)) targetSelect.value = prev;
  }

  function renderPreview() {
    if (!decoded) {
      previewArea.hidden = true;
      return;
    }
    previewArea.hidden = false;
    const info = currentTarget || adapter.getInfo();
    currentTarget = info;

    const metaRow = q('#scMetaRow');
    const cross = info.connected && decoded.model !== info.model;
    const badges = [
      `<span class="sc-pill">From: ${esc(MODEL_LABELS[decoded.model])} · ${esc(decoded.fw)}</span>`,
      info.connected
        ? `<span class="sc-pill ${cross ? 'sc-pill-warn' : ''}">Target: ${esc(MODEL_LABELS[info.model])} · ${esc(info.fw || '?')}</span>`
        : `<span class="sc-pill sc-pill-warn">Connect a controller to import</span>`,
      cross ? `<span class="sc-pill sc-pill-warn">Cross-Model</span>` : '',
      decoded.createdAt ? `<span class="sc-pill">${esc(decoded.createdAt.slice(0, 10))}</span>` : ''
    ].filter(Boolean);
    metaRow.innerHTML = badges.join('');

    const clampOpt = q('#scClampTriggers').checked;
    const plan = planShareImport(decoded, info, userChoice, { clampLegendTriggers: clampOpt });
    currentPlan = plan;

    // Show clamp checkbox if target is Legend and code has low start DZ.
    const trig = decoded.sections.triggers;
    const showClamp = info.connected && info.model === 'ZDU01' && trig &&
      (trig.left.inner < 7 || trig.right.inner < 7) && plan.sectionStatus.triggers?.available;
    q('#scClampRow').hidden = !showClamp;

    // Update selective checkboxes.
    for (const d of SECTION_DEFS) {
      const box = q(`[data-imp="${d.key}"]`);
      const wrap = q(`[data-imp-wrap="${d.key}"]`);
      const hint = q(`[data-imp-hint="${d.key}"]`);
      const st = plan.sectionStatus[d.key] || { available: false, reason: 'Not in code' };
      const ok = !!st.available;
      box.disabled = !ok || busy;
      box.checked = ok && !!userChoice[d.key];
      wrap.classList.toggle('is-disabled', !ok);
      hint.textContent = ok ? d.desc : st.reason;
    }

    const blockerBox = q('#scBlockerBox');
    if (plan.blockers.length) {
      blockerBox.hidden = false;
      blockerBox.innerHTML = `<strong>Blocked:</strong><ul>${plan.blockers.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`;
    } else {
      blockerBox.hidden = true;
    }

    const warnBox = q('#scWarnBox');
    if (plan.warnings.length) {
      warnBox.hidden = false;
      warnBox.innerHTML = `<strong>Heads up:</strong><ul>${plan.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`;
    } else {
      warnBox.hidden = true;
    }

    const tbody = q('#scDiffBody');
    const rows = [];
    for (const d of SECTION_DEFS) {
      if (!plan.normalized[d.key] && !(d.key === 'name' && plan.normalized.name === '')) continue;
      if (!(d.key in plan.normalized)) continue;
      const before = currentSnapshot?.sections?.[d.key];
      const after = plan.normalized[d.key];
      rows.push(`<tr><td>${esc(d.label)}</td><td>${esc(summarizeSection(d.key, before))}</td><td>${esc(summarizeSection(d.key, after))}</td></tr>`);
    }
    tbody.innerHTML = rows.length
      ? rows.join('')
      : '<tr><td colspan="3">Select at least one available tab above.</td></tr>';

    populateSlots(currentSnapshot?.slots, info.connected && info.supportsSlots);
    q('#scTargetWrap').hidden = !info.connected || !info.supportsSlots;
    q('#scApplyBtn').disabled = !info.connected || busy || !plan.allowed;
    q('#scBackupBtn').disabled = !info.connected || busy || !currentSnapshot;
  }

  async function buildCode(selectedKeys) {
    const info = adapter.getInfo();
    if (!info.connected) throw Error('Connect a controller first.');
    const snap = await adapter.readSnapshot(selectedKeys);
    currentSnapshot = snap;
    const sections = {};
    for (const key of Object.keys(selectedKeys)) {
      if (selectedKeys[key] && snap.sections[key] !== undefined) sections[key] = snap.sections[key];
    }
    if (!Object.keys(sections).length) throw Error('Select at least one supported section to export.');
    return encodeShareCode({
      model: info.model,
      fw: info.fw || SUPPORTED_MAX_FW[info.model],
      profileFormat: info.profileFormat ?? undefined,
      sections
    });
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  }

  q('#scGenBtn').onclick = async () => {
    if (busy) return;
    const selected = Object.fromEntries(SECTION_DEFS.map(d => {
      const box = q(`[data-exp="${d.key}"]`);
      return [d.key, !box.disabled && box.checked];
    }));
    busy = true;
    refreshExportAvailability();
    setStatus(expStatus, 'Reading controller settings…');
    try {
      const code = await buildCode(selected);
      expOut.value = code;
      q('#scCopyBtn').disabled = false;
      q('#scSaveFileBtn').disabled = false;
      setStatus(expStatus, `Generated ${code.length} chars (no calibration included).`);
    } catch (err) {
      setStatus(expStatus, err.message || 'Could not generate share code.', true);
    } finally {
      busy = false;
      refreshExportAvailability();
    }
  };

  q('#scCopyBtn').onclick = async () => {
    if (!expOut.value) return;
    try {
      await copyText(expOut.value);
      setStatus(expStatus, 'Share code copied to clipboard.');
    } catch {
      setStatus(expStatus, 'Select the text box and press Ctrl+C / Cmd+C.', true);
    }
  };

  q('#scSaveFileBtn').onclick = () => {
    if (!expOut.value) return;
    const blob = new Blob([expOut.value + '\n'], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `galaxy-profile-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  q('#scPreviewBtn').onclick = async () => {
    if (busy) return;
    setStatus(impStatus, 'Validating share code…');
    try {
      const parsed = await decodeShareCode(impIn.value);
      decoded = parsed;
      // Default checkboxes: Stick Feel, Left/Right Stick, and Name ON if present; Response Curves, Triggers, Turbo, and Mappings OFF by default.
      for (const d of SECTION_DEFS) {
        userChoice[d.key] = d.defaultOn && (d.key in parsed.sections);
      }
      currentTarget = adapter.getInfo();
      if (currentTarget.connected) {
        const readKeys = Object.fromEntries(SECTION_DEFS.map(d => [d.key, d.key in parsed.sections && d.key !== 'mappings']));
        try {
          currentSnapshot = await adapter.readSnapshot(readKeys);
        } catch {
          currentSnapshot = null;
        }
      } else {
        currentSnapshot = null;
      }
      renderPreview();
      setStatus(impStatus, 'Code verified. Choose which tabs to import below.');
    } catch (err) {
      decoded = null;
      currentPlan = null;
      previewArea.hidden = true;
      setStatus(impStatus, err.message || 'Invalid share code.', true);
    }
  };

  q('#scLoadFileBtn').onclick = () => q('#scImportFile').click();
  q('#scImportFile').onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 128 * 1024) {
      setStatus(impStatus, 'File is too large for a share code.', true);
      return;
    }
    impIn.value = (await file.text()).trim();
    q('#scPreviewBtn').click();
  };

  q('#scClearBtn').onclick = () => {
    impIn.value = '';
    decoded = null;
    currentPlan = null;
    previewArea.hidden = true;
    setStatus(impStatus, '');
  };

  for (const d of SECTION_DEFS) {
    q(`[data-imp="${d.key}"]`).addEventListener('change', e => {
      userChoice[d.key] = e.target.checked;
      renderPreview();
    });
  }
  q('#scClampTriggers').addEventListener('change', renderPreview);

  q('#scBackupBtn').onclick = async () => {
    if (busy) return;
    busy = true;
    renderPreview();
    try {
      const info = adapter.getInfo();
      const backupKeys = {
        stickFeel: info.supportsStickFeel,
        leftStick: info.supportsResponse,
        rightStick: info.supportsResponse,
        curves: info.supportsResponse,
        triggers: info.supportsTriggers,
        name: (info.profileFormat ?? 0) >= 27,
        turbo: info.supportsTurbo,
        mappings: false
      };
      const code = await buildCode(backupKeys);
      await copyText(code);
      setStatus(impStatus, 'Backup code copied to clipboard (without button mappings or calibration).');
    } catch (err) {
      setStatus(impStatus, err.message || 'Backup failed.', true);
    } finally {
      busy = false;
      renderPreview();
    }
  };

  q('#scApplyBtn').onclick = async () => {
    if (busy || !decoded || !currentPlan?.allowed) return;
    if (!guardWrite()) {
      setStatus(impStatus, 'Read-Only Lock is ON — unlock in the top bar before importing.', true);
      return;
    }
    const target = targetSelect.value || 'live';
    const picked = Object.keys(currentPlan.normalized);
    const kept = SECTION_DEFS.filter(d => !picked.includes(d.key)).map(d => d.label);
    const pickedLabels = SECTION_DEFS.filter(d => picked.includes(d.key)).map(d => d.label);
    const slotText = target === 'live' ? 'current live settings' : `Profile ${target}`;
    const msg =
      `Import into ${slotText}?\n\n` +
      `Will overwrite: ${pickedLabels.join(', ')}\n` +
      `Will leave untouched: ${kept.join(', ') || 'none'}\n` +
      `Calibration is never modified.`;
    if (!confirmDestructive(msg)) return;

    busy = true;
    refreshExportAvailability();
    renderPreview();
    setStatus(impStatus, 'Importing selected tabs…');
    try {
      const notes = await adapter.applyImport(currentPlan.normalized, target === 'live' ? null : Number(target));
      currentTarget = adapter.getInfo();
      currentSnapshot = await adapter.readSnapshot({
        stickFeel: currentTarget.supportsStickFeel,
        leftStick: currentTarget.supportsResponse,
        rightStick: currentTarget.supportsResponse,
        curves: currentTarget.supportsResponse,
        triggers: currentTarget.supportsTriggers,
        name: (currentTarget.profileFormat ?? 0) >= 27,
        turbo: currentTarget.supportsTurbo,
        mappings: false
      }).catch(() => null);
      renderPreview();
      setStatus(impStatus, notes.join(' '));
    } catch (err) {
      setStatus(impStatus, err.message || 'Import failed. Reconnect and verify.', true);
    } finally {
      busy = false;
      refreshExportAvailability();
      renderPreview();
    }
  };

  return {
    sync() {
      refreshExportAvailability();
      if (decoded) {
        currentTarget = adapter.getInfo();
        renderPreview();
      }
    }
  };
}
