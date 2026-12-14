import * as C from './color.js';

const $ = id => document.getElementById(id);
const els = {
  input: $('colorInput'), picker: $('picker'), status: $('status'),
  swatchOrig: $('swatchOrig'), swatchOrigTag: $('swatchOrigTag'), swatchMapped: $('swatchMapped'),
  gamut: $('gamut'), gamutNote: $('gamutNote'), gamutValue: $('gamutValue'),
  outputs: $('outputs'), scale: $('scale'), exportCode: $('exportCode'), tokenName: $('tokenName'),
  ctWhite: $('ctWhite'), ctBlack: $('ctBlack'), contrastLink: $('contrastLink'), contrastNote: $('contrastNote'),
  history: $('history'), historyEmpty: $('historyEmpty'), toast: $('toast'),
};

const FORMAT_LABEL = {
  hex: 'HEX', rgb: 'RGB', hsl: 'HSL', hwb: 'HWB', lab: 'LAB', lch: 'LCH', oklab: 'OKLAB', oklch: 'OKLCH',
  named: 'CSS named color', tailwind: 'Tailwind', p3: 'Display P3', color: 'color()',
};
const SRGB_FORMATS = ['hex', 'rgb', 'hsl', 'hwb'];

// ── storage helpers (never throw) ────────────────────────────────────────
const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ── state ────────────────────────────────────────────────────────────────
const state = {
  color: C.parse('#3b82f6').color,
  format: 'hex',
  oklch: [0.6231, 0.188, 259.8], // slider state, kept separately so hue survives at zero chroma
  hsl: [217, 91, 60],
  exportFmt: store.get('cc-export', 'css'),
  exportVal: store.get('cc-export-val', 'oklch'),
  name: store.get('cc-name', 'primary'),
};

// ── theme ────────────────────────────────────────────────────────────────
const media = matchMedia('(prefers-color-scheme: dark)');
const effectiveTheme = () => document.documentElement.dataset.theme || (media.matches ? 'dark' : 'light');
function syncThemeUi() {
  const t = effectiveTheme();
  $('themeBtn').setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  $('themeBtn').title = t === 'dark' ? 'Light theme' : 'Dark theme';
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', t === 'dark' ? '#0c0e13' : '#f6f7f9'));
}
$('themeBtn').addEventListener('click', () => {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('cc-theme', next); } catch {}
  syncThemeUi();
});
media.addEventListener('change', syncThemeUi);

// ── helpers ──────────────────────────────────────────────────────────────
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const opaque = c => C.make(c.xyz, 1);
const cssOf = c => C.FORMATS.oklch(c); // what we paint with: browsers render oklch() in their widest gamut
const mappedCss = c => C.FORMATS.rgb(c);
const slug = s => (s || '').trim().toLowerCase().replace(/^-+/, '').replace(/^color-/, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'primary';

let toastTimer;
function hideToast() { clearTimeout(toastTimer); els.toast.classList.remove('show'); }
function toast(msg, undo) {
  els.toast.replaceChildren();
  const m = document.createElement('span');
  m.className = 'toast-msg'; m.textContent = msg;
  els.toast.append(m);
  if (undo) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Undo';
    b.addEventListener('click', () => { hideToast(); undo(); });
    els.toast.append(b);
  }
  els.toast.classList.toggle('has-undo', !!undo);
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 5000 : 4000);
}
async function copy(text, btn, label = 'Copied') {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  toast(ok ? `${label}: ${text.length > 36 ? text.slice(0, 34) + '…' : text}` : 'Couldn\u2019t copy');
  if (ok && btn) {
    btn.classList.add('done');
    const use = btn.querySelector('use');
    use?.setAttribute('href', '#i-check');
    setTimeout(() => { btn.classList.remove('done'); use?.setAttribute('href', '#i-copy'); }, 1200);
  }
}

// text color (black/white) with the better WCAG contrast on a background
const black = C.fromSrgb([0, 0, 0]), white = C.fromSrgb([1, 1, 1]);
const inkOn = c => C.contrast(opaque(c), white) >= C.contrast(opaque(c), black) ? '#fff' : '#000';

