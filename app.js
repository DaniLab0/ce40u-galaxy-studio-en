import { liveSync } from './live-sync.js';
import { mountOutputPicker, pickKeyboard } from './bindings.js';
import { ControllerClient, STICK_CALIBRATION_AXES, USB_RATES, U2_PROCESSING_PROFILES, GAMEPAD_OUTPUTS, KEYBOARD_OUTPUTS, isSupportedMapping } from './protocol.js?v=46';
import { mountAdvanced } from './advanced-ui.js';
import { mountPersonal } from './personal-ui.js';
import { mountButtonTest } from './button-test-ui.js';
import { mountOuterTest } from './outer-test.js?v=46';
import { isBoard, mountU2Tune } from './u2-tune.js?v=46';
import { FIRMWARE_NAME, LEGEND_RESET_TAGS, hasButtonReport, keyboardVersion, legendFirmwareVersion, readFirmwareReport } from './u2-codec.js?v=46';
import { CLASSIC, LEGEND, MODEL_NAMES, factoryInstallIssue } from './u2-iap-update.js?v=46';
import { setupShortcut } from './shortcut.js';
import { mountLight } from './light.js';
import { mountTriggerCalibration } from './trigger-calibration.js?v=46';
import { mountReadOnlyLock, guardWrite, confirmDestructive, readOnlyError } from './safety.js';
import { mountTuningGuide } from './tuning-guide.js?v=46';
import { mountHelpTips } from './help-tips.js?v=46';
import { mountShareCodes } from './share-codes-ui.js?v=46';
import { createShareAdapter } from './share-codes-adapter.js?v=46';

import { transfer } from './u2-lab07.js?v=46';
import { mountConnectionRepair } from './connection-repair.js?v=46';

let updates;
let legend;
let legendLink;
let stockMapping, detectedLegend;
const activeModel = () => legendLink || stockMapping ? LEGEND : CLASSIC;
const legendPages = new Set(['legendKeys', 'legendLights', 'legendTriggers', 'legendMotors']);
const sharedPages = new Set(['buttonTest', 'outerTest', 'u2Tune', 'u2Shift', 'tuneResponse', 'tuneCalibration', 'tuneAdvanced', 'tuneCenter', 'tuneLatency', 'shareCodes']);

const $ = (id) => document.getElementById(id);
const clone = (value) => JSON.parse(JSON.stringify(value));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const mappingInputs = [
  { id: 1, label: 'D-Pad Up', key: '↑', output: 11 },
  { id: 2, label: 'D-Pad Right', key: '→', output: 12 },
  { id: 3, label: 'D-Pad Down', key: '↓', output: 13 },
  { id: 4, label: 'D-Pad Left', key: '←', output: 14 },
  { id: 5, label: 'A Button', key: 'A', output: 15 },
  { id: 6, label: 'B Button', key: 'B', output: 16 },
  { id: 7, label: 'X Button', key: 'X', output: 17 },
  { id: 8, label: 'Y Button', key: 'Y', output: 18 },
  { id: 9, label: 'Left Bumper', key: 'LB', output: 19 },
  { id: 10, label: 'Right Bumper', key: 'RB', output: 20 },
  { id: 11, label: 'Back Button', key: 'Back', output: 21 },
  { id: 12, label: 'Start Button', key: 'Start', output: 22 },
  { id: 13, label: 'Left Stick Click', key: 'LS', output: 23 },
  { id: 14, label: 'Right Stick Click', key: 'RS', output: 24 },
  { id: 15, label: 'Left Trigger', key: 'LT', output: 9 },
  { id: 16, label: 'Right Trigger', key: 'RT', output: 10 }
];
const gamepadKey = firstKey => ({ type: 1, secondKey: 0, firstKey });
const instantMapping = () => state.tuning >= 16 || !!state.info?.capabilities.keysOnly;
const keyboardEnabled = () => !instantMapping() || !!state.info?.capabilities.keyboard;
let selectedKey = 5;
let editingExtra = false;
let previousMappings = null;
let renderPicker;
const defaultMappings = () => Object.fromEntries(mappingInputs.map(input => [input.id, gamepadKey(input.output)]));
const state = {
  kind: 'offline', busy: false, known: false, settings: null, baseline: null,
  info: null, tuning: 0, page: 'u2Tune', stick: 'left', trigger: 'left', epoch: 0,
  appliedAt: null, calibrationGate: false
};
let toastTimer;
let advanced;
let personal;
let calibration;
let buttonTest;
let shareCodes;
let appearance = { theme: 'sage', nickname: '' };
let oversampling = { known: false, enabled: false, flags: null, changed: false };
let antiJitter = { known: false, enabled: false, flags: null, changed: false };
let processingProfile = { known: false, flags: null, current: null, selected: null, changed: false };
let editingMapping = null;
let mappingDialogEpoch = 0;
let buttonFrame = null;
let triggerZones = null, numberEdit;
let verifiedTravel = null;
const travelSync = liveSync(() => {
  if (!triggerZones || equal(triggerZones, verifiedTravel)) {
    $('triggerStatus').textContent = 'Synced'; renderTravel();
    return;
  }
  return syncTravel(clone(triggerZones));
}, () => state.busy || tune.locked || tune.saving);
const settingsSync = liveSync(apply, () => state.busy || tune.locked || tune.saving);
const canAdjust = () => editable() || (settingsSync.busy && state.known && state.kind === 'connected');
function editedSettings(delay = 65) {
  if (!guardWrite()) {
    if (state.baseline) state.settings = clone(state.baseline);
    render();
    return;
  }
  state.appliedAt = null;
  settingsSync.schedule(delay, delay >= 200);
  render();
}
async function finishPage() {
  commitNumber();
  if (legendLink) return legend.drain?.(state.page);
  if (state.tuning && state.page === 'u2Tune') return tune.drain?.();
  if (state.page === 'lighting') return light.drain?.();
  if (state.page === 'shortcut') return refreshShortcut.drain?.();
  if (state.page === 'trigger' && instantMapping()) return travelSync.drain?.();
  if (state.page === 'curves') return advanced.drain?.();
  return settingsSync.drain?.();
}
const client = new ControllerClient({
  onDisconnect: () => {
    if (state.kind !== 'connected' && state.kind !== 'connecting') return;
    state.epoch += 1;
    setOffline();
    showError('Controller Disconnected', 'Please reconnect the USB cable and click Connect Controller.');
  },
  onLog: (...args) => console.debug('[Galaxy Studio]', ...args)
});

const tunePages = new Map([...document.querySelectorAll('[data-lab-tab]')].map(
  button => [button.dataset.page, Number(button.dataset.labTab)]
));
tunePages.set('u2Shift', 2);
const autoStart = new URLSearchParams(location.search).get('auto') === '1';
const pageTitles = {
  stick: 'Stick Deadzone', trigger: 'Linear Trigger Deadzone', performance: 'Feel & Performance', u2Shift: 'Shift Layer', vibration: 'Rumble / Vibration',
  legendMotors: 'Game Rumble', tuneAdvanced: 'Advanced Calibration', tuneCenter: 'Custom Center', triggerCalibration: 'Trigger Calibration', outerTest: 'Stick Outer Rim Test',
  mapping: 'Button Mapping', shortcut: 'Webpage Shortcut', shareCodes: 'Share Codes'
};
const rateLabels = USB_RATES;
function allowedRates() {
  // No inference from the device's current value: unknown encodings stay visible and untouched.
  return state.info?.capabilities?.rates || [];
}
function rateLabel(code) { return rateLabels[code] ? `${rateLabels[code]} Hz` : `Unknown (${code})`; }

function validateSettings(raw, keysOnly = false) {
  if (!raw || typeof raw !== 'object') throw new Error('Incomplete device config received. Please reload.');
  const result = keysOnly ? { mappings: null } : { stick: {}, trigger: {}, vibration: null, performance: null, mappings: null };
  for (const group of keysOnly ? [] : ['stick', 'trigger']) {
    for (const side of ['left', 'right']) {
      const value = raw[group]?.[side];
      if (!value || !Number.isInteger(value.inner) || !Number.isInteger(value.outer)
        || value.inner < 0 || value.outer < 0 || value.inner > 100 || value.outer > 100) {
        throw new Error('Controller returned an out-of-range deadzone value. Please reload.');
      }
      result[group][side] = { inner: value.inner, outer: value.outer };
    }
  }
  if (!keysOnly && raw.vibration !== null) {
    result.vibration = {};
    for (const side of ['left', 'right']) {
      const value = raw.vibration?.[side];
      if (!Number.isInteger(value) || value < 0 || value > 100) throw new Error('Invalid rumble config received. Writing disabled.');
      result.vibration[side] = value;
    }
  }
  if (raw.performance !== null && raw.performance !== undefined) {
    const { usbRate, stickStep } = raw.performance;
    if ((usbRate !== null && (!Number.isInteger(usbRate) || usbRate < 0 || usbRate > 255))
      || (stickStep !== null && (!Number.isInteger(stickStep) || stickStep < 1 || stickStep > 255))) {
      throw new Error('Invalid performance parameters received. Writing disabled.');
    }
    result.performance = { usbRate, stickStep };
  }
  if (raw.mappings !== null && raw.mappings !== undefined) {
    if (typeof raw.mappings !== 'object' || Array.isArray(raw.mappings)) throw new Error('Invalid button mapping format.');
    result.mappings = {};
    for (const [id, value] of Object.entries(raw.mappings)) {
      if (!mappingInputs.some(input => String(input.id) === id) || !value
        || !['type', 'secondKey', 'firstKey'].every(field => Number.isInteger(value[field]) && value[field] >= 0 && value[field] <= 255)) {
        throw new Error('Button mapping contains unsupported parameters. Writing disabled.');
      }
      result.mappings[id] = { type: value.type, secondKey: value.secondKey, firstKey: value.firstKey };
    }
  }
  return result;
}

function showToast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4200);
}
function showError(title, message, diagnostic = false) {
  $('errorTitle').textContent = title;
  $('errorText').textContent = message;
  const copyBtn = $('copyDiagnostic');
  if (copyBtn) {
    copyBtn.hidden = !diagnostic;
    copyBtn.textContent = 'Copy Error Details';
  }
  $('errorPanel').hidden = false;
}
function dismissError() { $('errorPanel').hidden = true; }
function clearFunctionControls() {
  const confirm = $('unifiedFirmwareConfirm');
  if (confirm) confirm.checked = false;
  oversampling = { known: false, enabled: false, flags: null, changed: false };
  antiJitter = { known: false, enabled: false, flags: null, changed: false };
  processingProfile = { known: false, flags: null, current: null, selected: null, changed: false };
}
function setOffline() {
  if (stockMapping) {
    const raw = stockMapping.raw;
    stockMapping = null;
    state.page = 'u2Tune';
    if (raw.opened) raw.close().catch(() => {});
  }
  if (legendLink) {
    legendLink = null;
    legend.root.replaceWith(classicRoot);
    tune = classicTune;
    state.page = 'u2Tune';
  }
  localInstallDialog.close();
  $('cmFactory')?.close();
  $('cmFactory')?.querySelector('tbody')?.replaceChildren();
  if ($('cmFactoryStatus')) $('cmFactoryStatus').textContent = '';
  $('localInstallButton').hidden = true;
  light.reset();
  cancelNumber(); settingsSync.reset(); travelSync.reset();
  triggerZones = verifiedTravel = null;
  $('triggerStatus').textContent = '';
  refreshShortcut();
  offlineTools = false;
  if (tunePages.has(state.page) || state.page === 'buttonTest') state.page = 'u2Tune';
  state.tuning = 0;
  previousMappings = null;
  selectedKey = 5;
  editingExtra = false;
  if (!$('mappingDialog').hidden) closeMappingEditor();
  if ($('keyboardDialog').open) $('keyboardDialog').close();
  editingMapping = null;
  Object.assign(state, { kind: 'offline', busy: false, known: false, settings: null, baseline: null, info: null, appliedAt: null });
  state.calibrationGate = false;
  clearFunctionControls();
  $('antiJitterFirmwareConfirm').checked = false;
  advanced?.reset();
  calibration?.reset();
  buttonTest?.reset();
  personal?.reset();
  $('syncSticks').checked = false;
  $('syncTriggers').checked = false;
  render();
}
function dirty() { return !!state.settings && !equal(state.settings, state.baseline); }
function editable() { return !state.busy && state.known && state.kind === 'connected'; }
function workbenchGroup(page) {
  return document.querySelector('[data-page="' + page + '"]').parentElement.dataset.subnavGroup;
}

