import {liveSync} from './live-sync.js';
import {crc16, numberedReport} from './u2-codec.js?v=30';
import {transfer} from './u2-lab07.js?v=30';
import {assertWritable} from './safety.js';

const factoryUrl = 'https://hub.zdongaming.com/';
const storageKey = 'ce40u.shortcut.url';
const keys = ['off', 'back-start', 'back', 'start', 'ls-rs'];

export function normalizeShortcut(value) {
  const raw = String(value ?? '').trim();
  const invalid = new Error('Please enter a valid URL, e.g. example.com or https://www.example.com/.');
  if (!raw || /[\s\\\x00-\x1f\x7f]/.test(raw) || /^[/?#]/.test(raw)) throw invalid;
  const withScheme = /^https?:\/\//i.test(raw);
  if (!withScheme && /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[^:/]+:\d+(?:[/?#]|$)/.test(raw)) throw invalid;
  const text = withScheme ? raw : 'https://' + raw;
  if (!/^https?:\/\/[^/?#]/i.test(text) || text.split('/')[2].includes('@')) throw invalid;
  let url;
  try { url = new URL(text); } catch { throw invalid; }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      !url.hostname || url.href.length > 4096) throw invalid;
  if (!url.hostname.startsWith('[') && url.hostname !== 'localhost') {
    const host = url.hostname.replace(/\.$/, '');
    if (!host.includes('.') || host.split('.').some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))) throw invalid;
  }
  return url.href;
}

async function launcherSettings() {
  // Server-only /api/shortcut is disabled on static mirrors to avoid 404s.
  throw new Error('Local launcher shortcut API (/api/shortcut) is disabled in this static mirror.');
}

export function shortcutHost(value) {
  const raw = String(value).trim();
  const host = new URL(normalizeShortcut(raw)).hostname;
  if (!/^(?:https:\/\/)?[a-z0-9.-]+\/?$/i.test(raw) || host.length > 47 ||
      host.endsWith('.') || !host.includes('.') || !/[a-z]/.test(host.split('.').at(-1)))
    throw new Error('Please enter an HTTPS homepage domain (max 47 chars), e.g. example.com.');
  return 'https://' + host + '/' === factoryUrl ? '' : host;
}

export async function controllerShortcut(device, value) {
  const signal = new AbortController().signal;
  const writing = value !== undefined;
  if (writing) assertWritable();
  const token = writing ? crypto.getRandomValues(new Uint32Array(1))[0] || 1 : 0;
  const host = writing ? shortcutHost(value) : '';
  if (writing) {
    const bytes = new Uint8Array(64);
    const view = new DataView(bytes.buffer);
    bytes.set([13, 26]);
    view.setUint32(4, token, true);
    bytes.set(new TextEncoder().encode(host), 8);
    view.setUint16(62, crc16(bytes.subarray(0,62)), true);
    await transfer(() => device.sendFeatureReport(13, bytes.subarray(1)), signal);
  }
  const deadline = performance.now() + 2200;
  do {
    if (writing) await new Promise(resolve => setTimeout(resolve, 30));
    const view = numberedReport(await transfer(() => device.receiveFeatureReport(13), signal), 13);
    const bytes = new Uint8Array(view.buffer, view.byteOffset, 64);
    const end = bytes.indexOf(0, 8);
    if (bytes[0] !== 13 || bytes[1] !== 26 || end < 8 || end >= 56 ||
        crc16(bytes.subarray(0,62)) !== view.getUint16(62,true))
      throw new Error('Failed to read shortcut URL. Please reconnect the controller.');
    if (writing && view.getUint32(4,true) !== token) continue;
    const actual = new TextDecoder().decode(bytes.subarray(8,end));
    if (writing && (bytes[2] !== 1 || actual !== host)) throw new Error('Failed to save to controller. Please reconnect and try again.');
    if (actual && shortcutHost(actual) !== actual) throw new Error('Stored URL in controller is invalid. Please set it again.');
    return actual ? 'https://' + actual + '/' : factoryUrl;
  } while (performance.now() < deadline);
  throw new Error('Save timed out. Please reconnect and verify the URL.');
}

export function setupShortcut(withDevice) {
  const form = document.getElementById('shortcutForm');
  const fields = form.querySelector('fieldset');
  const link = document.getElementById('shortcutLink');
  const url = document.getElementById('shortcutUrl');
  const key = document.getElementById('shortcutKey');
  const pad = document.getElementById('shortcutPad');
  const status = document.getElementById('shortcutStatus');
  const storage = document.getElementById('shortcutStorage');
  const native = false; // Disable local-launcher /api/shortcut path in static mirror
  const online = !!document.querySelector('meta[name="ce40u-release-key"]');
  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
  }
  function display(saved) {
    link.href = url.value = saved.url;
    link.title = saved.url;
    link.hidden = online && saved.url === factoryUrl;
    key.value = saved.key;
    pad.value = String(saved.pad);
    pad.disabled = key.value === 'off';
  }

  document.getElementById('shortcutControls').hidden = !native;
  let hardware = false, generation = 0;
  const writes = liveSync(save, () => fields.disabled);
  async function refresh(enabled = false) {
    const current = ++generation;
    writes.reset();
    hardware = enabled;
    document.getElementById('shortcutControls').hidden = hardware || !native;
    storage.textContent = hardware ? 'Changes auto-save to the controller when writes are unlocked. Supports HTTPS homepages on Windows.'
      : native ? 'Shortcuts are handled by the launcher on this computer.' : 'Saves the link in your browser only. Controller shortcut support requires Galaxy firmware 0.26 or newer.';
    message('');
    fields.disabled = true;
    try {
      const saved = hardware ? { url: await withDevice(device => controllerShortcut(device)), key: 'off', pad: 1 }
        : native ? await launcherSettings()
        : { url: normalizeShortcut(localStorage.getItem(storageKey) || factoryUrl), key: 'off', pad: 1 };
      if (current === generation) display(saved);
    } catch (error) {
      if (current !== generation) return;
      url.value = '';
      link.hidden = true;
      message(error.message, true);
    } finally {
      if (current === generation) fields.disabled = false;
    }
  }
  refresh();
  function edited(delay = 650) {
    if (fields.disabled) return;
    message('Checking URL…');
    writes.schedule(delay, true);
  }
  form.addEventListener('input', e => { if (!e.isComposing) edited(e.target === url ? 650 : 0); });
  url.addEventListener('compositionstart', () => writes.reset());
  url.addEventListener('compositionend', () => edited());
  key.addEventListener('change', () => { pad.disabled = key.value === 'off'; });
  document.getElementById('shortcutReset').addEventListener('click', () => {
    url.value = factoryUrl;
    edited(0);
  });
  document.getElementById('shortcutOpen').addEventListener('click', () => {
    try { window.open(normalizeShortcut(url.value), '_blank', 'noopener,noreferrer'); }
    catch (error) { message(error.message, true); }
  });
  form.addEventListener('submit', event => { event.preventDefault(); edited(0); });
  async function save() {
    if (fields.disabled) return;
    const current = generation;
    try {
      const config = { url: normalizeShortcut(url.value), key: key.value, pad: Number(pad.value) };
      if (hardware) shortcutHost(url.value);
      fields.disabled = true;
      if (hardware) {
        assertWritable();
        const target = url.value;
        const actual = await withDevice(device => controllerShortcut(device, target));
        if (current !== generation) return;
        display({ ...config, url: actual });
        message('Saved to controller · ' + new URL(actual).host);
        return;
      }
      if (native) {
        const saved = await launcherSettings(config);
        if (current !== generation) return;
        display(saved);
      } else {
        localStorage.setItem(storageKey, config.url);
        display(config);
      }
      message((native ? 'Saved to computer · ' : 'Saved to browser · ') + new URL(link.href).host);
    } catch (error) { if (current === generation) message(error.message, true); }
    finally { if (current === generation) fields.disabled = false; }
  }
  refresh.drain = writes.drain;
  return refresh;
}