// ── the main setter ──────────────────────────────────────────────────────
/**
 * @param color  colour object
 * @param opts.from   'input' | 'oklch' | 'hsl' | 'alpha' | 'picker' | 'other'
 * @param opts.text   text to put in the input (unless from === 'input')
 * @param opts.format detected format label key
 */
function setColor(color, { from = 'other', text, format } = {}) {
  state.color = color;
  if (format) state.format = format;

  if (from !== 'oklch') {
    const [L, Ch, H] = C.toOklch(color);
    state.oklch = [L, Ch, Ch < 0.0005 ? state.oklch[2] : H];
  }
  if (from !== 'hsl') {
    const [h, s, l] = C.srgbToHsl(C.toSrgb(C.gamutMapSrgb(color)).map(v => Math.min(1, Math.max(0, v))));
    state.hsl = [s < 0.05 ? state.hsl[0] : h, s, l];
  }
  if (from !== 'input') {
    els.input.value = text ?? (C.inSrgb(color) ? C.FORMATS.hex(color) : C.FORMATS.oklch(color));
    els.input.removeAttribute('aria-invalid');
  }
  render(from);
  scheduleHistory();
}

// ── rendering ────────────────────────────────────────────────────────────
function render(from) {
  const c = state.color;
  const inGamut = C.inSrgb(c);
  const mapped = C.gamutMapSrgb(c);

  // status line
  els.status.classList.remove('error');
  document.body.classList.remove('stale');
  els.status.textContent = `Detected: ${FORMAT_LABEL[state.format] || state.format}${c.alpha < 1 ? ` · alpha ${Math.round(c.alpha * 100)}%` : ''}`;

  // swatch
  els.swatchOrig.style.background = cssOf(c);
  els.swatchMapped.hidden = inGamut;
  els.swatchOrigTag.hidden = inGamut;
  if (!inGamut) els.swatchMapped.style.background = mappedCss(mapped);

  // gamut warning
  els.gamut.hidden = inGamut;
  if (!inGamut) {
    const p3 = C.inP3(c);
    els.gamutNote.textContent = `${p3 ? 'It fits Display P3, so wide-gamut screens can show it. ' : 'It is outside Display P3 too. '}HEX, RGB, HSL and HWB use the CSS gamut-mapped value:`;
    els.gamutValue.textContent = C.FORMATS.oklch(mapped);
  }

  // picker
  els.picker.value = C.FORMATS.hex(opaque(c));

  renderOutputs(c, inGamut);
  renderSliders();
  renderScale(c);
  renderContrast(c);
  writeHash(c);
}

function renderOutputs(c, inGamut) {
  const tw = C.nearestTailwind(opaque(c));
  const d = tw.deltaE * 100;
  const closeness = d < 0.5 ? 'exact' : d < 2 ? 'very close' : d < 5 ? 'close' : 'approximate';
  const twValue = c.alpha < 1 ? `${tw.name}/${Math.round(c.alpha * 100)}` : tw.name;
  const name = slug(state.name);
  const rows = [
    ...['hex', 'rgb', 'hsl', 'hwb', 'lab', 'lch', 'oklab', 'oklch'].map(k => ({
      k, label: FORMAT_LABEL[k], value: C.FORMATS[k](c),
      extra: !inGamut && SRGB_FORMATS.includes(k) ? '<span class="tag warn" title="Gamut-mapped into sRGB">mapped</span>' : '',
    })),
    { k: 'p3', label: 'P3', value: C.FORMATS.p3(c) },
    {
      k: 'tw', label: 'Tailwind', value: twValue,
      extra: `<span class="meta"><span class="dot" style="background:${C.FORMATS.oklch(tw.color)}"></span><span class="tag" title="ΔE OK × 100, distance in OKLab">ΔE ${C.num(d, 2)} · ${closeness}</span></span>`,
    },
    { k: 'var', label: 'CSS var', value: `--color-${name}: ${C.FORMATS.oklch(c)};` },
  ];
  els.outputs.innerHTML = rows.map(r => `
    <li>
      <span class="k">${r.label}</span>
      <span class="v"><span>${esc(r.value)}</span> ${r.extra || ''}</span>
      <button type="button" class="copy" data-copy="${esc(r.value)}" aria-label="Copy ${r.label} value"><svg class="i"><use href="#i-copy"/></svg></button>
    </li>`).join('');
}