function availablePage(page) {
  if (page === 'u2Shift') return true;
  if (page === 'tuneAdvanced' && state.tuning < 8) return false;
  if (page === 'tuneCenter' && !(state.kind === 'connected' && state.tuning === 16 && tune.supportsCustomCenter)) return false;
  if (page === 'outerTest') return state.kind === 'connected' || offlineTools;
  if (stockMapping) return page === 'legendKeys' || page === 'buttonTest' || page === 'shareCodes';
  if (page === 'triggerCalibration')
    return state.kind === 'connected' && !!state.tuning && !!triggerCalibrationKind();
  if (legendLink) return legendPages.has(page) || sharedPages.has(page);
  if (legendPages.has(page)) return false;
  if (page === 'lighting') return state.kind === 'connected' || offlineTools;
  if (page === 'trigger' && instantMapping())
    return ['0.27', '0.28', '0.29', '0.29.2','0.29.3','0.29.4','0.3','0.4','0.41','0.41 Revision','0.41 Linked'].includes(state.tuning ? tune.firmwareLabel() : state.info.rightVersion);
  if (['buttonTest', 'shortcut', 'shareCodes'].includes(page)) return true;
  if (state.tuning) {
    if (page === 'mapping') return state.tuning >= 16;
    if (page === 'tuneResponse') return state.tuning >= 15;
    if (page === 'tuneTurbo') return tune.supportsTurbo;
    if (page === 'tuneLatency') return ['0.19', '0.20', '0.21', '0.22', '0.23', '0.24','0.25','0.26','0.27','0.28','0.29','0.29.2','0.29.3','0.29.4','0.3','0.4','0.41','0.41 Revision','0.41 Linked'].includes(tune.firmwareLabel());
    if (page === 'tuneAuto') return autoStart && state.tuning >= 9;
    if (page === 'tuneRecord' || page === 'tuneMeasure') return autoStart && state.tuning >= 7;
    return page === 'u2Tune' || (state.tuning >= 7 && tunePages.has(page));
  }
  if (state.info?.capabilities.keysOnly) return page === 'mapping' || page === 'shareCodes';
  if (tunePages.has(page)) return page === 'u2Tune' && ['offline', 'connecting'].includes(state.kind);
  if (page === 'performance' && ['offline', 'connecting'].includes(state.kind)) return false;
  if (page === 'vibration') return state.info?.capabilities.vibration !== false;
  return true;
}

function calibrationUnlocked() {
  if (!state.calibrationGate) return true;
  if (tune?.factoryComplete) {
    state.calibrationGate = false;
    return true;
  }
  return false;
}

function landing(group) {
  return document.querySelector('[data-subnav-group="' + group + '"] [data-page]:not([hidden])')?.dataset.page;
}

const updateKey = document.querySelector('meta[name="ce40u-release-key"]');
const localUpdateIssue = document.querySelector('meta[name="galaxy-update-issue"]')?.content;
const localInstallDialog = $('localInstallDialog');

function resumeFactorySettings() {
  if (!stockMapping && state.kind === 'connected' && !state.tuning && !state.known) reread();
}

function showLocalInstall() {
  const { rightVersion, version } = state.info;
  const issue = factoryInstallIssue(rightVersion, version) || localUpdateIssue;
  $('localInstallButton').hidden = false;
  $('localInstallButton').textContent = issue ? 'View Firmware Version' : 'Install Galaxy Firmware';
  $('localInstallTitle').textContent = issue ? 'Cannot Install Galaxy Firmware' : 'Install Galaxy Firmware?';
  $('localInstallVersion').textContent = 'Detected factory firmware ' + rightVersion;
  $('localInstallHint').textContent = issue ||
    'Firmware flashing is disabled on this local mirror. Click Open Official Site to visit https://ce40u.michong.vip/ for flashing or Factory 1.09 recovery.';
  $('localInstallSkip').textContent = issue ? 'Keep Using Factory Firmware' : 'Not Now';
  $('localInstallGo').hidden = !!issue;
  localInstallDialog.showModal();
}

$('localInstallButton').onclick = showLocalInstall;
$('localInstallSkip').onclick = () => localInstallDialog.close();
localInstallDialog.onclose = () => {
  if (!localInstallDialog.open) resumeFactorySettings();
};
$('localInstallGo').onclick = () => {
  window.open('https://ce40u.michong.vip/', '_blank', 'noopener,noreferrer');
  localInstallDialog.close();
};
$('externalFirmwareButton')?.addEventListener('click', () => $('externalFirmwareDialog').showModal());
$('externalFirmwareClose')?.addEventListener('click', () => $('externalFirmwareDialog').close());
$('externalFirmwareDialog')?.addEventListener('click', event => {
  if (event.target === $('externalFirmwareDialog')) $('externalFirmwareDialog').close();
});
$('offlineDownloadButton')?.addEventListener('click', () => $('offlineDownloadDialog').showModal());
$('offlineDownloadClose')?.addEventListener('click', () => $('offlineDownloadDialog').close());
$('offlineDownloadDialog')?.addEventListener('click', event => {
  if (event.target === $('offlineDownloadDialog')) $('offlineDownloadDialog').close();
});

