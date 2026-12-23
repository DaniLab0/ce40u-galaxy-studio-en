import {CLASSIC, LEGEND, MODEL_NAMES, GROUP, IAP_DEVICE, factoryInstallIssue, installFirmware, isFactory, verifyCatalog, versionOrder} from './u2-iap-update.js';
import {FIRMWARE_NAME} from './u2-codec.js';
import {stage2Filter, readInfo as readSecureInfo, transfer as secureTransfer} from './stage2-relay.js';
import {assertWritable} from './safety.js';

const EXTERNAL_UPDATER_URL = 'https://ce40u.michong.vip/';
const OFFLINE_UPDATE_MSG = 'Firmware catalog and update downloads are disabled in this local mirror. Visit ' + EXTERNAL_UPDATER_URL + ' for firmware flashing or Factory 1.09 recovery.';

function releaseLabel(item) {
  return (isFactory(item) ? 'Factory' : FIRMWARE_NAME) + ' ' + item.version;
}

function cohort() {
  try {
    const stored=localStorage.getItem('ce40u-rollout');
    if (stored!==null && /^\d{1,2}$/.test(stored)) return Number(stored);
    const value=Math.floor(Math.random()*100);
    localStorage.setItem('ce40u-rollout',String(value));
    return value;
  } catch { return 99; }
}

// Server-only endpoints (/api/releases, /api/transfer/) are disabled in this local mirror.
async function get() {
  throw Error(OFFLINE_UPDATE_MSG);
}

async function prepareTransfer() {
  assertWritable();
  throw Error(OFFLINE_UPDATE_MSG);
}