const fixed = (v, d) => String(+(+v).toFixed(d));
function setSlider(id, v, d) {
  const r = $('s-' + id), n = $('n-' + id);
  r.value = v;
  if (document.activeElement !== n) { n.value = fixed(v, d); n.removeAttribute('aria-invalid'); }
}
function gradient(stops) { return `linear-gradient(to right, ${stops.join(', ')})`; }
function stopsFor(fn, n) { return Array.from({ length: n }, (_, i) => C.FORMATS.hex(fn(i / (n - 1)))); }

function renderSliders() {
  const [L, Ch, H] = state.oklch;
  setSlider('ol', L * 100, 1); setSlider('oc', Ch, 3); setSlider('oh', H, 1);
  const [h, s, l] = state.hsl;
  setSlider('hh', h, 1); setSlider('hs', s, 1); setSlider('hl', l, 1);
  setSlider('a', state.color.alpha * 100, 0);

  // tracks, painted with gamut-mapped stops computed here (not by the browser)
  $('s-ol').style.setProperty('--track', gradient(stopsFor(t => C.fromOklch([t, Ch, H]), 9)));
  $('s-oc').style.setProperty('--track', gradient(stopsFor(t => C.fromOklch([L, t * 0.4, H]), 9)));
  $('s-oh').style.setProperty('--track', gradient(stopsFor(t => C.fromOklch([L, Ch, t * 360]), 13)));
  $('s-hh').style.setProperty('--track', gradient(stopsFor(t => C.fromSrgb(C.hslToSrgb([t * 360, s, l])), 13)));
  $('s-hs').style.setProperty('--track', gradient(stopsFor(t => C.fromSrgb(C.hslToSrgb([h, t * 100, l])), 5)));
  $('s-hl').style.setProperty('--track', gradient(stopsFor(t => C.fromSrgb(C.hslToSrgb([h, s, t * 100])), 5)));
  const hx = C.FORMATS.hex(opaque(state.color));
  $('s-a').style.setProperty('--track', `linear-gradient(to right, ${hx}00, ${hx})`);
}

let currentScale = [];
function renderScale(c) {
  currentScale = C.shadeScale(opaque(c));
  els.scale.innerHTML = currentScale.map(s => {
    const hx = C.FORMATS.hex(s.color);
    return `<li><button type="button" class="${s.anchor ? 'anchor' : ''}" data-step="${s.step}" style="background:${hx};color:${inkOn(s.color)}"
      title="${s.step}: ${hx} · ${C.FORMATS.oklch(s.color)}${s.anchor ? ' (your color)' : ''}"
      aria-label="Shade ${s.step}, ${hx}${s.anchor ? ', closest to your color' : ''}">${s.step}<span class="hx">${hx.slice(1)}</span></button></li>`;
  }).join('');
  renderExport();
}

function renderExport() {
  const name = slug(state.name);
  const val = s => state.exportVal === 'hex' ? C.FORMATS.hex(s.color) : C.FORMATS.oklch(s.color);
  let out;
  if (state.exportFmt === 'json') {
    out = JSON.stringify({ [name]: Object.fromEntries(currentScale.map(s => [s.step, val(s)])) }, null, 2);
  } else {
    const lines = currentScale.map(s => `  --color-${name}-${s.step}: ${val(s)};`).join('\n');
    out = state.exportFmt === 'theme' ? `@theme {\n${lines}\n}` : `:root {\n${lines}\n}`;
  }
  els.exportCode.textContent = out;
}

