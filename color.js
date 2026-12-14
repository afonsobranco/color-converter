// Color math, following the CSS Color Module Level 4 sample code.
// The canonical form is CIE XYZ (D65) + alpha; every other space converts through it.
// No computed styles are read back: everything here is plain arithmetic.

import { NAMED } from './named.js';
import { TW, TW_SHADES } from './tailwind.js';

// ── matrices ─────────────────────────────────────────────────────────────
// RGB→XYZ and Bradford matrices are derived from the CSS Color 4 chromaticities,
// and inverses are computed numerically, so every round trip is exact to float precision.
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [C / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}
const mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const mmul = (a, b) => a.map(r => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const xy2XYZ = ([x, y]) => [x / y, 1, (1 - x - y) / y];
const D65 = xy2XYZ([0.3127, 0.329]);
const D50 = xy2XYZ([0.3457, 0.3585]);
function rgbMatrix(primaries) {
  const P = primaries.map(xy2XYZ);              // columns: R, G, B
  const cols = [[P[0][0], P[1][0], P[2][0]], [P[0][1], P[1][1], P[2][1]], [P[0][2], P[1][2], P[2][2]]];
  const S = mul(inv3(cols), D65);
  return cols.map(r => r.map((v, j) => v * S[j]));
}
const M_SRGB_XYZ = rgbMatrix([[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]]);
const M_P3_XYZ = rgbMatrix([[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]]);
const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
const M_D65_D50 = (() => {
  const s = mul(BRADFORD, D50), d = mul(BRADFORD, D65);
  return mmul(inv3(BRADFORD), mmul([[s[0] / d[0], 0, 0], [0, s[1] / d[1], 0], [0, 0, s[2] / d[2]]], BRADFORD));
})();
const M_XYZ_LMS = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const M_LMS_OKLAB = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];
const M_XYZ_SRGB = inv3(M_SRGB_XYZ);
const M_XYZ_P3 = inv3(M_P3_XYZ);
const M_D50_D65 = inv3(M_D65_D50);
const M_OKLAB_LMS = inv3(M_LMS_OKLAB);
const M_LMS_XYZ = inv3(M_XYZ_LMS);


// ── transfer functions ───────────────────────────────────────────────────
const toLinear = c => { const a = Math.abs(c); return a <= 0.04045 ? c / 12.92 : Math.sign(c) * ((a + 0.055) / 1.055) ** 2.4; };
const toGamma = c => { const a = Math.abs(c); return a > 0.0031308 ? Math.sign(c) * (1.055 * a ** (1 / 2.4) - 0.055) : 12.92 * c; };

// ── space ↔ XYZ D65 ──────────────────────────────────────────────────────
export const srgbToXyz = rgb => mul(M_SRGB_XYZ, rgb.map(toLinear));
export const xyzToSrgb = xyz => mul(M_XYZ_SRGB, xyz).map(toGamma);
export const srgbLinearToXyz = rgb => mul(M_SRGB_XYZ, rgb);
export const xyzToSrgbLinear = xyz => mul(M_XYZ_SRGB, xyz);
export const p3ToXyz = rgb => mul(M_P3_XYZ, rgb.map(toLinear));
export const xyzToP3 = xyz => mul(M_XYZ_P3, xyz).map(toGamma);