export function mountUpdates({publicKey, getKind, getModel, getVersion, getCompanion, disconnect, reconnect, available, onDismiss, calibrate}) {
  const button = document.createElement('button');
  button.id = 'firmwareButton';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-live', 'polite');
  const help = document.getElementById('connectHelp');
  const legendHelp = document.getElementById('legendHelp');
  const legendButton = button.cloneNode(false);
  legendButton.id = 'legendFirmwareButton';
  legendHelp.append(legendButton);
  const connect = document.getElementById('connectButton');
  const dialog = document.createElement('dialog');
  dialog.id = 'firmwareUpdate';
  dialog.setAttribute('aria-labelledby', 'updateTitle');
  dialog.innerHTML = `
    <h2 id="updateTitle">Firmware Manager</h2>
    <strong data-model></strong>
    <p data-current></p>
    <div data-choice role="group" aria-label="Select Firmware">
      <button data-performance aria-pressed="true">${FIRMWARE_NAME}</button>
      <button data-factory aria-pressed="false">Restore Factory</button>
    </div>
    <div data-target hidden><span data-target-label></span><strong data-version></strong></div>
    <p data-notes></p>
    <label data-repair hidden><input type="checkbox" data-retry> Previous write was interrupted — rewrite</label>
    <div data-guide hidden>
      <figure>
        <img data-controller alt="Press down the right stick on the front of the controller">
        <b>R3</b>
      </figure>
      <ol>
        <li>Unplug the receiver and controller USB cable, and close other controller tools.</li>
        <li>Press the <strong>right stick (R3)</strong> straight down like a button and hold it.</li>
        <li>Connect directly to your PC with a USB data cable, wait <strong>1 second</strong>, then release.</li>
        <li>Click the button below, select <strong>HID IAP</strong> in the prompt, and click Connect.</li>
      </ol>
      <details><summary>Can't find HID IAP?</summary>Close other updater tools and try a different data-capable USB cable. Unplug, press R3 straight down, hold while plugging in, wait 1 second, then release.</details>
    </div>
    <section data-disclaimer hidden aria-label="Before Flashing">
      <p>The author asks beginners not to flash custom firmware unless you know how to look up troubleshooting info, restore or reflash official factory firmware, and enter bootloader/update mode manually.</p>
      <p>This is third-party firmware without long-term validation. Please decide at your own risk before flashing.</p>
      <p>Have fun! If you enjoy this work, feel free to support the author with a milk tea.</p>
      <div class="disclaimer-actions">
        <button class="button button-outline" type="button" data-disclaimer-cancel>Cancel</button>
        <button class="button button-accent" type="button" data-disclaimer-accept>I Understand, Continue</button>
      </div>
    </section>
    <p data-writing hidden>Keep this page open and do not unplug during writing. The controller will restart automatically when finished.</p>
    <p data-status role="status"></p>
    <progress max="100" value="0" aria-label="Write Progress" hidden></progress>
    <div class="update-actions">
      <button class="button button-ghost" data-close>Close</button>
      <button class="button button-outline" data-refresh>Check Updates</button>
      <button class="button button-outline" data-secure-start hidden>Select Controller &amp; Secure Update</button>
      <button class="button button-accent" data-update>Update Now</button>
    </div>`;
  document.body.append(dialog);
  const find = key => dialog.querySelector('[data-' + key + ']');
  const title = dialog.querySelector('h2');
  const bar = dialog.querySelector('progress');
  const action = find('update'), close = find('close');
  const fraction = cohort();
  let catalog = [], latest, interrupted, busy = false, stage = 'select', readGroup, target;
  let factory, restore = false, recovery = false;
  let disclaimerAccepted = false;
  let model = CLASSIC;
  let legendFactory = false;
  let previous, checking = false, checkError = '', checkId = 0;
  let secureDevice = null;
  let forceRequested = false, forced = false;
  const pendingKeys = {[CLASSIC]:'ce40u-pending', [LEGEND]:'zdu01-pending'};
  function pending(id) {
    try { return sessionStorage.getItem(pendingKeys[id]) || ''; } catch { return ''; }
  }
  function selected() {
    if (restore) return factory;
    if (!getVersion() && find('retry').checked && interrupted) return interrupted;
    if (latest && getVersion() && !original() && versionOrder(latest.version, getVersion()) < 0)
      return undefined;
    return latest;
  }
  const installed = () => catalog.find(item => item.model === model && item.version === getVersion());
  const original = () => getVersion().startsWith('1.');
  function remember(version) {
    try {
      if (version) sessionStorage.setItem(pendingKeys[model], version);
      else sessionStorage.removeItem(pendingKeys[model]);
    } catch {}
  }
  function status(message, error = false) {
    find('status').textContent = message;
    find('status').classList.toggle('update-error', error);
  }
  function progress(label, percent) {
    bar.hidden = false;
    bar.value = percent;
    status(label + ' · ' + percent + '%');
  }
  function blockedReason() {
    if (!navigator.hid || !isSecureContext) return 'Open this configurator in desktop Chrome or Edge over HTTPS / localhost.';
    if (checkError) return checkError;
    if (getVersion() && getModel() !== model) return 'Controller model changed. Please reconnect.';
    if (original()) {
      const issue = factoryInstallIssue(getVersion(), getCompanion());
      if (issue) return issue;
      if (!isFactory(installed()) || !latest) return 'No compatible Galaxy Firmware available.';
    }
    if (getVersion() && !installed()) return 'Online updates are not available for this firmware version.';
    return '';
  }
  function controls() {
    const current = getVersion();
    const selecting = stage === 'select';
    const disclaimer = stage === 'disclaimer';
    const secure = stage === 'secure' || stage === 'secureDone';
    const mandatory = (forceRequested || forced) && stage !== 'done';
    if (secure) {
      find('disclaimer').hidden = true;
      find('current').hidden = false;
      close.hidden = false;
      find('model').textContent = secureDevice?.model ? MODEL_NAMES[secureDevice.model] : 'Secure Controller Update';
      find('current').textContent = stage === 'secureDone' ? 'Firmware was verified and written inside the controller.' :
        'The page sends encrypted blocks only; the controller decrypts and writes internally.';
      find('choice').hidden = true;
      find('target').hidden = true;
      find('repair').hidden = true;
      find('guide').hidden = true;
      find('writing').hidden = stage !== 'secure';
      find('notes').hidden = false;
      find('notes').textContent = stage === 'secureDone' ? 'Future updates will not expose plaintext firmware to the browser.' :
        'Only applies to controllers with the secure updater and key provisioned. Standard XBOX and normal IAP modes will not appear; if the list is empty, close this dialog and use Firmware Updates (External).';
      find('refresh').hidden = true;
      find('secure-start').hidden = stage !== 'secure';
      find('secure-start').disabled = busy;
      action.hidden = true;
      close.disabled = busy;
      title.textContent = stage === 'secureDone' ? 'Secure Update Complete' : 'Secure Update';
      return;
    }
    if (disclaimer) {
      title.textContent = 'Read Before Flashing';
      find('model').textContent = MODEL_NAMES[model];
      find('current').hidden = true;
      find('choice').hidden = true;
      find('target').hidden = true;
      find('repair').hidden = true;
      find('guide').hidden = true;
      find('disclaimer').hidden = false;
      find('writing').hidden = true;
      find('status').hidden = true;
      bar.hidden = true;
      find('notes').hidden = true;
      find('refresh').hidden = true;
      find('secure-start').hidden = true;
      action.hidden = true;
      close.hidden = true;
      return;
    }
    find('disclaimer').hidden = true;
    find('current').hidden = false;
    find('status').hidden = false;
    find('model').textContent = MODEL_NAMES[model];
    const first = selecting && (original() || legendFactory);
    const item = selected();
    const waiting = busy || checking;
    const blocked = selecting && (checking || !!blockedReason());
    close.hidden = mandatory;
    close.disabled = busy || mandatory;
    close.textContent = first ? 'Not Now' : 'Close';
    find('choice').hidden = mandatory || !factory || !selecting || first || blocked || !latest;
    find('factory').disabled = waiting || mandatory;
    find('performance').disabled = waiting || !latest;
    find('performance').setAttribute('aria-pressed', String(!restore));
    find('factory').setAttribute('aria-pressed', String(restore));
    find('target').hidden = !selecting || original() || blocked || !item;
    find('target-label').textContent = mandatory ? 'Required update' : restore ? 'Restore Factory' :
      item === latest ? 'Latest version' : 'Last installed version';
    find('version').textContent = item?.version || '';
    find('repair').hidden = !selecting || !!current || first || blocked;
    find('retry').disabled = waiting;
    find('refresh').hidden = !selecting || (first && !checkError);
    find('refresh').disabled = waiting;
    find('secure-start').hidden = true;
    find('guide').hidden = stage !== 'choose';
    find('writing').hidden = stage !== 'writing';
    find('notes').hidden = !selecting || blocked || !item;
    action.hidden = blocked || stage === 'writing' || (stage === 'done' && (isFactory(target) || current !== target.version));
    action.disabled = waiting || !navigator.hid || !isSecureContext || (selecting && (!item || !available()));
    if (selecting) {
      title.textContent = mandatory ? 'Update Required to Continue' : first ? 'Factory Firmware Detected' : current ? 'Firmware Manager' : 'Manual Install & Recovery';
      const label = original() ? 'Factory ' : FIRMWARE_NAME + ' ';
      find('current').textContent = legendFactory ? 'Factory version will be verified after entering update mode.' :
        !current ? 'Manual install' : current === '未知' ? 'Unknown firmware version' :
        label + current + (mandatory && item ? '  →  ' + releaseLabel(item) : first && !blocked && item ? '  →  ' + releaseLabel(item) : '');
      find('notes').textContent = mandatory ? `Current version is too old. Update to ${item?.version || 'latest'} to continue.` :
        first && model === CLASSIC ? 'Install to unlock Stick Feel tuning, response curves, and Turbo (Hold-to-Repeat).' : item?.notes || '';
      if (!current && find('retry').checked) action.textContent = 'Rewrite';
      else if (restore && factory) action.textContent = 'Restore Factory ' + factory.version;
      else if (!current || first) action.textContent = 'Install ' + FIRMWARE_NAME;
      else if (!item) action.textContent = 'Up to Date';
      else action.textContent = mandatory ? 'Update to ' + item.version : item.version === current ? 'Reinstall' : 'Update Now';
      return;
    }
    const headings = {choose:'Enter Update Mode', writing:'Installing Firmware', verify:'Verifying Version', done:'Install Complete'};
    title.textContent = headings[stage];
    find('current').textContent = releaseLabel(target);
    action.textContent = stage === 'choose' ? 'Select HID IAP & Write' : stage === 'done' ? 'Go to Calibration' : 'Reconnect';
  }
  function readyMessage() {
    const reason = blockedReason();
    if (reason) return status(reason, true);
    if (forced) return status(`Current version is too old. Please update to ${latest.version} to continue.`, true);
    if (!selected()) return status('No updates available for this controller.');
    if (!getVersion() && find('retry').checked) return status('Previous write interrupted. Verify the version and rewrite.');
    if (restore && model === LEGEND) return status('Connect only the Ultimate Legend controller. Recalibrate per factory instructions after restoring.');
    if (restore) return status('Connect only this controller. Reset and recalibrate after restoring factory firmware.');
    if (model === LEGEND) return status('Supports Ultimate Legend 2026-06-09 factory package and Galaxy Firmware 0.29.3, 0.29.2, 0.29. Connect only this controller.');
    if (!getVersion() || original()) return status('For first-time installation, connect only this controller. Wait for the prompt before unplugging, then calibrate.');
    status('Save your settings first, and keep only this controller connected during the update.');
  }
  function toolbar() {
    const current = getVersion();
    if (getKind() === 'connected') {
      if (button.nextElementSibling !== connect) connect.before(button);
    } else if (button.parentNode !== help) help.append(button);
    legendButton.disabled = button.disabled = !available() || busy;
    legendButton.className = 'button button-ghost';
    legendButton.textContent = pending(LEGEND) ? 'Resume Previous Install' : 'Firmware Updates (External)';
    button.className = 'button button-ghost';
    if (!current) button.textContent = pending(CLASSIC) ? 'Resume Previous Install' : 'Firmware Updates (External)';
    else if (checking) button.textContent = 'Checking updates…';
    else if (checkError) button.textContent = 'Firmware Updates (External)';
    else if (forced && latest) {
      button.classList.add('has-update');
      button.textContent = 'Update Required: ' + latest.version;
    }
    else if (blockedReason()) button.textContent = 'View Firmware Version';
    else if (original()) button.textContent = 'Install ' + FIRMWARE_NAME;
    else if (latest && versionOrder(latest.version, current) > 0) {
      button.classList.add('has-update');
      button.textContent = 'Update to ' + latest.version;
    } else button.textContent = latest?.version === current && model === CLASSIC ? 'Up to Date' : 'Firmware Manager';
    button.title = current ? 'View version, update, or restore factory firmware' : 'Manual install & recovery';
  }
  async function check() {
    const request = ++checkId;
    checking = true;
    catalog = [];
    latest = interrupted = factory = undefined;
    restore = false;
    find('retry').checked = false;
    checkError = '';
    forced = false;
    controls();
    toolbar();
    status('Checking updates…');
    try {
      throw Error(OFFLINE_UPDATE_MSG);
    } catch (err) {
      if (checkId !== request) return;
      catalog = [];
      latest = interrupted = factory = undefined;
      restore = false;
      checkError = err instanceof TypeError || err.name === 'TimeoutError' ? 'Update check failed. Check your network and try again.' : err.message;
    } finally {
      if (checkId === request) {
        checking = false;
        readyMessage();
        controls();
        toolbar();
      }
    }
  }
  function open(id, detectedFactory = false, mandatory = false) {
    if (dialog.open || !available() || busy) return;
    readGroup = null;
    target = null;
    model = id;
    legendFactory = id === LEGEND && detectedFactory;
    forceRequested = mandatory;
    forced = false;
    disclaimerAccepted = false;
    find('controller').src = id === LEGEND ? 'legend-front.png' : 'zdongaming-ce40u-controller.png';
    find('controller').classList.toggle('legend', id === LEGEND);
    bar.hidden = true;
    stage = 'select';
    dialog.querySelector('details').open = false;
    dialog.showModal();
    check();
  }
  function openSecure() {
    if (dialog.open || busy) return;
    secureDevice = null;
    stage = 'secure';
    bar.hidden = true;
    dialog.querySelector('details').open = false;
    dialog.showModal();
    controls();
    status('Put the controller into dedicated secure update mode first, then click below. Standard XBOX mode will not appear in the list.');
  }
  function sync() {
    const current = getVersion();
    toolbar();
    const identity = current ? getModel() + '/' + current : '';
    if (previous === identity) return;
    previous = identity;
    // A factory Legend closes its HID handle after identification.
    if (stage === 'done' && !current && !(model === LEGEND && isFactory(target))) dialog.close();
    if (stage !== 'select' || busy) return;
    if (!current) {
      if (dialog.open) dialog.close();
    } else {
      model = getModel();
      if (getCompanion()) open(model);
      else check();
    }
  }
  button.onclick = () => open(getKind() === 'connected' ? getModel() : CLASSIC);
  legendButton.onclick = () => open(LEGEND);
  find('factory').onclick = () => { restore = true; controls(); readyMessage(); };
  find('performance').onclick = () => { restore = false; controls(); readyMessage(); };
  find('retry').onchange = () => { controls(); readyMessage(); };
  find('refresh').onclick = check;
  close.onclick = () => dialog.close();
  find('disclaimer-cancel').onclick = () => dialog.close();
  find('disclaimer-accept').onclick = () => {
    disclaimerAccepted = true;
    stage = 'select';
    controls();
    action.click();
  };
  find('secure-start').onclick = async () => {
    if (busy) return;
    assertWritable();
    busy = true;
    controls();
    try {
      const devices = await navigator.hid.requestDevice({filters:[stage2Filter]});
      if (devices.length !== 1) throw Error('Please select one dedicated secure update interface.');
      const device = devices[0];
      if (device.opened) throw Error('Controller is already in use by another web configurator.');
      await device.open();
      secureDevice = {device};
      const info = await readSecureInfo(device);
      const deviceModel = info.getUint8(25) === 2 ? LEGEND : CLASSIC;
      const format = info.getUint8(24) || 1;
      secureDevice.model = deviceModel;
      secureDevice.format = format;
      controls();
      status('Checking compatible secure update files…');
      throw Error(OFFLINE_UPDATE_MSG);
    } catch (err) {
      status(err.name === 'NotFoundError'
        ? 'No device selected. Only controllers with the secure updater provisioned and in dedicated update mode appear in this list.'
        : err.message, true);
    } finally {
      if (secureDevice?.device?.opened) await secureDevice.device.close().catch(() => {});
      if (stage !== 'secureDone') secureDevice = null;
      busy = false;
      controls();
    }
  };
  dialog.oncancel = event => { if (busy || forceRequested || forced) event.preventDefault(); };
  dialog.onclose = () => {
    // A USB reconnect can open a new guide before the previous close event runs.
    if (dialog.open) return;
    stage = 'select';
    legendFactory = false;
    readGroup = null;
    target = null;
    sync();
    onDismiss();
  };
  window.addEventListener('beforeunload', event => {
    if (stage === 'writing') { event.preventDefault(); event.returnValue = ''; }
  });
  async function prepare() {
    if (!available() || blockedReason() || !selected()) return;
    const source = getVersion();
    target = selected();
    recovery = !source && find('retry').checked;
    status('Preparing firmware — keep the controller connected…');
    readGroup = await prepareTransfer(target);
    if (source !== getVersion() || target.model !== model || (source && getModel() !== model)) {
      dialog.close();
      return;
    }
    if (source) await disconnect();
    stage = 'choose';
    status('Writing begins as soon as you confirm the connection. Do not unplug until complete.');
  }
  async function enforce() {
    // Locked out on static local mirror to prevent /api/releases 404s.
    return false;
  }
  async function write() {
    assertWritable();
    const devices = await navigator.hid.requestDevice({filters:[IAP_DEVICE]});
    if (devices.length !== 1) return status('Replug as shown above and select one HID IAP device.', true);
    const device = devices[0];
    const control = new AbortController();
    const unplug = event => { if (event.device === device) control.abort(); };
    navigator.hid.addEventListener('disconnect', unplug);
    stage = 'writing';
    controls();
    try {
      await installFirmware({device, readGroup, release:target, model, catalog, signal:control.signal, recovery,
        progress, onWriting:() => {
          recovery = true;
          remember(target.version);
        }});
      stage = 'verify';
      readGroup = null;
      controls();
      status('Write verified — waiting for controller to restart…');
    } finally {
      navigator.hid.removeEventListener('disconnect', unplug);
    }
    if (navigator.hid.getDevices) {
      for (let attempt = 0; attempt < 6 && !getVersion(); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        const info = await reconnect(true, isFactory(target), model).catch(() => {});
        if (confirmed(info)) return finish();
      }
    }
    if (confirmed()) finish();
    else status('Write verified. Switch to XBOX mode, release the right stick, replug, and click Reconnect.');
  }
  function confirmed(info) {
    // Stock ZDU01 reports its model, not the suite version. Only accept that
    // identity after IAP has verified every block of the pinned factory U2.
    if (isFactory(target) && model === LEGEND) return info?.factoryModel === LEGEND;
    return getModel() === model && getVersion() === target.version;
  }
  async function confirmVersion() {
    const info = await reconnect(false, isFactory(target), model);
    if (!confirmed(info)) {
      if (isFactory(target) && model === LEGEND)
        return status('Factory Ultimate Legend controller not detected yet. Replug and connect again.', true);
      status('Have not detected ' + target.version + ' yet. Replug this controller and connect again.', true);
      return;
    }
    finish();
  }
  function finish() {
    remember('');
    stage = 'done';
    if (isFactory(target)) {
      const tip = model === LEGEND ? 'Recalibrate per factory instructions.' : 'Reset the controller, then recalibrate sticks and triggers.';
      status('Restored Factory ' + target.version + '. ' + tip);
    } else status('Update complete. For first-time installation, click Go to Calibration and rotate both sticks as prompted.');
  }
  action.onclick = async () => {
    if (busy || action.disabled) return;
    if (stage === 'done') {
      dialog.close();
      calibrate();
      return;
    }
    const current = getVersion();
    const upgradingOlder = current && latest && !original() &&
      versionOrder(latest.version, current) > 0;
    if (stage === 'select' && !disclaimerAccepted && !restore && selected() && !isFactory(selected())
      && (!current || original() || legendFactory || upgradingOlder)) {
      stage = 'disclaimer';
      controls();
      return;
    }
    busy = true;
    controls();
    try {
      if (stage === 'select') await prepare();
      else if (stage === 'choose') {
        if (!navigator.locks) throw Error('Please use a desktop browser that supports Web Locks.');
        await navigator.locks.request('ce40u-update', {ifAvailable:true}, async lock => {
          if (!lock) throw Error('Another tab is currently updating firmware. Please wait.');
          await write();
        });
      } else if (stage === 'verify') await confirmVersion();
    } catch (err) {
      bar.hidden = true;
      if (stage === 'writing') stage = 'choose';
      const reason = err.name === 'NotFoundError' ? 'Selection canceled.' :
        err instanceof DOMException || err instanceof TypeError ? 'Connection failed. Check network and USB.' : err.message;
      status(reason, true);
    } finally {
      busy = false;
      controls();
      sync();
    }
  };
  sync();
  return {
    sync,
    offerLegendInstall: () => open(LEGEND, true),
    enforce,
    canAutoConnect:() => !pending(CLASSIC) && !pending(LEGEND) && !dialog.open && !busy && stage === 'select'
  };
}