function contrastTile(el, c, ink, label) {
  const bg = opaque(c);
  const r = C.contrast(bg, ink === '#fff' ? white : black);
  const badge = (name, min) => `<span class="badge ${r >= min ? 'pass' : 'fail'}" title="${name} needs ${min}:1">${name}</span>`;
  el.style.background = C.FORMATS.hex(bg);
  el.style.color = ink;
  el.innerHTML = `<div class="who">${label}</div><div class="aa" aria-hidden="true">Aa</div>
    <div class="ratio">${(Math.floor(r * 100) / 100).toFixed(2)}:1</div>
    <div class="badges">${badge('AA', 4.5)}${badge('AA Large', 3)}${badge('AAA', 7)}</div>`;
  return r;
}
function renderContrast(c) {
  const rw = contrastTile(els.ctWhite, c, '#fff', 'White text');
  const rb = contrastTile(els.ctBlack, c, '#000', 'Black text');
  const fg = rw >= rb ? 'ffffff' : '000000';
  els.contrastLink.href = `https://afonsobranco.github.io/contrast-checker/#fg=${fg}&bg=${C.FORMATS.hex(opaque(c)).slice(1)}`;
  els.contrastNote.textContent = c.alpha < 1
    ? 'WCAG 2 ratio of white and black text on this color, ignoring its alpha.'
    : `WCAG 2 ratio of white and black text on this color. ${rw >= rb ? 'White' : 'Black'} reads better.`;
}

// ── share hash ───────────────────────────────────────────────────────────
function hashFor(c) {
  const text = els.input.value.trim();
  if (text.length <= 80 && C.parse(text)) {
    return /^#[0-9a-f]{3,8}$/i.test(text) ? text.slice(1).toLowerCase() : text.replace(/\s+/g, '_');
  }
  return C.inSrgb(c) ? C.FORMATS.hex(c).slice(1) : C.FORMATS.oklch(c).replace(/\s+/g, '_');
}
let lastHash = '';
function writeHash(c) {
  const h = '#' + hashFor(c);
  if (h === lastHash) return;
  lastHash = h;
  try { history.replaceState(null, '', h); } catch {}
}
function hashText() {
  let h = location.hash.slice(1);
  try { h = decodeURIComponent(h); } catch {}
  h = h.replace(/_/g, ' ').trim();
  return /^[0-9a-f]{3,8}$/i.test(h) ? '#' + h : h;
}
function readHash() {
  const h = hashText();
  const r = h && C.parse(h);
  return r ? { ...r, text: h } : null;
}
addEventListener('hashchange', () => {
  if (location.hash === lastHash) return;
  const r = readHash();
  if (r) setColor(r.color, { format: r.format, text: r.text });
});

// ── history ──────────────────────────────────────────────────────────────
const HISTORY_KEY = 'cc-history';
let historyTimer;
function scheduleHistory(now = false) {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(pushHistory, now ? 0 : 900);
}
function pushHistory() {
  const c = state.color;
  const text = els.input.value.trim();
  const value = C.parse(text) ? text : (C.inSrgb(c) ? C.FORMATS.hex(c) : C.FORMATS.oklch(c));
  const key = C.FORMATS.hex(c) + C.FORMATS.oklch(c);
  let list = store.get(HISTORY_KEY, []);
  if (!Array.isArray(list)) list = [];
  list = [{ value, key, css: C.FORMATS.oklch(c) }, ...list.filter(x => x && x.key !== key)].slice(0, 16);
  store.set(HISTORY_KEY, list);
  renderHistory(list);
}
function renderHistory(list = store.get(HISTORY_KEY, [])) {
  if (!Array.isArray(list)) list = [];
  els.history.innerHTML = list.map((x, i) => `<li><button type="button" data-history="${i}" title="${esc(x.value)}">
    <span class="dot" style="background:${esc(x.css)}"></span><span class="lbl">${esc(x.value)}</span></button></li>`).join('');
  els.historyEmpty.hidden = list.length > 0;
  $('clearHistory').hidden = list.length === 0;
}