const E = 216 / 24389, K = 24389 / 27;
export function xyzToLab(xyz) {
  const d50 = mul(M_D65_D50, xyz);
  const f = d50.map((v, i) => { const x = v / D50[i]; return x > E ? Math.cbrt(x) : (K * x + 16) / 116; });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
export function labToXyz([L, a, b]) {
  const f1 = (L + 16) / 116, f0 = a / 500 + f1, f2 = f1 - b / 200;
  const x = f0 ** 3 > E ? f0 ** 3 : (116 * f0 - 16) / K;
  const y = L > K * E ? ((L + 16) / 116) ** 3 : L / K;
  const z = f2 ** 3 > E ? f2 ** 3 : (116 * f2 - 16) / K;
  return mul(M_D50_D65, [x * D50[0], y * D50[1], z * D50[2]]);
}
export const xyzToOklab = xyz => mul(M_LMS_OKLAB, mul(M_XYZ_LMS, xyz).map(Math.cbrt));
export const oklabToXyz = lab => mul(M_LMS_XYZ, mul(M_OKLAB_LMS, lab).map(v => v ** 3));

export function toPolar([L, a, b]) {
  const C = Math.hypot(a, b);
  let H = Math.atan2(b, a) * 180 / Math.PI;
  if (H < 0) H += 360;
  return [L, C, H];
}
export function fromPolar([L, C, H]) {
  const r = (H || 0) * Math.PI / 180;
  return [L, C * Math.cos(r), C * Math.sin(r)];
}

export function hslToSrgb([h, s, l]) {
  s /= 100; l /= 100; h = ((h % 360) + 360) % 360;
  const f = n => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
export function srgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0, s = 0; const l = (min + max) / 2;
  if (d > 1e-7) {
    s = l === 0 || l === 1 ? 0 : (max - l) / Math.min(l, 1 - l);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  if (s < 0) { h += 180; s = Math.abs(s); }
  if (h >= 360) h -= 360;
  return [h, s * 100, l * 100];
}
export function hwbToSrgb([h, w, b]) {
  w /= 100; b /= 100;
  if (w + b >= 1) { const g = w / (w + b); return [g, g, g]; }
  return hslToSrgb([h, 100, 50]).map(c => c * (1 - w - b) + w);
}
export function srgbToHwb(rgb) {
  const [h] = srgbToHsl(rgb);
  return [h, Math.min(...rgb) * 100, (1 - Math.max(...rgb)) * 100];
}

// ── the color object ─────────────────────────────────────────────────────
// { xyz: [x,y,z] D65, alpha: 0..1 }
export const make = (xyz, alpha = 1) => ({ xyz, alpha: clamp01(alpha) });
export const fromSrgb = (rgb, a) => make(srgbToXyz(rgb), a);
export const fromOklch = (lch, a) => make(oklabToXyz(fromPolar(lch)), a);
export const toSrgb = c => xyzToSrgb(c.xyz);
export const toOklab = c => xyzToOklab(c.xyz);
export const toOklch = c => toPolar(toOklab(c));
export const toLab = c => xyzToLab(c.xyz);
export const toLch = c => toPolar(toLab(c));
export const toP3 = c => xyzToP3(c.xyz);

function clamp01(v) { return Math.min(1, Math.max(0, v)); }

const GAMUT_EPS = 0.0005;
export const inSrgb = c => toSrgb(c).every(v => v >= -GAMUT_EPS && v <= 1 + GAMUT_EPS);
export const inP3 = c => toP3(c).every(v => v >= -GAMUT_EPS && v <= 1 + GAMUT_EPS);

export function deltaEOK(c1, c2) {
  const a = toOklab(c1), b = toOklab(c2);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

// CSS Color 4 gamut mapping (binary search on OKLCH chroma, keeping L and H,
// stopping once the clipped colour is within a JND of the chroma-reduced one).
export function gamutMapSrgb(c) {
  if (inSrgb(c)) return make(srgbToXyz(toSrgb(c).map(clamp01)), c.alpha);
  const [L, C, H] = toOklch(c);
  if (L >= 1) return fromSrgb([1, 1, 1], c.alpha);
  if (L <= 0) return fromSrgb([0, 0, 0], c.alpha);
  const JND = 0.02, EPS = 0.0001;
  const clip = x => fromSrgb(toSrgb(x).map(clamp01), x.alpha);
  let current = fromOklch([L, C, H], c.alpha);
  let clipped = clip(current);
  if (deltaEOK(clipped, current) < JND) return clipped;
  let min = 0, max = C, minInGamut = true;
  while (max - min > EPS) {
    const chroma = (min + max) / 2;
    current = fromOklch([L, chroma, H], c.alpha);
    if (minInGamut && inSrgb(current)) { min = chroma; continue; }
    clipped = clip(current);
    const e = deltaEOK(clipped, current);
    if (e < JND) {
      if (JND - e < EPS) return clipped;
      minInGamut = false; min = chroma;
    } else max = chroma;
  }
  return clipped;
}

// WCAG 2.x relative luminance & contrast (on the sRGB-mapped colour).
export function luminance(c) {
  const [r, g, b] = toSrgb(gamutMapSrgb(c)).map(clamp01).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(c1, c2) {
  const a = luminance(c1), b = luminance(c2);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ── parsing ──────────────────────────────────────────────────────────────
const NUM = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|grad|turn)?$/i;
function tok(s) {
  if (/^none$/i.test(s)) return { v: 0, unit: '', none: true };
  const m = s.match(NUM);
  if (!m) return null;
  return { v: parseFloat(m[1]), unit: (m[2] || '').toLowerCase() };
}
const hue = t => {
  switch (t.unit) {
    case 'rad': return t.v * 180 / Math.PI;
    case 'grad': return t.v * 0.9;
    case 'turn': return t.v * 360;
    case '': case 'deg': return t.v;
    default: return NaN;
  }
};
// number, or percentage mapped onto `ref` (100% === ref)
const val = (t, ref) => t.unit === '%' ? t.v / 100 * ref : t.unit === '' ? t.v : NaN;
const alphaOf = t => t ? clamp01(t.unit === '%' ? t.v / 100 : t.v) : 1;

function splitArgs(body) {
  const slash = body.split('/');
  if (slash.length > 2) return null;
  const main = slash[0].trim().split(/[\s,]+/).filter(Boolean).map(tok);
  let alpha = slash[1] != null ? tok(slash[1].trim()) : null;
  if (slash[1] != null && !alpha) return null;
  if (!alpha && main.length === 4) alpha = main.pop(); // legacy rgba(r, g, b, a)
  if (main.length !== 3 || main.some(t => !t)) return null;
  return { main, alpha };
}

const SPACES = {
  rgb: ({ main }) => {
    const rgb = main.map(t => val(t, 255) / 255);
    // CSS clamps rgb() channels at parse time, so rgb(300 0 0) is plain red, not a gamut-mapped colour
    return rgb.some(isNaN) ? null : fromSrgb(rgb.map(clamp01));
  },
  hsl: ({ main: [h, s, l] }) => {
    const v = [hue(h), s.v, l.v];
    if (v.some(isNaN) || (s.unit && s.unit !== '%') || (l.unit && l.unit !== '%')) return null;
    return fromSrgb(hslToSrgb(v));
  },
  hwb: ({ main: [h, w, b] }) => {
    const v = [hue(h), w.v, b.v];
    if (v.some(isNaN) || (w.unit && w.unit !== '%') || (b.unit && b.unit !== '%')) return null;
    return fromSrgb(hwbToSrgb(v));
  },
  lab: ({ main: [L, a, b] }) => {
    const v = [Math.max(0, val(L, 100)), val(a, 125), val(b, 125)];
    return v.some(isNaN) ? null : make(labToXyz(v));
  },
  lch: ({ main: [L, C, H] }) => {
    const v = [Math.max(0, val(L, 100)), Math.max(0, val(C, 150)), hue(H)];
    return v.some(isNaN) ? null : make(labToXyz(fromPolar(v)));
  },
  oklab: ({ main: [L, a, b] }) => {
    const v = [clamp01(val(L, 1)), val(a, 0.4), val(b, 0.4)];
    return v.some(isNaN) ? null : make(oklabToXyz(v));
  },
  oklch: ({ main: [L, C, H] }) => {
    const v = [clamp01(val(L, 1)), Math.max(0, val(C, 0.4)), hue(H)];
    return v.some(isNaN) ? null : make(oklabToXyz(fromPolar(v)));
  },
};
SPACES.rgba = SPACES.rgb; SPACES.hsla = SPACES.hsl;

const COLOR_FN = {
  srgb: srgbToXyz, 'srgb-linear': srgbLinearToXyz, 'display-p3': p3ToXyz,
  xyz: v => v, 'xyz-d65': v => v, 'xyz-d50': v => mul(M_D50_D65, v),
};

export function parseHex(s) {
  const m = s.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length <= 4) h = [...h].map(c => c + c).join('');
  const n = [0, 2, 4, 6].map(i => parseInt(h.slice(i, i + 2) || 'ff', 16) / 255);
  return fromSrgb(n.slice(0, 3), n[3]);
}

export function tailwind(name, shade) {
  const list = TW[name];
  const i = TW_SHADES.indexOf(+shade);
  if (!list || i < 0) return null;
  const [L, C, H] = list.split(',')[i].split(' ').map(Number);
  return fromOklch([L / 100, C, H]);
}

/** Parse any supported colour string. Returns { color, format } or null. */
export function parse(input) {
  let s = String(input || '').trim().toLowerCase().replace(/;$/, '').trim();
  if (!s) return null;

  const hex = parseHex(s);
  if (hex) return { color: hex, format: 'hex' };

  if (s === 'transparent') return { color: fromSrgb([0, 0, 0], 0), format: 'named' };
  const nm = s.replace(/\s+/g, '');
  if (NAMED[nm]) return { color: parseHex(NAMED[nm]), format: 'named' };

  // Tailwind: blue-500, bg-blue-500, blue-500/50, --color-blue-500, var(--color-blue-500)
  const tw = s.replace(/^var\((.*)\)$/, '$1')
    .match(/^(?:tw[:\s]+)?(?:(?:bg|text|border|fill|stroke|ring|outline|decoration|from|via|to|shadow|accent|caret|divide|--color)-)?([a-z]+)-(\d{2,3})(?:\s*\/\s*(\d{1,3}))?$/);
  if (tw) {
    const c = tailwind(tw[1], tw[2]);
    if (c) { if (tw[3] != null) c.alpha = clamp01(+tw[3] / 100); return { color: c, format: 'tailwind' }; }
  }

  const fn = s.match(/^([a-z-]+)\s*\(\s*(.*)\s*\)$/);
  if (fn) {
    const [, name, body] = fn;
    if (name === 'color') {
      const m = body.match(/^([a-z0-9-]+)\s+(.*)$/);
      if (!m || !COLOR_FN[m[1]]) return null;
      const args = splitArgs(m[2]);
      if (!args) return null;
      const v = args.main.map(t => val(t, 1));
      if (v.some(isNaN)) return null;
      return { color: make(COLOR_FN[m[1]](v), alphaOf(args.alpha)), format: m[1] === 'display-p3' ? 'p3' : 'color' };
    }
    if (!SPACES[name]) return null;
    const args = splitArgs(body);
    if (!args) return null;
    const c = SPACES[name](args);
    if (!c) return null;
    c.alpha = alphaOf(args.alpha);
    return { color: c, format: name.replace(/a$/, '') === 'rgb' ? 'rgb' : name.replace(/^(hsl)a$/, '$1') };
  }

  // Bare "59 130 246" or "59, 130, 246" → rgb
  if (/^[\d.\s,/%]+$/.test(s)) {
    const r = parse(`rgb(${s})`);
    if (r) return r;
  }
  return null;
}

// ── formatting ───────────────────────────────────────────────────────────
export function num(n, d = 2) {
  const v = +(+n).toFixed(d);
  return Object.is(v, -0) ? '0' : String(v);
}
const alphaPart = a => a < 1 ? ` / ${num(a, 3)}` : '';
const hueOr0 = (C, H, eps) => C < eps ? 0 : H;
const hueStr = (h, d = 1) => num(+num(h, d) % 360, d);

export function hex(c) {
  const rgb = toSrgb(gamutMapSrgb(c)).map(v => Math.round(clamp01(v) * 255));
  if (c.alpha < 1) rgb.push(Math.round(c.alpha * 255));
  return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
}
export const srgbBytes = c => toSrgb(gamutMapSrgb(c)).map(v => clamp01(v) * 255);

export const FORMATS = {
  hex,
  rgb: c => `rgb(${srgbBytes(c).map(v => num(v, 0)).join(' ')}${alphaPart(c.alpha)})`,
  hsl: c => {
    const [h, s, l] = srgbToHsl(toSrgb(gamutMapSrgb(c)).map(clamp01));
    return `hsl(${hueStr(hueOr0(s, h, 0.01))} ${num(s, 1)}% ${num(l, 1)}%${alphaPart(c.alpha)})`;
  },
  hwb: c => {
    const [h, w, b] = srgbToHwb(toSrgb(gamutMapSrgb(c)).map(clamp01));
    return `hwb(${hueStr(w + b >= 99.99 ? 0 : h)} ${num(w, 1)}% ${num(b, 1)}%${alphaPart(c.alpha)})`;
  },
  lab: c => { const [L, a, b] = toLab(c); return `lab(${num(L, 2)}% ${num(a, 2)} ${num(b, 2)}${alphaPart(c.alpha)})`; },
  lch: c => { const [L, C, H] = toLch(c); return `lch(${num(L, 2)}% ${num(C, 2)} ${hueStr(hueOr0(C, H, 0.05))}${alphaPart(c.alpha)})`; },
  oklab: c => { const [L, a, b] = toOklab(c); return `oklab(${num(L * 100, 2)}% ${num(a, 4)} ${num(b, 4)}${alphaPart(c.alpha)})`; },
  oklch: c => { const [L, C, H] = toOklch(c); return `oklch(${num(L * 100, 2)}% ${num(C, 3)} ${hueStr(hueOr0(C, H, 0.0005))}${alphaPart(c.alpha)})`; },
  p3: c => `color(display-p3 ${toP3(c).map(v => num(v, 4)).join(' ')}${alphaPart(c.alpha)})`,
};

// ── Tailwind nearest ─────────────────────────────────────────────────────
let TW_CACHE;
function twList() {
  if (TW_CACHE) return TW_CACHE;
  TW_CACHE = [{ name: 'black', c: fromSrgb([0, 0, 0]) }, { name: 'white', c: fromSrgb([1, 1, 1]) }];
  for (const fam of Object.keys(TW)) TW_SHADES.forEach(s => TW_CACHE.push({ name: `${fam}-${s}`, c: tailwind(fam, s) }));
  TW_CACHE.forEach(t => (t.lab = toOklab(t.c)));
  return TW_CACHE;
}
export function nearestTailwind(c) {
  const lab = toOklab(c);
  let best = null, bestD = Infinity;
  for (const t of twList()) {
    const d = Math.hypot(lab[0] - t.lab[0], lab[1] - t.lab[1], lab[2] - t.lab[2]);
    if (d < bestD) { bestD = d; best = t; }
  }
  return { name: best.name, color: best.c, deltaE: bestD };
}

// ── shade scale ──────────────────────────────────────────────────────────
export const SCALE = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
// Lightness and relative chroma per step, averaged from Tailwind's chromatic palettes.
const SCALE_L = [0.975, 0.94, 0.89, 0.82, 0.72, 0.64, 0.56, 0.49, 0.42, 0.37, 0.27];
const SCALE_C = [0.08, 0.18, 0.32, 0.55, 0.82, 1, 1.03, 0.95, 0.8, 0.64, 0.45];

/** 11-step OKLCH scale. The input colour lands exactly on the step nearest its lightness. */
export function shadeScale(c) {
  const [L, C, H] = toOklch(c);
  let anchor = 0;
  SCALE_L.forEach((l, i) => { if (Math.abs(l - L) < Math.abs(SCALE_L[anchor] - L)) anchor = i; });
  const first = SCALE_L[0], last = SCALE_L[SCALE_L.length - 1];
  return SCALE.map((step, i) => {
    // Steps lighter than the anchor run from L up to the default 50 lightness,
    // darker ones from L down to the default 950, keeping the default curve's spacing.
    let l = L;
    if (i < anchor) l = L + (first - L) * (SCALE_L[i] - SCALE_L[anchor]) / (first - SCALE_L[anchor]);
    else if (i > anchor) l = L - (L - last) * (SCALE_L[anchor] - SCALE_L[i]) / (SCALE_L[anchor] - last);
    const ch = C * SCALE_C[i] / SCALE_C[anchor];
    const raw = fromOklch([l, ch, H], c.alpha);
    return { step, anchor: i === anchor, color: gamutMapSrgb(raw) };
  });
}