let offlineTools = false;
$('offlineTest').hidden = !!updateKey && !document.querySelector('meta[name="ce40u-launcher"]');
$('offlineTest').onclick = () => {
  offlineTools = true;
  state.page = 'buttonTest';
  render();
};
$('offlineShareCodes').onclick = () => {
  offlineTools = true;
  state.page = 'shareCodes';
  render();
};
window.addEventListener('studio:browse', event => {
  const target = event.detail?.target;
  if (!target || state.busy) return;
  if (target === 'overview') {
    if (state.kind !== 'connected') {
      offlineTools = false;
      render();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }
  if (state.kind === 'offline') {
    offlineTools = true;
    const defaultPage = {
      calibration: 'outerTest',
      sticks: 'stick',
      performance: 'u2Tune',
      buttons: 'mapping',
      lighting: 'lighting',
      test: 'buttonTest',
      share: 'shareCodes'
    }[target] || target;
    if (defaultPage && document.querySelector(`[data-page="${defaultPage}"]`)) state.page = defaultPage;
    render();
    return;
  }
  if (target === 'test') {
    document.querySelector('[data-workbench-page="buttons"]')?.click();
    document.querySelector('[data-page="buttonTest"]')?.click();
    return;
  }
  document.querySelector(`[data-workbench-page="${target}"]`)?.click();
});

const connectionHint = $('connectPanel').querySelector('[data-hint]');
const defaultHint = connectionHint.textContent;
const supportsHid = !!navigator.hid && window.isSecureContext;
const repairButton = supportsHid && mountConnectionRepair({
  isBoard,
  available: () => state.kind === 'offline' && !state.busy && !tune.locked && !tune.saving,
  async reset() {
    state.epoch++;
    await client.disconnect();
    await tune.stop();
    setOffline();
    dismissError();
    connectionHint.hidden = true;
  },
  async connect(device) {
    const info = await connectOrDisconnect(null, device, null);
    if (state.kind === 'connected' || info?.factoryModel === LEGEND) return true;
    dismissError();
    return false;
  }
});
// Only the unnumbered Classic interface supports legacy 4-axis readback.
function canReadFactory() {
  return state.kind === 'connected' && !state.tuning && !legendLink && !client.numbered &&
    !state.info?.capabilities?.keysOnly && /^ce40ue?$/i.test((state.info?.name || '').replace(/[^a-z0-9]/gi, ''));
}
$('cmReadFactory').onclick = async () => {
  if (!canReadFactory() || state.busy || tune.locked || tune.saving) return;
  const epoch = state.epoch, dialog = $('cmFactory'), status = $('cmFactoryStatus');
  const table = dialog.querySelector('table'), body = table.querySelector('tbody');
  table.hidden = true;
  body.replaceChildren();
  status.textContent = 'Reading 4-axis calibration values…';
  state.busy = true;
  renderNavigation(tune.locked);
  try {
    dialog.showModal();
    const axes = await client.readStickCalibration();
    if (state.epoch !== epoch || !canReadFactory() || !dialog.open) return;
    for (const { index, calibrated, min, mid, max } of axes) {
      const row = body.insertRow();
      const valid = calibrated && min < mid && mid < max;
      const tag = valid ? 'Calibrated' : calibrated ? 'Range anomaly' : 'Uncalibrated';
      for (const item of [STICK_CALIBRATION_AXES[index].label, min, mid, max, tag])
        row.insertCell().textContent = String(item);
      row.classList.toggle('cm-invalid', !valid);
    }
    table.hidden = false;
    status.textContent = state.info.name + ' · Read-only · Factory protocol 0x15';
  } catch (error) {
    if (state.epoch === epoch) status.textContent = 'Could not read all four axes. ' + error.message;
  } finally {
    if (state.epoch === epoch) { state.busy = false; renderNavigation(tune.locked); }
  }
};
if (!supportsHid) {
  $('connectSteps').textContent = window.isSecureContext
    ? 'Open this configurator in desktop Chrome or Edge.'
    : 'Open this configurator in Chrome or Edge over HTTPS (or localhost).';
}

function renderConnection(busy) {
  $('cmReadFactory').hidden = !canReadFactory();
  $('cmReadFactory').disabled = busy;
  if (repairButton) repairButton.disabled = busy || state.kind !== 'offline';
  $('restoreDefaults').hidden = state.kind !== 'connected' || (activeModel() === CLASSIC && (tune.factoryBuild || tune.legacyModule));
  $('restoreDefaults').disabled = busy;
  const waiting = state.kind !== 'connected' && !offlineTools;
  $('offlineTest').disabled = busy;
  $('offlineShareCodes').disabled = busy;
  $('localInstallButton').disabled = busy;
  $('localInstallGo').disabled = busy;
  const button = $('connectButton');
  const container = waiting ? $('connectStart') : document.querySelector('.connection');
  if (button.parentNode !== container) container.append(button);
  button.disabled = busy || !supportsHid;
  $('legendConnect').disabled = busy || !waiting || !supportsHid;
  $('legendStockKeys').hidden = !detectedLegend || !waiting;
  $('legendStockKeys').disabled = busy || !waiting || !supportsHid;
  $('connectPanel').hidden = !waiting;
  document.body.classList.toggle('awaiting-pad', waiting);
  if (state.kind !== 'offline') connectionHint.hidden = true;
}

function renderNavigation(locked) {
  const busy = locked || state.busy;
  legend?.sync(legendLink || stockMapping, busy, state.page);
  syncTriggerCalibration();
  for (const nav of document.querySelectorAll('[data-page]')) {
    nav.hidden = !availablePage(nav.dataset.page);
    nav.disabled = busy || nav.hidden;
  }
  for (const tab of document.querySelectorAll('[data-workbench-page]'))
    tab.disabled = busy || !landing(tab.dataset.workbenchPage);
  renderConnection(busy || tune.saving);
  updates?.sync();
  shareCodes?.sync();
}

function render() {
  const connected = state.kind === 'connected';
  const pending = state.busy;
  const keysOnly = !!stockMapping || !!state.tuning || !!state.info?.capabilities.keysOnly;
  renderNavigation(tune.locked);
  if (!availablePage(state.page))
    state.page = landing(workbenchGroup(state.page)) || landing('performance') || 'mapping';
  const badge = $('statusBadge');
  badge.className = 'status-badge' + (connected ? ' connected' : '');
  badge.querySelector('span').textContent = state.kind === 'connecting' ? 'Connecting…' : connected ? 'Connected' : 'Disconnected';
  $('connectButton').classList.toggle('button-accent', !connected);
  $('connectButton').classList.toggle('button-outline', connected);
  const identifying = state.kind === 'connecting';
  $('connectButton').textContent = connected ? 'Disconnect' :
    identifying && state.requestedModel === CLASSIC ? 'Identifying…' : 'Connect Controller';
  $('legendConnect').textContent = identifying && state.requestedModel === LEGEND ? 'Identifying…' : 'Connect Controller';
  $('connectedModel').hidden = !connected;
  $('connectedModel').textContent = MODEL_NAMES[activeModel()];
  $('exportButton').disabled = keysOnly || !state.settings || pending;
  $('importButton').disabled = keysOnly || !editable();
  $('reloadButton').disabled = !connected || pending || settingsSync.pending;
  $('retryMapping').hidden = !instantMapping();
  $('retryMapping').disabled = pending;
  document.querySelector('.config-tools').hidden = keysOnly;
  $('saveState').textContent = pending ? 'Working…' : !connected ? '' : !state.known ? 'Please reload' :
    dirty() ? 'Syncing…' : state.appliedAt ? 'Applied' : 'Synced';
  $('draftIndicator').classList.toggle('dirty', dirty());
  $('draftTitle').textContent = !connected ? 'Connect a controller first' :
    pending ? 'Working…' : !state.known ? 'Please reload' : dirty() ? 'Syncing…' : 'Synced';
  const deviceLabel = MODEL_NAMES[activeModel()];
  $('deviceName').textContent = appearance.nickname ? `${appearance.nickname} · ${deviceLabel}` : deviceLabel;
  const suffix = tune.centerT2 ? (isBetaFirmware() ? ' Beta' : '') : (tune.firmwareSuffix || '');
  const rawVersion = state.tuning ? (tune.displayVersion || tune.firmwareLabel()) : '';
  const shownVersion = activeModel() === CLASSIC && rawVersion === '0.4' && !tune.supportsAxisFlip ? '0.4 (Original)' : rawVersion;
  const version = state.tuning ? shownVersion + suffix : state.info?.rightVersion || '—';
  $('firmwareValue').textContent = version;
  const firmware = $('connectedFirmware');
  firmware.hidden = !connected;
  firmware.textContent = !connected ? '' : state.tuning || (keysOnly && version.startsWith('0.')) ? FIRMWARE_NAME + ' ' + version :
    version.startsWith('1.') ? 'Factory ' + version : 'Unknown firmware';
  $('modeValue').textContent = state.info ? 'Slot ' + (Number(state.info.mode) + 1) : '—';
  for (const id of ['stickInner', 'stickOuter', 'vibrationLeft', 'vibrationRight']) {
    $(id).disabled = !canAdjust();
    $(`${id}Number`).disabled = !canAdjust();
  }
  $('syncSticks').disabled = !editable();
  renderPerformance();
  renderOversampling();
  renderAntiJitter();
  renderProcessingProfile();
  renderMappings();
  renderFields();
  renderPage();
  advanced?.render();
  personal?.render();
  calibration?.render();
}

function renderOversampling() {
  const available = state.kind === 'connected' && !state.tuning && state.info?.vendorId !== 0x054c;
  $('oversamplingToggle').checked = !!oversampling.enabled;
  $('oversamplingToggle').disabled = !available || !oversampling.known || state.busy;
  $('readOversamplingButton').disabled = !available || state.busy;
  $('oversamplingStatus').textContent = !available ? 'Not supported in this mode' :
    !oversampling.known ? 'Read current status first.' : oversampling.changed ? 'Syncing…' :
    antiJitter.known && (antiJitter.flags & 1) ? 'Anti-jitter is ON — sticks fixed at 8 samples.' :
    oversampling.enabled ? 'Enabled' : 'Disabled';
}

function renderProcessingProfile() {
  if (!$('processingProfileCard')) return;
  const available = state.kind === 'connected' && !state.tuning && state.info?.vendorId !== 0x054c;
  const confirmed = $('unifiedFirmwareConfirm').checked;
  const enabled = available && confirmed && !state.busy;
  $('unifiedFirmwareConfirm').disabled = state.kind !== 'connected' || state.busy;
  for (const button of document.querySelectorAll('[data-processing-profile]')) {
    const id = button.dataset.processingProfile;
    button.disabled = !enabled || !processingProfile.known;
    button.classList.toggle('selected', processingProfile.selected === id);
    button.setAttribute('aria-pressed', String(processingProfile.selected === id));
  }
  $('readProcessingProfileButton').disabled = !enabled;
  $('processingProfileCurrent').textContent = !available ? 'Not supported in this controller mode'
    : !confirmed ? 'Confirm firmware version to read'
    : !processingProfile.known ? 'Not read yet'
    : `${state.kind === 'connected' ? `Slot ${Number(state.info.mode) + 1} · ` : ''}${processingProfile.current === 'OFFICIAL' ? 'Factory Feel' : `Grade ${processingProfile.current}`}${processingProfile.changed ? ` · Selected ${processingProfile.selected === 'OFFICIAL' ? 'Factory Feel' : `Grade ${processingProfile.selected}`}` : ''}`;
  const detail = $('processingProfileDetail');
  const key = processingProfile.selected || processingProfile.current;
  const samples = { A:8, B:6, C:4, D:3, E:2, F:1 };
  detail.hidden = !processingProfile.known;
  detail.querySelector('strong').textContent = key === 'OFFICIAL'
    ? processingProfile.changed ? 'Factory Feel selected — applying…' : 'Restored to Factory Feel.'
    : antiJitter.known && (antiJitter.flags & 1) ? 'Anti-jitter is ON — fixed 8 samples.'
    : !antiJitter.known || !oversampling.known ? 'Read oversampling and anti-jitter status to inspect details.'
    : oversampling.flags & 0x10 ? samples[key] + ' samples per reading.' : 'Current grade mainly affects large deflections.';
  $('processingProfileStatus').textContent = !available ? 'Not supported in this mode' :
    !confirmed ? 'Confirm firmware version.' : !processingProfile.known ? 'Read current grade first.' :
    processingProfile.changed ? 'Syncing…' : key === 'OFFICIAL' ? 'Using Factory Feel.' : 'Synced';
}

function renderAntiJitter() {
  const available = state.kind === 'connected' && !state.tuning && state.info?.vendorId !== 0x054c;
  const confirmed = $('antiJitterFirmwareConfirm').checked;
  const enabled = available && confirmed && !state.busy;
  $('antiJitterFirmwareConfirm').disabled = state.kind !== 'connected' || !available || state.busy;
  $('antiJitterToggle').checked = !!antiJitter.enabled;
  $('antiJitterToggle').disabled = !enabled || !antiJitter.known;
  $('readAntiJitterButton').disabled = !enabled;
  $('antiJitterStatus').textContent = !available ? 'Not supported in this mode' :
    !confirmed ? 'Confirm anti-jitter firmware support.' : !antiJitter.known ? 'Read current status first.' :
    antiJitter.changed ? 'Syncing…' : antiJitter.enabled ? 'Anti-jitter ON' : 'Anti-jitter OFF';
}

function syncFunctionFlags(flags) {
  for (const [value, bit] of [[oversampling, 0x10], [antiJitter, 0x01]]) {
    if (!value.known) continue;
    const current = !!(flags & bit);
    value.enabled = value.changed ? value.enabled : current;
    value.flags = flags;
    value.changed = value.enabled !== current;
  }
  if (processingProfile.known) {
    const code = (flags >>> 5) & 7;
    const found = Object.values(U2_PROCESSING_PROFILES).find(profile => profile.code === code);
    const current = found?.id || 'F';
    const selected = processingProfile.changed ? processingProfile.selected : current;
    processingProfile = { known: true, flags, current, selected, changed: selected !== current };
  }
}

async function readProcessingProfile() {
  if (state.busy || state.kind !== 'connected' || !$('unifiedFirmwareConfirm').checked) return;
  const epoch = state.epoch; state.busy = true; render();
  try {
    const value = await client.readProcessingProfile();
    if (epoch !== state.epoch) return;
    processingProfile = { known: true, flags: value.flags, current: value.profile, selected: value.profile, changed: false };
    syncFunctionFlags(value.flags);
    showToast(`Read current grade: ${value.profile === 'OFFICIAL' ? 'Factory Feel' : `Grade ${value.profile}`}.`);
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Failed to Read Stick Feel', error.message); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

async function applyProcessingProfile() {
  if (!processingProfile.known || !processingProfile.changed || state.busy) return;
  if (state.kind !== 'connected' || !$('unifiedFirmwareConfirm').checked) return;
  if (!guardWrite()) return;
  const epoch = state.epoch, selected = processingProfile.selected; state.busy = true; render();
  try {
    const actual = await client.writeProcessingProfile(selected, processingProfile.flags);
    if (epoch !== state.epoch) return;
    processingProfile = { known: true, flags: actual.flags, current: actual.profile, selected: actual.profile, changed: false };
    syncFunctionFlags(actual.flags);
    const label = selected === 'OFFICIAL' ? 'Factory Feel' : `Grade ${selected}`;
    showToast(`Applied "${label}" and verified device state.`);
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Apply Unconfirmed', `${error.message} Please reload current status.`); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

async function readOversampling() {
  if (state.busy || state.kind !== 'connected') return;
  const epoch = state.epoch; state.busy = true; render();
  try {
    const value = await client.readOversampling();
    if (epoch !== state.epoch) return;
    oversampling = { known: true, flags: value.flags, enabled: value.enabled, changed: false };
    syncFunctionFlags(value.flags);
    showToast('Oversampling status read.');
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Failed to Read Oversampling', error.message); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

async function applyOversampling() {
  if (!oversampling.known || !oversampling.changed || state.busy) return;
  if (!guardWrite()) return;
  const epoch = state.epoch, enabled = oversampling.enabled; state.busy = true; render();
  try {
    const actual = await client.writeOversampling(enabled, oversampling.flags);
    if (epoch !== state.epoch) return;
    oversampling = { known: true, flags: actual.flags, enabled: actual.enabled, changed: false };
    syncFunctionFlags(actual.flags);
    showToast('Oversampling updated and verified.');
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Apply Unconfirmed', `${error.message} Please reload stick feel settings.`); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

async function readAntiJitter() {
  if (state.busy || state.kind !== 'connected' || !$('antiJitterFirmwareConfirm').checked) return;
  const epoch = state.epoch; state.busy = true; render();
  try {
    const value = await client.readAntiJitter();
    if (epoch !== state.epoch) return;
    antiJitter = { known: true, flags: value.flags, enabled: value.enabled, changed: false };
    syncFunctionFlags(value.flags);
    showToast('Anti-jitter status read for current slot.');
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Failed to Read Anti-Jitter', error.message); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

async function applyAntiJitter() {
  if (!antiJitter.known || !antiJitter.changed || state.busy) return;
  if (state.kind !== 'connected' || !$('antiJitterFirmwareConfirm').checked) return;
  if (!guardWrite()) return;
  const epoch = state.epoch, enabled = antiJitter.enabled; state.busy = true; render();
  try {
    const actual = await client.writeAntiJitter(enabled, antiJitter.flags);
    if (epoch !== state.epoch) return;
    antiJitter = { known: true, flags: actual.flags, enabled: actual.enabled, changed: false };
    syncFunctionFlags(actual.flags);
    showToast('Anti-jitter updated and verified.');
  } catch (error) {
    if (epoch === state.epoch) { clearFunctionControls(); showError('Anti-Jitter Unconfirmed', `${error.message} Please reload stick feel settings.`); }
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

function outputLabel(type, key) {
  if (key === 0) return 'None';
  const table = type === 1 ? GAMEPAD_OUTPUTS : type === 2 ? KEYBOARD_OUTPUTS : {};
  return table[key] || `0x${key.toString(16).toUpperCase().padStart(2, '0')}`;
}
function preservedMappingLabel(value) {
  if (value.type === 3) return `Existing Macro (${value.firstKey}/${value.secondKey}, preserved)`;
  if (value.type === 1 || value.type === 2) {
    return `${value.type === 2 ? 'Key ' : ''}${outputLabel(value.type, value.firstKey)}${value.secondKey ? ' + ' + outputLabel(value.type, value.secondKey) : ''}`;
  }
  return `Unknown type ${value.type}: ${value.firstKey}/${value.secondKey} (preserved)`;
}
function initializeMappings() {
  const groups = [
    ['top', 'Bumpers, Triggers, and Menu', [9, 15, 11, 12, 16, 10]],
    ['left', 'D-Pad & Left Stick', [1, 4, 2, 3, 13]],
    ['right', 'Face Buttons & Right Stick', [8, 6, 7, 5, 14]]
  ];
  // Centers on the 810 × 550 front view. Triggers and rear keys use the labels.
  const positions = {
    1: [160, 92], 2: [201, 132], 3: [160, 174], 4: [118, 132],
    5: [649, 184], 6: [700, 135], 7: [599, 135], 8: [649, 86],
    9: [187, 29], 10: [624, 29], 11: [309, 95], 12: [500, 95],
    13: [276, 219], 14: [535, 219]
  };
  const pad = $('mappingList').querySelector('.binding-pad');
  for (const [area, name, ids] of groups) {
    const section = document.createElement('section');
    section.className = 'binding-' + area;
    section.setAttribute('aria-label', name);
    for (const id of ids) {
      const input = mappingInputs.find(item => item.id === id);
      const button = document.createElement('button');
      button.id = 'mapping-' + id;
      button.dataset.mapping = id;
      button.className = 'binding-key';
      const key = document.createElement('strong');
      key.dataset.code = input.output;
      key.textContent = input.key;
      const arrow = document.createElement('span');
      arrow.textContent = '→';
      arrow.setAttribute('aria-hidden', 'true');
      button.append(key, arrow, document.createElement('b'));
      button.onclick = () => selectMapping(id);
      section.append(button);
      if (positions[id]) {
        const [x, y] = positions[id];
        const spot = document.createElement('button');
        spot.id = 'padKey-' + id;
        spot.className = 'pad-key';
        spot.tabIndex = -1;
        spot.style.left = x / 810 * 100 + '%';
        spot.style.top = y / 550 * 100 + '%';
        spot.onclick = () => button.click();
        pad.append(spot);
      }
    }
    $('mappingList').append(section);
  }
  renderPicker = mountOutputPicker($('mappingPicker'), $('mappingTools'), code => {
    changeMappings({ [selectedKey]: gamepadKey(code) });
  });
  $('mappingMore').onclick = () => openMappingEditor(selectedKey);
  $('mappingKeyboard').onclick = () => {
    const id = selectedKey;
    const current = state.settings?.mappings?.[id];
    if (!editable() || !current || !keyboardEnabled()) return;
    const epoch = state.epoch;
    pickKeyboard({
      source: mappingInputs.find(input => input.id === id).key,
      firstKey: current.type === 2 ? current.firstKey : 0,
      secondKey: current.type === 2 ? current.secondKey : 0,
      allowPair: true,
      saveLabel: instantMapping() ? 'Save to Controller' : 'OK',
      onSave(firstKey, secondKey) {
        if (epoch === state.epoch && keyboardEnabled())
          changeMappings({ [id]: { type: 2, secondKey, firstKey } });
      }
    });
  };
  $('resetMappingKey').onclick = () => changeMappings({ [selectedKey]: defaultMappings()[selectedKey] });
}

function mappingLabel(value) {
  if (!value) return '—';
  if (value.type === 3) return 'Macro';
  if (value.type === 1 && !value.firstKey && !value.secondKey) return 'Disabled';
  return preservedMappingLabel(value);
}

function selectMapping(id) {
  editingExtra = id === null;
  if (!editingExtra) selectedKey = id;
  renderMappings();
  advanced.render();
  buttonTest.clearRecent();
  if (matchMedia('(max-width: 920px)').matches) {
    const target = $(editingExtra ? 'advancedExtras' : 'normalTarget');
    target.scrollIntoView({ block: 'nearest' });
  }
}

function renderMappings() {
  $('normalTarget').hidden = editingExtra;
  $('advancedExtras').hidden = !editingExtra;
  const mappings = state.settings?.mappings;
  const count = Object.keys(mappings || {}).length;
  const defaults = defaultMappings();
  const current = mappings?.[selectedKey];
  const active = editable() && !!current;
  const mode = state.info?.mode;
  if (editingMapping !== null) {
    $('mappingFirst').disabled = $('mappingSecond').disabled = $('mappingEditorOriginal').disabled = !editable();
    $('mappingCurrent').textContent = 'Current: ' + mappingLabel(mappings?.[editingMapping]);
    if (!state.known && !state.busy) closeMappingEditor();
  }
  $('mappingMode').textContent = mode == null ? 'Button Mapping' : 'Slot ' + (mode + 1);
  $('mappingCount').textContent = state.known ? count + ' / 16' : '';
  const status = $('mappingStatus');
  status.classList.toggle('binding-error', state.kind === 'connected' && !state.busy && !state.known);
  status.textContent = advanced?.isBusy() ? '' : state.busy ? (dirty() ? 'Saving…' : 'Reading…') :
    state.kind !== 'connected' ? 'Connect a controller first' : !state.known ? 'Please reload' : state.appliedAt ? 'Saved to controller' : 'Changes auto-save';
  for (const input of mappingInputs) {
    const value = mappings?.[input.id];
    const button = $('mapping-' + input.id);
    const output = mappingLabel(value);
    button.lastElementChild.textContent = output;
    button.setAttribute('aria-pressed', String(!editingExtra && input.id === selectedKey));
    button.setAttribute('aria-label', input.label + ', current output ' + output);
    button.title = input.label + ' → ' + output;
    button.disabled = !editable() || !value;
    const spot = $('padKey-' + input.id);
    if (spot) {
      spot.disabled = button.disabled;
      spot.title = button.title;
      spot.setAttribute('aria-label', button.title);
      spot.setAttribute('aria-pressed', button.getAttribute('aria-pressed'));
    }
    const original = value && equal(value, defaults[input.id]);
    button.classList.toggle('remapped', !!value && !original);
    button.classList.toggle('original', !!original);
  }
  const input = mappingInputs.find(item => item.id === selectedKey);
  $('mappingCurrentKey').textContent = input.key + ' Output';
  $('mappingPreview').textContent = input.key + '  →  ' + mappingLabel(current);
  $('resetMappingKey').disabled = !active || equal(current, defaults[selectedKey]);
  $('mappingMore').disabled = !active;
  $('mappingMore').setAttribute('aria-pressed', String(current?.type === 1 && !!current.secondKey));
  $('mappingKeyboard').disabled = !active || !keyboardEnabled();
  $('mappingKeyboard').setAttribute('aria-pressed', String(current?.type === 2));
  $('keyboardUpgrade').hidden = !current || keyboardEnabled();
  const output = current?.type === 1 ? current : null;
  renderPicker(output?.firstKey, active, output?.secondKey || null);
  $('swapABButton').disabled = !editable() || !mappings?.[5] || !mappings?.[6];
  $('swapXYButton').disabled = !editable() || !mappings?.[7] || !mappings?.[8];
  $('restoreMappingsButton').textContent = 'Undo Button Edit';
  $('restoreMappingsButton').disabled = !editable() || !previousMappings;
  $('mappingNote').textContent = state.known && count < 16 ? 'Some buttons were not read. Please reload.' : '';
}

function changeMappings(changes, undo = false) {
  if (!editable()) return;
  const mappings = state.settings?.mappings;
  const ids = Object.keys(changes).filter(id => !equal(mappings?.[id], changes[id]));
  if (!ids.length || ids.some(id => !mappings?.[id])) {
    renderMappings();
    return;
  }
  if (!guardWrite()) {
    renderMappings();
    return;
  }
  const reversible = ids.every(id => isSupportedMapping(mappings[id]) &&
    (mappings[id].type === 1 || (keyboardEnabled() && mappings[id].firstKey)));
  if (!reversible && !confirmDestructive('This change overwrites an existing special binding and cannot be undone. Replace it?')) {
    renderMappings();
    return;
  }
  const previous = Object.fromEntries(ids.map(id => [id, mappings[id]]));
  buttonTest.clearRecent();
  Object.assign(mappings, changes);
  previousMappings = reversible && !undo ? previous : null;
  editedSettings(0);
}

function fillMappingEditor(first, second) {
  for (const [id, selected] of [['mappingFirst', first], ['mappingSecond', second]]) {
    const select = $(id);
    const entries = Object.entries(GAMEPAD_OUTPUTS);
    select.replaceChildren(...entries.map(([value, label]) => {
      const option = document.createElement('option'); option.value = value; option.textContent = label; return option;
    }));
    select.value = String(selected);
  }
}

function openMappingEditor(id) {
  const value = state.settings?.mappings?.[id];
  if (!editable() || !value) return;
  editingMapping = id; mappingDialogEpoch = state.epoch;
  $('mappingFirst').disabled = $('mappingSecond').disabled = $('mappingEditorOriginal').disabled = false;
  $('mappingDialogTitle').textContent = mappingInputs.find(input => input.id === id).label + ' · Dual-Key Combo';
  $('mappingCurrent').textContent = `Current: ${preservedMappingLabel(value)}`;
  const gamepad = value.type === 1 && isSupportedMapping(value) ? value : defaultMappings()[id];
  fillMappingEditor(gamepad.firstKey, gamepad.secondKey);
  $('mappingEditorMessage').textContent = 'Changes auto-sync when unlocked. Click Done to close.';
  $('mappingDialog').hidden = false;
  document.querySelector('.app-shell').inert = true;
  $('mappingFirst').focus();
}

function closeMappingEditor() {
  const source = editingMapping;
  $('mappingDialog').hidden = true;
  document.querySelector('.app-shell').inert = false;
  editingMapping = null;
  if (source) $('mappingMore').focus();
}

function saveMappingEditor() {
  if (!editable() || mappingDialogEpoch !== state.epoch || !state.settings?.mappings?.[editingMapping]) {
    closeMappingEditor(); return;
  }
  const value = { type: 1, secondKey: Number($('mappingSecond').value), firstKey: Number($('mappingFirst').value) };
  if (!isSupportedMapping(value)) {
    $('mappingEditorMessage').textContent = 'Choose outputs from the list. To disable, set both to None.'; return;
  }
  const id = editingMapping;
  changeMappings({ [id]: value });
  const actual = state.settings.mappings[id];
  fillMappingEditor(actual.firstKey, actual.secondKey);
  $('mappingEditorMessage').textContent = 'Changes auto-sync when unlocked. Click Done to close.';
}

function swapMappings(first, second) {
  const defaults = defaultMappings();
  const mappings = state.settings?.mappings;
  if (!mappings?.[first] || !mappings[second]) return;
  const swapped = equal(mappings[first], defaults[second]) && equal(mappings[second], defaults[first]);
  changeMappings({
    [first]: defaults[swapped ? first : second],
    [second]: defaults[swapped ? second : first]
  });
}

function renderPerformance() {
  const values = state.settings?.performance;
  const rateEnabled = editable() && values?.usbRate !== null && values?.usbRate !== undefined;
  const stepEnabled = canAdjust() && values?.stickStep !== null && values?.stickStep !== undefined
    && state.info?.capabilities?.stickStep !== false;
  const supported = allowedRates();
  $('rateSummary').textContent = values?.usbRate !== null && values?.usbRate !== undefined ? rateLabel(values.usbRate) : '—';
  $('stepSummary').textContent = values?.stickStep !== null && values?.stickStep !== undefined ? `lvl ${values.stickStep}` : '—';
  $('rateAvailability').textContent = !state.settings ? 'Read after connecting' : !values ? 'Not read' : 'Device value';
  $('unknownRate').hidden = !values || values.usbRate === null || supported.includes(values.usbRate);
  $('unknownRate').textContent = values ? `Current polling rate ${rateLabel(values.usbRate)} is not confirmed writable. Existing value preserved.` : '';
  for (const button of document.querySelectorAll('[data-rate]')) {
    const code = Number(button.dataset.rate);
    const confirmed = supported.includes(code);
    button.disabled = !rateEnabled || !confirmed;
    button.classList.toggle('selected', !!values && values.usbRate === code);
    button.setAttribute('aria-pressed', String(!!values && values.usbRate === code));
    button.title = confirmed ? `Select ${rateLabel(code)}` : 'Not confirmed supported for this model';
    button.querySelector('span').textContent = 'Hz';
  }
  $('stickStep').disabled = !stepEnabled;
  $('stickStepNumber').disabled = !stepEnabled;
  $('stickStep').value = values?.stickStep || 1;
  if (numberEdit?.id !== 'stickStep') $('stickStepNumber').value = values?.stickStep || 1;
  $('stickStep').style.setProperty('--progress', `${((values?.stickStep || 1) - 1) / 254 * 100}%`);
  $('performanceNote').textContent = state.info?.capabilities.stickStep === false
    ? 'Step cannot be adjusted in DS4 mode.' : '';
}

function renderTravel() {
  const direct = instantMapping();
  const zone = (direct ? triggerZones : state.settings?.trigger)?.[state.trigger];
  const disabled = direct ? !zone || (state.busy && !travelSync.busy) : !canAdjust();
  $('triggerRange').hidden = !zone;
  $('triggerPage').classList.toggle('travel-unavailable', direct && !zone);
  $('triggerActions').hidden = !direct;
  $('triggerReload').disabled = state.busy || travelSync.pending;
  $('syncTriggers').disabled = disabled;
  for (const button of document.querySelectorAll('[data-trigger]')) button.disabled = direct && disabled;
  for (const [id, value] of [['triggerInner', zone?.inner ?? 0], ['triggerOuter', zone ? 100 - zone.outer : 0]]) {
    $(id).disabled = $(id + 'Number').disabled = disabled;
    $(id).value = value;
    if (numberEdit?.id !== id) $(id + 'Number').value = value;
    $(id).style.setProperty('--progress', value + '%');
  }
  showTravelRange();
}

function showTravelRange() {
  const start = $('triggerInner').valueAsNumber;
  const full = 100 - $('triggerOuter').valueAsNumber;
  const activation = start ? 'Starts responding past ' + start + '%' : 'Instant light touch';
  $('triggerRange').textContent = start >= full ? 'Leave valid travel range for the trigger' :
    activation + ', full output at ' + full + '%';
}

async function syncTravel(request) {
  if (state.busy || state.kind !== 'connected' || state.page !== 'trigger' || !instantMapping()) return;
  if (request && !guardWrite()) { renderTravel(); return; }
  const epoch = state.epoch;
  const status = $('triggerStatus');
  status.classList.remove('failed');
  status.textContent = request ? 'Saving…' : 'Reading…';
  $('triggerReload').hidden = false;
  if (!request) { $('syncTriggers').checked = false; verifiedTravel = null; travelSync.reset(); }
  triggerZones = request || null;
  state.busy = true;
  renderNavigation(tune.locked);
  renderTravel();
  try {
    const actual = await withButtons(() => client.triggerZones(request));
    if (epoch !== state.epoch) return;
    verifiedTravel = actual;
    if (!travelSync.pending) triggerZones = actual;
    status.textContent = travelSync.pending ? 'Syncing…' : request ? 'Saved to controller' : 'Changes auto-save';
  } catch (error) {
    if (epoch !== state.epoch) return;
    triggerZones = verifiedTravel = null; travelSync.reset();
    $('syncTriggers').checked = false;
    const unsupported = client.info?.capabilities.triggerZones === false;
    $('triggerReload').hidden = unsupported;
    let message = error?.message;
    if (!message || message.toLowerCase().includes('button')) message = 'Trigger settings unconfirmed. Please reload.';
    if (unsupported) message = 'Update to Galaxy Firmware 0.28 to adjust trigger deadzones.';
    status.textContent = message;
    status.classList.add('failed');
  } finally {
    if (epoch === state.epoch) {
      state.busy = false;
      renderNavigation(tune.locked);
      renderTravel();
    }
  }
}

function saveTravel() {
  if ((state.busy && !travelSync.busy) || !triggerZones) return;
  const inner = $('triggerInnerNumber').valueAsNumber;
  const outer = $('triggerOuterNumber').valueAsNumber;
  if (![inner, outer].every(value => Number.isInteger(value) && value >= 0) || inner + outer >= 100) {
    renderTravel();
    showToast('Enter whole numbers whose Start + End deadzones total less than 100%.');
    return;
  }
  const travel = { inner, outer: 100 - outer };
  const requested = { ...triggerZones, [state.trigger]: travel };
  if ($('syncTriggers').checked) requested[state.trigger === 'left' ? 'right' : 'left'] = travel;
  if (!equal(requested, triggerZones)) {
    triggerZones = requested;
    $('triggerStatus').textContent = 'Syncing…';
    travelSync.schedule(65);
    renderTravel();
  }
}

function renderFields() {
  renderTravel();
  const values = state.settings?.stick ? {
    stickInner: state.settings.stick[state.stick].inner,
    stickOuter: state.settings.stick[state.stick].outer,
    vibrationLeft: state.settings.vibration?.left || 0,
    vibrationRight: state.settings.vibration?.right || 0
  } : { stickInner: 0, stickOuter: 0, vibrationLeft: 0, vibrationRight: 0 };
  for (const [id, value] of Object.entries(values)) {
    $(id).value = value;
    if (numberEdit?.id !== id) $(`${id}Number`).value = value;
    $(id).style.setProperty('--progress', `${value / Number($(id).max) * 100}%`);
  }
}

function renderPage() {
  document.body.dataset.studioPage = state.page;
  const tuningPage = tunePages.has(state.page);
  const mappingPage = state.page === 'mapping';
  const advancedPage = !!legendLink || !!stockMapping || ((mappingPage || state.page === 'trigger') && instantMapping()) || tuningPage || ['lighting', 'shortcut', 'curves', 'personal', 'buttonTest', 'triggerCalibration', 'outerTest', 'shareCodes'].includes(state.page);
  syncTriggerCalibration();
  if (tuningPage) {
    tune.select(tunePages.get(state.page));
    tune.setFeelLayer?.(state.page === 'u2Shift' ? 'shift' : 'base');
  }
  document.querySelector('.workspace').classList.toggle('advanced-workspace', advancedPage || mappingPage);
  document.querySelector('.device-column').hidden = advancedPage || mappingPage;
  document.querySelector('.apply-card').hidden = advancedPage;
  document.querySelector('.heading-tools').hidden = advancedPage;
  for (const nav of document.querySelectorAll('[data-page]')) {
    const active = nav.dataset.page === state.page;
    nav.classList.toggle('active', active);
    if (active) nav.setAttribute('aria-current', 'page'); else nav.removeAttribute('aria-current');
  }
  const activeGroup = workbenchGroup(state.page);
  for (const tab of document.querySelectorAll('[data-workbench-page]')) {
    const active = tab.dataset.workbenchPage === activeGroup;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-current', active ? 'page' : 'false');
  }
  for (const group of document.querySelectorAll('[data-subnav-group]')) {
    group.hidden = group.dataset.subnavGroup !== activeGroup;
  }
  const panelName = tuningPage ? 'u2Tune' : state.page;
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== panelName;
  const title = pageTitles[state.page];
  document.querySelector('.page-heading').hidden = !title || (mappingPage && instantMapping());
  $('pageTitle').textContent = title || '';
  const visibleNav = document.querySelectorAll('[data-subnav-group]:not([hidden]) button:not([hidden])');
  document.querySelector('.workbench-subnav').hidden = visibleNav.length < 2;
  for (const kind of ['stick', 'trigger']) {
    for (const button of document.querySelectorAll(`[data-${kind}]`)) {
      const active = button.dataset[kind] === state[kind];
      button.classList.toggle('selected', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  buttonTest.setPage(state.page);
  outerTest.show(state.page === 'outerTest', state.epoch);
  if (showingInput() && buttonFrame === null) {
    buttonFrame = requestAnimationFrame(renderButtonTest);
  } else if (!showingInput() && buttonFrame !== null) {
    cancelAnimationFrame(buttonFrame);
    buttonFrame = null;
  }
}

function updateField(id, text, fromNumber = false) {
  if (id.startsWith('trigger') && instantMapping()) {
    if (fromNumber) { $(id + 'Number').value = text; saveTravel(); }
    else {
      $(id + 'Number').value = text;
      $(id).style.setProperty('--progress', text + '%');
      showTravelRange();
      saveTravel();
    }
    return;
  }
  if (!canAdjust()) return;
  const value = Number(text);
  if (String(text).trim() === '' || !Number.isInteger(value) || value < 0 || value > Number($(id).max)) {
    if (fromNumber) { renderFields(); showToast('Enter a whole number within the valid range.'); }
    return;
  }
  const draft = clone(state.settings);
  if (id.startsWith('stick') || id.startsWith('trigger')) {
    const group = id.startsWith('stick') ? 'stick' : 'trigger';
    const field = id.endsWith('Inner') ? 'inner' : 'outer';
    const side = state[group];
    draft[group][side][field] = id === 'triggerOuter' ? 100 - value : value;
    if (group === 'trigger' && draft.trigger[side].inner >= draft.trigger[side].outer) {
      renderTravel();
      showToast('Start + End deadzones must total less than 100%.');
      return;
    }
    if ($(group === 'stick' ? 'syncSticks' : 'syncTriggers').checked) {
      const other = side === 'left' ? 'right' : 'left';
      draft[group][other] = clone(draft[group][side]);
    }
  } else {
    if (!draft.vibration) return;
    draft.vibration[id.endsWith('Left') ? 'left' : 'right'] = value;
  }
  if (equal(state.settings, draft)) return;
  state.settings = draft;
  editedSettings(fromNumber ? 0 : 75);
}

// CE40U and ZDU share USB IDs. Windows also caches the product name across flashes.
async function boardModel(device) {
  if (!hasButtonReport(device)) return CLASSIC;
  if (device.opened) throw Error('Close other controller utilities first.');
  try {
    await device.open();
    const report = await transfer(() => readFirmwareReport(device));
    if (!report) throw Error('Could not verify controller model. Please reconnect.');
    if (legendFirmwareVersion(report)) return LEGEND;
    const version = report.getUint8(61);
    if (version === 0 || keyboardVersion(version)) return CLASSIC;
    throw Error('Unrecognized controller model. Please verify firmware.');
  } finally {
    if (device.opened) await device.close();
  }
}

async function openLegend(device, epoch) {
  const {mountLegend, checkedLink} = await import('./legend-workspace.js?v=46');
  if (epoch !== state.epoch) return;
  legend ??= mountLegend(classicRoot.cloneNode(false), tuneOptions, () => state.page);
  const link = await checkedLink(device);
  if (epoch !== state.epoch) return link.close();
  legendLink = link;
  link.enable();
  tune = legend.tune;
  classicRoot.replaceWith(legend.root);
  const version = await tune.open(link);
  if (epoch !== state.epoch) return;
  Object.assign(state, {kind:'connected', busy:false, tuning:version, page:'tuneCalibration', calibrationGate:true});
  await updates?.enforce(LEGEND, version);
  buttonTest.reset(legend.testLayout);
}

async function connectOrDisconnect(event, authorizedDevice, requestedModel = CLASSIC) {
  if (state.busy || tune.locked || tune.saving) return;
  dismissError();
  if (state.kind === 'connected') {
    if (tune.unsavedChanges && !confirm('You still have unsaved changes. Disconnect anyway?')) return;
    const connectedEpoch = state.epoch;
    await finishPage();
    if (connectedEpoch !== state.epoch || state.busy || tune.locked || tune.saving) return;
    state.epoch += 1;
    state.busy = true; render();
    if (stockMapping) await stockMapping.close();
    try { await client.disconnect(); } catch (error) { console.debug(error); }
    await tune.stop();
    setOffline(); return;
  }
  const epoch = ++state.epoch;
  state.requestedModel = requestedModel;
  offlineTools = false;
  clearFunctionControls();
  $('antiJitterFirmwareConfirm').checked = false;
  Object.assign(state, { kind: 'connecting', busy: true, known: false, settings: null, baseline: null, info: null, appliedAt: null,
    calibrationGate: true });
  $('syncSticks').checked = false; $('syncTriggers').checked = false;
  render();
  try {
    const devices = authorizedDevice ? [authorizedDevice] : await client.requestDevices();
    if (epoch !== state.epoch) return;
    if (!devices.length) {
      setOffline();
      connectionHint.textContent = requestedModel === LEGEND
        ? 'Using factory Ultimate Legend firmware? Use Official Updater ↗ for official instructions.' : defaultHint;
      connectionHint.hidden = false;
      return;
    }
    const boards = devices.filter(isBoard);
    if (boards.length > 1) throw Error('Connect only one controller and try again.');
    const device = boards[0];
    const info = device ? null : await client.connect(devices, { detectLegend: true });
    const model = device ? await boardModel(device) : info.factoryModel || CLASSIC;
    if (epoch !== state.epoch) return;
    if (requestedModel && model !== requestedModel)
      throw Error('Please use Connect Controller under "' + MODEL_NAMES[model] + '".');
    if (info?.factoryModel === LEGEND) {
      detectedLegend = info;
      setOffline();
      showError('Factory Ultimate Legend Firmware Detected',
        'You can click "Factory Button Mapping" under Ultimate Legend to remap buttons, combos, Turbo, and macros on stock firmware. Firmware flashing is disabled on this mirror — use Official Updater ↗ to visit https://ce40u.michong.vip/.');
      return info;
    }
    detectedLegend = null;
    if (model === LEGEND) return await openLegend(device, epoch);
    if (device) {
      const version = await tune.open(device);
      if (epoch !== state.epoch) return;
      state.tuning = version;
      state.kind = 'connected';
      state.busy = false;
      await updates?.enforce(CLASSIC, version);
      // Classic exposes both calibration methods inside the same stick panel.
      state.calibrationGate = false;
      if (['0.26','0.27','0.28','0.29','0.29.2','0.29.3','0.29.4','0.3'].includes(tune.firmwareLabel())) await refreshShortcut(true);
      if (autoStart && version >= 9 && state.page === 'u2Tune') state.page = 'tuneAuto';
      return;
    }
    // The install guide only needs the identity reply. Read mappings and settings
    // when the player chooses to keep using the original firmware.
    const localFactory = !updateKey && info.rightVersion.startsWith('1.');
    if (!info.capabilities.keysOnly && (updates || localFactory)) {
      Object.assign(state, { kind: 'connected', info, calibrationGate: false });
      if (localFactory) showLocalInstall();
      return;
    }
    const settings = validateSettings(await client.readSettings(), info.capabilities.keysOnly);
    if (info.capabilities.keysOnly && !['mapping', 'shortcut', 'buttonTest'].includes(state.page))
      state.page = 'mapping';
    if (epoch !== state.epoch) return;
    Object.assign(state, { kind: 'connected', busy: false, known: true, info, settings, baseline: clone(settings), calibrationGate: false });
    if (!instantMapping()) showToast('Controller connected.');
  } catch (error) {
    if (epoch !== state.epoch) return;
    if (legendLink) {
      await tune.stop();
      await legendLink?.close().catch(() => {});
    }
    try { await client.disconnect(); } catch (_) { /* Device may already be closed. */ }
    if (epoch !== state.epoch) return;
    setOffline();
    if (error?.name === 'NotFoundError') connectionHint.hidden = false;
    else {
      const hint = error instanceof DOMException ? 'Close other controller configurator tabs and reconnect.' : error?.message;
      showError('Connection Failed', hint || 'Please replug the controller and try again.');
    }
  } finally {
    if (epoch === state.epoch) {
      state.busy = false;
      render();
      if (state.page === 'mapping') await openMappings();
      if (state.page === 'trigger') await syncTravel();
    }
  }
}

// Button requests share the selected device. Suspend polling for the whole operation.
function withButtons(task) {
  if (!state.tuning) return task();
  return tune.withDevice(device => useController(device, task));
}

async function useController(device, task) {
  const epoch = state.epoch;
  if (!client.info) {
    const info = await client.connect([device], { tuningVersion: state.tuning });
    if (epoch !== state.epoch) throw new Error('Controller disconnected.');
    state.info = info;
  }
  return task();
}

function openMappings() {
  if (state.kind !== 'connected' || state.busy) return;
  if (state.known) return advanced.openExtras();
  if (state.tuning && !dirty()) return reread();
}

async function reread() {
  if (state.kind !== 'connected' || state.busy) return;
  const epoch = state.epoch;
  state.busy = true; render(); dismissError();
  try {
    const settings = await withButtons(() => client.readSettings());
    if (epoch !== state.epoch) return;
    const fresh = validateSettings(settings, state.info.capabilities.keysOnly);
    if (state.tuning && !fresh.mappings) throw new Error('Button settings were not read.');
    Object.assign(state, { settings: fresh, baseline: clone(fresh), known: true, appliedAt: null });
    previousMappings = null;
    if (!instantMapping()) showToast('Settings read.');
  } catch (error) {
    if (epoch !== state.epoch) return;
    state.known = false;
    if (instantMapping()) {
      previousMappings = null;
      state.settings = null;
      state.baseline = null;
    }
    const reason = error instanceof DOMException ? 'Please reconnect the controller.' : error?.message;
    showError(state.tuning ? 'Failed to Read Buttons' : 'Read Failed', reason || 'Check the connection and try again.');
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
  if (epoch === state.epoch && state.known && state.page === 'mapping') await advanced.openExtras();
}

async function apply() {
  if (!editable() || !dirty()) { render(); return; }
  if (!guardWrite()) return;
  dismissError();
  const epoch = state.epoch;
  const requested = clone(state.settings);
  state.busy = true; render();
  try {
    const settings = await withButtons(() => client.writeSettings(requested));
    if (epoch !== state.epoch) return;
    const actual = validateSettings(settings, state.info.capabilities.keysOnly);
    if (!equal(actual, requested)) throw new Error('Read-back config differs from draft. Some settings may have been written; please reload and verify.');
    state.baseline = clone(actual);
    if (!settingsSync.pending) state.settings = actual;
    state.known = true;
    state.appliedAt = Date.now();
  } catch (error) {
    if (epoch !== state.epoch) return;
    if (error?.readOnlyBlocked) return;
    state.known = false;
    if (instantMapping()) {
      previousMappings = null;
      state.settings = null;
      state.baseline = null;
    }
    settingsSync.reset();
    showError(instantMapping() ? 'Save Unconfirmed' : 'Apply Unconfirmed', error?.message || 'Please reload and verify.');
  } finally { if (epoch === state.epoch) { state.busy = false; render(); } }
}

function exportSettings() {
  if (!state.settings) return;
  const content = { format: 'ce40u-studio-draft', version: 3, source: 'device', exportedAt: new Date().toISOString(), device: state.info ? { name: state.info.name, version: state.info.version, rightVersion: state.info.rightVersion, mode: state.info.mode } : null, applied: state.kind === 'connected' && state.known && !dirty(), settings: clone(state.settings) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = `CE40U-Profile-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Exported current draft.');
}

function validateBasicDraft(source) {
  const imported = validateSettings(source);
  if ((imported.vibration === null) !== (state.settings.vibration === null)) throw new Error('Rumble capability does not match this controller model. Not loaded.');
  if ((imported.performance === null) !== (state.settings.performance === null)) throw new Error('Performance parameter range mismatch. Re-save from this device.');
  if (imported.performance && ['usbRate', 'stickStep'].some(key =>
    (imported.performance[key] === null) !== (state.settings.performance[key] === null))) throw new Error('Preset includes performance parameters not currently read.');
  if (imported.performance && !allowedRates().includes(imported.performance.usbRate)
    && imported.performance.usbRate !== state.settings.performance.usbRate) throw new Error('Preset contains an unknown USB polling rate.');
  if ((imported.mappings === null) !== (state.settings.mappings === null)) throw new Error('Button mapping scope mismatch.');
  if (imported.mappings) {
    if (!equal(Object.keys(imported.mappings).sort(), Object.keys(state.settings.mappings).sort())) throw new Error('Preset includes buttons not currently read.');
    for (const [id, value] of Object.entries(imported.mappings)) {
      if (!equal(value, state.settings.mappings[id]) && !isSupportedMapping(value)) throw new Error('Preset includes uneditable macros or unknown mappings.');
    }
  }
  return imported;
}

function loadPersonalDraft(settings, meta = {}) {
  if (!editable()) throw new Error('Connect a controller and read settings first.');
  const savedName = meta.device?.model || meta.device?.name || meta.model || '';
  const currentName = state.info?.name || '';
  const modelKey = value => {
    const text = String(value).toLowerCase();
    if (/ce40u[-_ ]?e|ce40u\s*\u7ade\u6280\u7248\s*e/i.test(text)) return 'ce40ue';
    if (/ce40u|\u81f4\u52a8/i.test(text)) return 'ce40u';
    return text.replace(/[^a-z0-9]/g, '');
  };
  if (state.kind === 'connected' && savedName && currentName && modelKey(savedName) !== modelKey(currentName)) {
    throw new Error('Preset model mismatch. Load on the matching controller model.');
  }
  const imported = validateBasicDraft(settings);
  state.settings = imported; editedSettings(0);
  return { loaded: true };
}

async function importSettings(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || !editable()) return;
  try {
    if (file.size > 128 * 1024) throw new Error('Config file is too large. Choose a JSON exported by this tool.');
    const epoch = state.epoch;
    const content = JSON.parse(await file.text());
    if (epoch !== state.epoch || !editable()) return;
    if (content.format !== 'ce40u-studio-draft' || ![1, 2, 3].includes(content.version)) throw new Error('Choose a config file exported by this tool.');
    const legacy = content.version < 3;
    const source = { ...content.settings };
    if (content.version === 1) source.performance = clone(state.settings.performance);
    if (legacy) source.mappings = clone(state.settings.mappings);
    const imported = validateSettings(source);
    if ((imported.vibration === null) !== (state.settings.vibration === null)) throw new Error('Rumble capability does not match this model. Not imported.');
    if ((imported.performance === null) !== (state.settings.performance === null)) throw new Error('Performance parameter capability mismatch. Not imported.');
    if (imported.performance && ['usbRate', 'stickStep'].some(key =>
      (imported.performance[key] === null) !== (state.settings.performance[key] === null))) {
      throw new Error('Polling rate or step scope does not match this device. Not imported.');
    }
    if (imported.performance && !allowedRates().includes(imported.performance.usbRate)
      && imported.performance.usbRate !== state.settings.performance.usbRate) throw new Error('Draft contains an unconfirmed USB polling rate. Not imported.');
    if ((imported.mappings === null) !== (state.settings.mappings === null)) throw new Error('Button mapping scope does not match this device. Not imported.');
    if (imported.mappings) {
      if (!equal(Object.keys(imported.mappings).sort(), Object.keys(state.settings.mappings).sort())) {
        throw new Error('Draft includes buttons not currently read. Not imported.');
      }
      for (const [id, value] of Object.entries(imported.mappings)) {
        if (!equal(value, state.settings.mappings[id]) && !isSupportedMapping(value)) {
          throw new Error('Draft contains uneditable macros or unknown mappings. Not imported.');
        }
      }
    }
    if (!confirmDestructive('Importing will immediately sync to the controller and overwrite matching settings. Continue?')) return;
    state.settings = imported; editedSettings(0);
  } catch (error) { showError('Cannot Import Config', error.message || 'Invalid file format.'); }
}

function showingInput() {
  return $('connectPanel').hidden && (state.page === 'buttonTest' || state.page === 'mapping');
}

function renderButtonTest() {
  buttonTest.render();
  buttonFrame = requestAnimationFrame(renderButtonTest);
}

let navigation = 0;
async function navigate(page) {
  if (!page || !availablePage(page) || tune.locked || state.busy) return;
  const id = ++navigation, epoch = state.epoch;
  if (state.page === 'tuneCenter' && page !== 'tuneCenter' && !(await tune.leaveCenter?.())) return;
  await finishPage();
  if (id !== navigation || epoch !== state.epoch || !availablePage(page) || tune.locked || state.busy) return;
  dismissError();
  const enteringAdvanced = page === 'tuneAdvanced' && state.page !== page;
  state.page = page;
  renderPage();
  legend?.sync(legendLink || stockMapping, state.busy || tune.locked, page);
  if (enteringAdvanced && $('labAdvancedGuide') && !$('labAdvancedGuide').closest('[hidden]'))
    $('labAdvancedNotice')?.showModal();
  if (page === 'lighting') light.open();
  if (page === 'trigger') syncTravel();
  if (page === 'mapping') openMappings();
  if (page === 'shareCodes') shareCodes?.sync();
}
for (const nav of document.querySelectorAll('[data-page]'))
  nav.addEventListener('click', () => navigate(nav.dataset.page));
for (const tab of document.querySelectorAll('[data-workbench-page]')) tab.addEventListener('click', () => {
  const group = tab.dataset.workbenchPage;
  if (group !== workbenchGroup(state.page)) navigate(landing(group));
});
for (const button of document.querySelectorAll('[data-rate]')) button.addEventListener('click', () => {
  const code = Number(button.dataset.rate);
  if (!editable() || !state.settings?.performance || state.settings.performance.usbRate === null || !allowedRates().includes(code)) return;
  state.settings.performance.usbRate = code;
  editedSettings(0);
});
// Keep partially typed numbers out of the shared device snapshot.
function cancelNumber() {
  clearTimeout(numberEdit?.timer);
  numberEdit = null;
}
function commitNumber() {
  const edit = numberEdit;
  if (!edit) return;
  cancelNumber();
  if (edit.epoch !== state.epoch || edit.page !== state.page) return;
  if (edit.id === 'stickStep') updateStep(edit.value, true);
  else updateField(edit.id, edit.value, true);
}
function bindNumber(id) {
  const field = $(id + 'Number');
  field.addEventListener('input', () => {
    cancelNumber();
    numberEdit = { id, value: field.value, epoch: state.epoch, page: state.page, timer: setTimeout(commitNumber, 230) };
  });
  field.addEventListener('change', commitNumber);
  field.addEventListener('blur', commitNumber);
}
function updateStep(text, fromNumber = false) {
  if (!canAdjust() || !state.settings?.performance || state.settings.performance.stickStep === null
    || state.info?.capabilities?.stickStep === false) return;
  const value = Number(text);
  if (String(text).trim() === '' || !Number.isInteger(value) || value < 1 || value > 255) {
    if (fromNumber) { renderPerformance(); showToast('Enter a whole number from 1 to 255 for Step.'); }
    return;
  }
  if (state.settings.performance.stickStep === value) return;
  state.settings.performance.stickStep = value;
  editedSettings(fromNumber ? 0 : 80);
}
$('stickStep').addEventListener('input', event => updateStep(event.target.value));
bindNumber('stickStep');
for (const group of ['stick', 'trigger']) {
  for (const button of document.querySelectorAll(`[data-${group}]`)) button.addEventListener('click', () => { state[group] = button.dataset[group]; render(); });
}
for (const id of ['stickInner', 'stickOuter', 'triggerInner', 'triggerOuter', 'vibrationLeft', 'vibrationRight']) {
  $(id).addEventListener('input', (event) => updateField(id, event.target.value));
  bindNumber(id);
}
$('triggerReload').onclick = () => syncTravel();
for (const id of ['triggerInner', 'triggerOuter'])
  $(id).addEventListener('change', () => { if (instantMapping()) saveTravel(); });
for (const [id, group] of [['syncSticks', 'stick'], ['syncTriggers', 'trigger']]) $(id).addEventListener('change', () => {
  if (group === 'trigger' && instantMapping()) {
    if ($(id).checked) saveTravel();
    return;
  }
  if (!editable() || !$(id).checked) return;
  const selected = state[group];
  state.settings[group][selected === 'left' ? 'right' : 'left'] = clone(state.settings[group][selected]);
  editedSettings(0);
});
$('connectButton').addEventListener('click', event => connectOrDisconnect(event, null, offlineTools ? null : CLASSIC));
$('restoreDefaults').addEventListener('click', async () => {
  if (state.kind !== 'connected' || state.busy || tune.locked || tune.saving) return;
  if (!guardWrite()) return;
  const epoch = state.epoch, model = activeModel(), page = state.page;
  const link = legendLink || stockMapping;
  const dialog = $('restoreConfirm');
  let sent = false, failure, device;
  const onSend = () => {
    if (epoch !== state.epoch) throw Error('Device disconnected.');
    sent = true;
    showToast('Restoring defaults and verifying controller…');
  };
  state.busy = true;
  dismissError();
  renderNavigation(tune.locked);
  try {
    let request;
    if (link) {
      const bridgeTag = link.snapshot?.extension.tag;
      if (!link.stock && (!link.writable || !LEGEND_RESET_TAGS.includes(bridgeTag)))
        throw Error('Update Ultimate Legend to Galaxy Firmware 0.3 before restoring defaults.');
      const { createLegendMappingPort } = await import('./legend-native-protocol.js');
      if (epoch !== state.epoch) return;
      device = link.raw;
      const port = createLegendMappingPort(device, { numbered: !link.stock, bridgeTag, fullBridge: true });
      request = profile => {
        const task = () => profile === undefined ? port.getProfile() : port.restoreDefaults(profile, onSend);
        return link.stock ? task() : tune.withDevice(task);
      };
    } else {
      request = profile => withButtons(() => client.factoryDefaults(profile, onSend));
    }
    const profile = await request();
    if (epoch !== state.epoch) return;
    device ??= client.device;
    $('restoreScope').textContent = MODEL_NAMES[model] + ' · Profile ' + (profile + 1) +
      ' mappings, macros, and defaults will be reset to factory values. This cannot be undone and unapplied edits will be lost.';
    dialog.returnValue = 'cancel';
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    if (epoch !== state.epoch || dialog.returnValue !== 'restore') return;
    if (tune.locked || tune.saving) throw Error('Wait for the current controller operation to finish.');
    if (!guardWrite()) return;
    const mappings = await request(profile);
    if (!mappingInputs.every(({id, output}) => {
      const m = mappings?.[id];
      return m?.type === 1 && m.firstKey === output && m.secondKey === 0;
    })) throw Error('Standard button readback does not match defaults. Please check controller settings.');
  } catch (error) {
    failure = error.message;
  } finally {
    if (epoch === state.epoch) {
      state.busy = false;
      renderNavigation(tune.locked);
    }
  }
  if (epoch !== state.epoch) return;
  // A sent command can invalidate every cached U1 editor even if a read failed.
  if (sent) {
    await connectOrDisconnect();
    if (state.kind === 'offline' && state.epoch === epoch + 1) {
      if (link?.stock) {
        $('legendStockKeys').click();
      } else {
        await connectOrDisconnect(null, device, model);
        if (state.kind === 'connected' && state.page !== page && availablePage(page)) navigate(page);
      }
    }
  }
  if (failure) showError(sent ? 'Restore Result Unconfirmed' : 'Cannot Restore Defaults', failure);
  else if (sent) showToast('Factory defaults restored — all 16 standard buttons verified.');
});
$('legendConnect').addEventListener('click', event => connectOrDisconnect(event, null, LEGEND));
$('legendStockKeys').addEventListener('click', async () => {
  if (!detectedLegend || state.kind !== 'offline' || state.busy || tune.locked) return;
  const { device: raw, version } = detectedLegend;
  const epoch = ++state.epoch;
  state.busy = true;
  dismissError();
  render();
  let openedHere = false;
  try {
    const [{ mountLegend }, { createLegendMappingPort }] = await Promise.all([
      import('./legend-workspace.js?v=46'), import('./legend-native-protocol.js')
    ]);
    if (state.epoch !== epoch) return;
    if (raw.opened) throw Error('Close other controller utilities first.');
    await raw.open();
    openedHere = true;
    const mode = await createLegendMappingPort(raw).getProfile();
    if (state.epoch !== epoch) return;
    legend ??= mountLegend(classicRoot.cloneNode(false), tuneOptions, () => state.page);
    stockMapping = { raw, stock: true, get opened() { return raw.opened; },
      close: async () => { if (raw.opened) await raw.close().catch(() => {}); } };
    Object.assign(state, { kind: 'connected', page: 'legendKeys', info: { mode, rightVersion: version, capabilities: {} } });
    buttonTest.reset(legend.testLayout);
  } catch (error) {
    if (state.epoch === epoch) showError('Factory Mapping Connection Failed', error.message || 'Please reconnect Ultimate Legend.');
  } finally {
    if (openedHere && raw.opened && stockMapping?.raw !== raw) await raw.close().catch(() => {});
    if (state.epoch === epoch) { state.busy = false; render(); }
  }
});
navigator.hid?.addEventListener('disconnect', event => {
  if (event.device !== detectedLegend?.device) return;
  detectedLegend = null;
  $('legendStockKeys').hidden = true;
  if (event.device !== stockMapping?.raw) return;
  state.epoch++;
  setOffline();
  showError('Controller Disconnected', 'Please reconnect Ultimate Legend.');
});
window.addEventListener('pagehide', () => stockMapping?.close());
$('showSupportCode').addEventListener('click', () => $('supportDialog').showModal());
$('closeSupportCode').addEventListener('click', () => $('supportDialog').close());
$('reloadButton').addEventListener('click', reread);
$('retryMapping').addEventListener('click', reread);
$('exportButton').addEventListener('click', exportSettings);
$('importButton').addEventListener('click', () => { if (editable()) $('importFile').click(); });
$('importFile').addEventListener('change', importSettings);
$('readOversamplingButton').addEventListener('click', readOversampling);
$('oversamplingToggle').addEventListener('change', event => {
  if (!oversampling.known || state.busy) return;
  oversampling.enabled = event.target.checked;
  oversampling.changed = oversampling.enabled !== !!(oversampling.flags & 0x10);
  applyOversampling();
});
$('readAntiJitterButton').addEventListener('click', readAntiJitter);
$('antiJitterToggle').addEventListener('change', event => {
  if (!antiJitter.known || state.busy || (state.kind === 'connected' && !$('antiJitterFirmwareConfirm').checked)) return;
  antiJitter.enabled = event.target.checked;
  antiJitter.changed = antiJitter.enabled !== !!(antiJitter.flags & 0x01);
  applyAntiJitter();
});
$('antiJitterFirmwareConfirm').addEventListener('change', () => {
  antiJitter = { known: false, enabled: false, flags: null, changed: false };
  renderAntiJitter();
});
$('readProcessingProfileButton')?.addEventListener('click', readProcessingProfile);
$('unifiedFirmwareConfirm')?.addEventListener('change', () => {
  processingProfile = { known: false, flags: null, current: null, selected: null, changed: false };
  renderProcessingProfile();
});
for (const button of document.querySelectorAll('[data-processing-profile]')) button.addEventListener('click', () => {
  const id = button.dataset.processingProfile;
  if (!processingProfile.known || state.busy) return;
  processingProfile.selected = id;
  processingProfile.changed = id !== processingProfile.current;
  applyProcessingProfile();
});
$('swapABButton').addEventListener('click', () => swapMappings(5, 6));
$('swapXYButton').addEventListener('click', () => swapMappings(7, 8));
$('restoreMappingsButton').addEventListener('click', () => {
  if (!editable() || !state.settings?.mappings || !state.baseline?.mappings) return;
  if (previousMappings) changeMappings(previousMappings, true);
});
$('mappingEditorCancel').addEventListener('click', closeMappingEditor);
$('mappingFirst').addEventListener('change', () => {
  if ($('mappingFirst').value === '0') $('mappingSecond').value = '0';
  saveMappingEditor();
});
$('mappingSecond').addEventListener('change', saveMappingEditor);
$('mappingEditorOriginal').addEventListener('click', () => {
  const input = mappingInputs.find(input => input.id === editingMapping);
  if (!input) return;
  fillMappingEditor(input.output, 0);
  saveMappingEditor();
});
$('mappingDialog').addEventListener('keydown', event => {
  if (event.key === 'Escape' && event.target.tagName !== 'SELECT') { event.preventDefault(); closeMappingEditor(); }
  if (event.key === 'Tab') {
    const controls = [...$('mappingDialog').querySelectorAll('button,select')].filter(el => !el.disabled && el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
$('dismissError').addEventListener('click', dismissError);
$('copyDiagnostic')?.addEventListener('click', async () => {
  const text = $('errorTitle').textContent + '\n' + $('errorText').textContent;
  try {
    await navigator.clipboard.writeText(text);
    $('copyDiagnostic').textContent = 'Copied';
  } catch {
    $('copyDiagnostic').textContent = 'Copy failed — please screenshot';
  }
});
window.addEventListener('beforeunload', event => {
  if (state.kind === 'connected' && tune.centerDirty) { event.preventDefault(); event.returnValue = ''; return; }
  if (state.kind === 'connected' && !state.tuning) client.disconnect().catch(() => {});
});
advanced = mountAdvanced({
  client: {
    readExtras: () => withButtons(() => client.readExtras()),
    writeExtraBinding: (...args) => withButtons(() => client.writeExtraBinding(...args)),
    readCurves: () => client.readCurves(),
    writeCurve: (...args) => client.writeCurve(...args)
  },
  getContext: () => ({ kind: state.kind, info: state.info, epoch: state.epoch, busy: state.busy, instant: instantMapping(), editingExtra }),
  onSelectExtra: () => selectMapping(null),
  onLog: message => console.debug('[CE40U Advanced]', message),
  onBusyChange: busy => {
    if (busy) buttonTest.clearRecent();
    state.busy = busy;
    render();
  }
});
personal = mountPersonal({
  getContext: () => ({ kind: state.kind, info: state.info, epoch: state.epoch, busy: state.busy, known: state.known }),
  captureBasic: () => state.known && state.settings && !state.info?.capabilities.keysOnly ? {
    settings: clone(state.settings),
    device: state.info ? clone(state.info) : null,
    source: 'device'
  } : null,
  loadBasicDraft: loadPersonalDraft,
  onFeedback: message => showToast(message),
  onAppearance: value => {
    appearance = value;
    document.body.dataset.theme = value.theme;
    document.body.dataset.personalTheme = value.theme;
    document.documentElement.style.colorScheme = value.theme === 'night' ? 'dark' : 'light';
    const label = MODEL_NAMES[activeModel()];
    $('deviceName').textContent = value.nickname ? `${value.nickname} · ${label}` : label;
  }
});
const classicRoot = $('u2Tune');
const tuneOptions = {
  onLock: renderNavigation,
  openFactoryCalibration() {
    navigate('tuneCalibration');
    if (state.page !== 'tuneCalibration') return;
    const start = $('labFactoryStart');
    const target = start && !start.hidden ? start : document.querySelector('#labFactoryPanel h3');
    target?.scrollIntoView({ block: 'center' });
    target?.focus?.({ preventScroll: true });
  },
  calibrateSticks: (device, action) => {
    if (!guardWrite()) return Promise.reject(readOnlyError());
    return useController(device, () => client.setStickCalibration(action));
  },
  testingButtons: () => state.kind === 'connected' && (showingInput() || outerTest.running) && !document.hidden,
  onDisconnect(reason, title) {
    state.epoch++;
    client.disconnect();
    setOffline();
    showError(title || 'Controller Disconnected', reason, !!title);
  }
};
const classicTune = mountU2Tune(classicRoot, tuneOptions);
let tune = classicTune;
const outerTest = mountOuterTest($('outerTest'), () => state.tuning ? tune.buttonTrace : undefined);
const triggerCalibration = mountTriggerCalibration($('triggerCalibration'),
  (task, control, writes, action) => tune.withDevice(task, control, writes, { action: action || 'Trigger Calibration', phase: 'TR-100' }));
function triggerCalibrationKind() {
  if (legendLink?.snapshot.extension.arc128) return legendLink.snapshot.extension.triggerT1 ? 'legend' : 'legacyLegend';
  return tune.triggerCalibration ? 'classic' : null;
}
function syncTriggerCalibration() {
  const visible=state.kind==='connected' && state.page==='triggerCalibration';
  triggerCalibration.sync(visible,triggerCalibrationKind(),state.epoch,state.busy||tune.locked||tune.saving);
}
buttonTest = mountButtonTest(() => state.tuning ? tune.buttonTrace : undefined, () => {
  const keys = Object.values(state.baseline?.mappings || {}).filter(binding => binding.type === 2)
    .flatMap(binding => [binding.firstKey, binding.secondKey]);
  return keys.concat(advanced.keyboardOutputs()).filter(Boolean);
}, () => MODEL_NAMES[activeModel()]);
const refreshShortcut = setupShortcut(task => tune.withDevice(task));
const light = mountLight({
  state, client, withButtons,
  firmware: () => state.tuning ? tune.firmwareLabel() : state.info?.rightVersion,
  setBusy(busy) { state.busy = busy; renderNavigation(tune.locked); }
});
shareCodes = mountShareCodes($('shareCodesPage'), createShareAdapter({
  state,
  getLegendLink: () => legendLink,
  getStockMapping: () => stockMapping,
  getTune: () => tune,
  client,
  withButtons,
  refreshClassic: reread
}));
initializeMappings();
mountReadOnlyLock();
mountTuningGuide();
mountHelpTips();
render();
// Server-only firmware catalog checks (/api/releases, /api/transfer/) are disabled on this local mirror.
// Firmware flashing and Factory 1.09 recovery link externally to https://ce40u.michong.vip/.
function isBetaFirmware() {
  return state.kind === 'connected' && !!state.tuning && tune.centerT2 && !['0.4', '0.41', '0.41 Revision', '0.41 Linked'].includes(tune.displayVersion);
}
function _getVersionSentinel() {
  if (state.kind !== 'connected') return '';
  if (state.tuning) return tune.firmwareLabel();
  return state.info?.rightVersion?.startsWith('1.') ? state.info.rightVersion : 'unknown';
}
void _getVersionSentinel;