// ── events ───────────────────────────────────────────────────────────────
els.input.addEventListener('input', () => {
  const r = C.parse(els.input.value);
  if (!r) {
    els.input.setAttribute('aria-invalid', 'true');
    els.status.textContent = els.input.value.trim() ? 'Not a color I recognise yet. Try #hex, rgb(), oklch(), a CSS name or blue-500.' : 'Type or paste a color.';
    els.status.classList.add('error');
    document.body.classList.add('stale');
    return;
  }
  els.input.removeAttribute('aria-invalid');
  document.body.classList.remove('stale');
  setColor(r.color, { from: 'input', format: r.format });
});
els.input.addEventListener('keydown', e => { if (e.key === 'Enter') scheduleHistory(true); });
els.input.addEventListener('blur', () => { if (!els.input.getAttribute('aria-invalid')) els.input.value = els.input.value.trim(); });

els.picker.addEventListener('input', () => {
  const c = C.parseHex(els.picker.value);
  c.alpha = state.color.alpha;
  setColor(c, { from: 'picker', format: 'hex', text: C.FORMATS.hex(c) });
});

// Number boxes: validate against the field's own min/max, say what is wrong, never clamp silently.
const FIELD_NAME = { ol: 'Lightness', oc: 'Chroma', oh: 'Hue', hh: 'Hue', hs: 'Saturation', hl: 'Lightness', a: 'Alpha' };
function checkNum(k) {
  const n = $('n-' + k);
  const v = n.value.trim() === '' ? NaN : Number(n.value.replace(',', '.'));
  const min = +n.min, max = +n.max;
  if (isNaN(v) || v < min || v > max) {
    n.setAttribute('aria-invalid', 'true');
    els.status.textContent = `${FIELD_NAME[k]} must be a number from ${min} to ${max}.`;
    els.status.classList.add('error');
    document.body.classList.add('stale');
    return null;
  }
  n.removeAttribute('aria-invalid');
  return v;
}
function numsOk(keys) {
  const vals = keys.map(checkNum);
  if (vals.some(v => v === null)) return null;
  document.body.classList.remove('stale');
  return vals;
}
function onOklch(source) {
  let L, Ch, H;
  if (source === 'num') {
    const v = numsOk(['ol', 'oc', 'oh']);
    if (!v) return;
    [L, Ch, H] = [v[0] / 100, v[1], v[2] % 360];
  } else {
    [L, Ch, H] = [+$('s-ol').value / 100, +$('s-oc').value, +$('s-oh').value];
    ['ol', 'oc', 'oh'].forEach(k => $('n-' + k).removeAttribute('aria-invalid'));
  }
  state.oklch = [L, Ch, H];
  const c = C.fromOklch([L, Ch, H], state.color.alpha);
  setColor(c, { from: 'oklch', format: 'oklch', text: C.FORMATS.oklch(c) });
}
function onHsl(source) {
  let h, s, l;
  if (source === 'num') {
    const v = numsOk(['hh', 'hs', 'hl']);
    if (!v) return;
    [h, s, l] = [v[0] % 360, v[1], v[2]];
  } else {
    [h, s, l] = [+$('s-hh').value, +$('s-hs').value, +$('s-hl').value];
    ['hh', 'hs', 'hl'].forEach(k => $('n-' + k).removeAttribute('aria-invalid'));
  }
  state.hsl = [h, s, l];
  const c = C.fromSrgb(C.hslToSrgb([h, s, l]), state.color.alpha);
  setColor(c, { from: 'hsl', format: 'hsl', text: C.FORMATS.hsl(c) });
}
function onAlpha(source) {
  let a;
  if (source === 'num') { const v = numsOk(['a']); if (!v) return; a = v[0]; }
  else { a = +$('s-a').value; $('n-a').removeAttribute('aria-invalid'); }
  const c = C.make(state.color.xyz, a / 100);
  const f = state.format;
  const text = C.FORMATS[f] ? C.FORMATS[f](c) : (C.inSrgb(c) ? C.FORMATS.hex(c) : C.FORMATS.oklch(c));
  setColor(c, { from: 'alpha', text });
}
['ol', 'oc', 'oh'].forEach(k => {
  $('s-' + k).addEventListener('input', () => onOklch('range'));
  $('n-' + k).addEventListener('change', () => onOklch('num'));
});
['hh', 'hs', 'hl'].forEach(k => {
  $('s-' + k).addEventListener('input', () => onHsl('range'));
  $('n-' + k).addEventListener('change', () => onHsl('num'));
});
$('s-a').addEventListener('input', () => onAlpha('range'));
$('n-a').addEventListener('change', () => onAlpha('num'));

// slider tabs (roving tabindex, arrow keys)
const tabs = [$('tab-oklch'), $('tab-hsl')];
function selectTab(tab) {
  tabs.forEach(t => {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  });
  store.set('cc-tab', tab.id);
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next); next.focus();
  });
});

// radio-style segmented controls
function radioGroup(id, key, storeKey) {
  const group = $(id);
  const buttons = [...group.querySelectorAll('button')];
  const sync = () => buttons.forEach(b => { const on = b.dataset.v === state[key]; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => { state[key] = b.dataset.v; store.set(storeKey, state[key]); sync(); renderExport(); });
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const n = buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
      n.click(); n.focus();
    });
  });
  if (!buttons.some(b => b.dataset.v === state[key])) state[key] = buttons[0].dataset.v;
  sync();
}
radioGroup('exportFmt', 'exportFmt', 'cc-export');
radioGroup('exportVal', 'exportVal', 'cc-export-val');

els.tokenName.value = state.name;
els.tokenName.addEventListener('input', () => {
  state.name = els.tokenName.value;
  store.set('cc-name', state.name);
  renderExport();
  renderOutputs(state.color, C.inSrgb(state.color));
});

// delegated clicks
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.copy != null) copy(t.dataset.copy, t);
  else if (t.dataset.example) {
    const r = C.parse(t.dataset.example);
    setColor(r.color, { format: r.format, text: t.dataset.example });
    scheduleHistory(true);
  } else if (t.dataset.step) {
    const s = currentScale.find(x => String(x.step) === t.dataset.step);
    const c = C.make(s.color.xyz, state.color.alpha);
    setColor(c, { format: 'oklch', text: C.FORMATS.oklch(c) });
    scheduleHistory(true);
  } else if (t.dataset.history != null) {
    const list = store.get(HISTORY_KEY, []);
    const x = list[+t.dataset.history];
    const r = x && C.parse(x.value);
    if (r) setColor(r.color, { format: r.format, text: x.value });
  }
});
$('exportCode').addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'a') { e.preventDefault(); getSelection().selectAllChildren(e.currentTarget); } });
$('exportCopy').addEventListener('click', e => copy(els.exportCode.textContent, null, 'Scale copied'));
$('gamutCopy').addEventListener('click', () => copy(els.gamutValue.textContent));
$('gamutUse').addEventListener('click', () => {
  const m = C.gamutMapSrgb(state.color);
  setColor(m, { format: 'oklch', text: C.FORMATS.oklch(m) });
  scheduleHistory(true);
});
$('shareBtn').addEventListener('click', async () => {
  if (navigator.share) {
    try { await navigator.share({ title: 'Color Converter', url: location.href }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copy(location.href, null, 'Link copied');
});
$('clearHistory').addEventListener('click', () => {
  const prev = store.get(HISTORY_KEY, []);
  store.del(HISTORY_KEY); renderHistory([]);
  toast('History cleared', () => { store.set(HISTORY_KEY, prev); renderHistory(prev); });
});

// ── boot ─────────────────────────────────────────────────────────────────
syncThemeUi();
const savedTab = store.get('cc-tab', 'tab-oklch');
selectTab($(savedTab) && tabs.includes($(savedTab)) ? $(savedTab) : tabs[0]);
renderHistory();
const fromHash = readHash();
if (fromHash) {
  setColor(fromHash.color, { format: fromHash.format, text: fromHash.text });
} else {
  const recent = store.get(HISTORY_KEY, [])?.[0];
  const r = recent && C.parse(recent.value);
  if (r) setColor(r.color, { format: r.format, text: recent.value });
  else setColor(state.color, { format: 'hex', text: '#3b82f6' });
}
clearTimeout(historyTimer); // opening the page is not a conversion

// Ask the browser to keep this app's saved data (only when installed, to avoid a prompt on first visit).
(async () => {
  try {
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (installed && navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch (_) {}
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
