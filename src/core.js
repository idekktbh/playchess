'use strict';
/* ===== core: utils, storage, settings, sound, engine bridge, profile ===== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
/* per-tab client id: two devices or tabs on one account must still be two different players */
const CID = (() => { const mk = () => Math.random().toString(36).slice(2, 10); try { let c = sessionStorage.getItem('gh:cid'); if (!c) { c = mk(); sessionStorage.setItem('gh:cid', c); } return c; } catch (e) { return mk(); } })();
const mem = {};
const store = {
  get(k, d) { try { const v = localStorage.getItem('gh:' + k); if (v !== null) return JSON.parse(v); } catch (e) { } return k in mem ? mem[k] : d; },
  set(k, v) { mem[k] = v; try { localStorage.setItem('gh:' + k, JSON.stringify(v)); } catch (e) { } }
};

/* ---------- colour helpers & themes ---------- */
const PRESETS = {
  violet: { name: 'Violet', bg: '#2a2b25', c1: '#32332d', c2: '#3b3c35', c3: '#8149af', board: 'violet', logo: '' },
  green: { name: 'Classic green', bg: '#312e2b', c1: '#21201d', c2: '#262522', c3: '#81b64c', board: 'green', logo: '#81b64c' },
  midnight: { name: 'Midnight', bg: '#101a2e', c1: '#17233f', c2: '#1d2c4d', c3: '#4f8cff', board: 'slate', logo: '#4f8cff' },
  rose: { name: 'Rose', bg: '#2b2226', c1: '#231b1f', c2: '#33282d', c3: '#c2587a', board: 'rose', logo: '#c2587a' },
  walnut: { name: 'Walnut', bg: '#2d2620', c1: '#241e19', c2: '#382f27', c3: '#b9854f', board: 'walnut', logo: '#c28a4f' },
  clean: { name: 'Clean white', bg: '#f3f5f9', c1: '#ffffff', c2: '#ffffff', c3: '#3b6df0', board: 'ice', logo: '#3b6df0' },
  glass: { name: 'Liquid glass', bg: '#f7f9fd', c1: '#ffffff', c2: '#ffffff', c3: '#2f7cf6', board: 'ice', logo: '#2f7cf6' },
  mono: { name: 'Graphite', bg: '#2a2a2a', c1: '#1c1c1c', c2: '#333333', c3: '#b8b8b8', board: 'ink', logo: '#b8b8b8' }
};
function parseHex(h) {
  h = String(h || '').trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map(x => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const toHex = rgb => '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function lum(rgb) { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(rgb[0]) + .7152 * f(rgb[1]) + .0722 * f(rgb[2]); }
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const onColor = rgb => lum(rgb) > .42 ? [24, 22, 28] : [255, 255, 255];
function applyTheme() {
  const T = S.colors, r = document.documentElement.style;
  const bg = parseHex(T.bg) || [42, 43, 37], c1 = parseHex(T.c1) || [129, 73, 175], c2 = parseHex(T.c2) || [141, 91, 183], c3 = parseHex(T.c3) || [154, 109, 191];
  const fg = onColor(c2), fg1 = onColor(c1), fgb = onColor(bg), fg3 = onColor(c3);
  const set = (k, v) => r.setProperty(k, Array.isArray(v) ? toHex(v) : v);
  set('--bg', bg); set('--rail', c1); set('--surface', c2); set('--surface2', c1); set('--accent', c3); set('--accent-dk', mixc(c3, [0, 0, 0], .32)); set('--accent-fg', fg3);
  set('--fg', fg); set('--mut', mixc(c2, fg, .78)); set('--line', mixc(c2, fg, .24)); set('--fg1', fg1); set('--mut1', mixc(c1, fg1, .74)); set('--fgb', fgb); set('--mutb', mixc(bg, fgb, .82));
  const light = lum(bg) > .5; r.setProperty('color-scheme', light ? 'light' : 'dark'); document.documentElement.dataset.look = light ? 'light' : 'dark'; document.documentElement.dataset.preset = S.preset || ''; setTimeout(() => { try { GlassFX.sync(); } catch (e) { } }, 0); if (typeof setIcons === 'function') setIcons(light);
  set('--row', c2); set('--row-dk', mixc(c2, [0, 0, 0], .4)); set('--gbg', mixc(c2, [0, 0, 0], .18)); set('--gfill', 'rgba(' + fg.join(',') + ',.2)'); set('--accent2', mixc(c3, fg, .25));
}

/* ---------- settings ---------- */
const S = Object.assign({ preset: 'violet', colors: Object.assign({}, PRESETS.violet), board: 'violet', pieces: 'flat', sound: true, legal: true, coords: true, autoQueen: false, anim: true, logo: '', v: 4 }, store.get('opts', {}));
if (S.v < 4) { S.v = 4; if (S.pieces === 'classic') S.pieces = 'flat'; if (S.preset === 'sunset') { S.preset = 'violet'; S.colors = Object.assign({}, PRESETS.violet); S.board = 'violet'; S.logo = ''; } }
if (S.pieces === 'classic') S.pieces = 'flat';
if (!S.colors || typeof S.colors !== 'object') S.colors = Object.assign({}, PRESETS.violet);
let PIMGS = store.get('pimgs', {});
function flatCss() { return Object.keys(FLAT).map(k => ':root[data-pieces="flat"] .pc[data-k="' + k + '"]{font-size:0;background:url("' + FLAT[k] + '") center/contain no-repeat;-webkit-text-stroke:0;text-shadow:none}').join('\n'); }
function injectPieceCss() {
  let st = document.getElementById('pimgcss'); if (!st) { st = document.createElement('style'); st.id = 'pimgcss'; document.head.appendChild(st); }
  st.textContent = flatCss() + '\n' + Object.keys(PIMGS).filter(k => /^[wb][KQRBNP]$/.test(k) && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(PIMGS[k])).map(k => ':root[data-pieces="custom"] .pc[data-k="' + k + '"]{font-size:0;background:url(' + PIMGS[k] + ') center/contain no-repeat;-webkit-text-stroke:0;text-shadow:none}').join('\n');
}
function savePimgs() { store.set('pimgs', PIMGS); injectPieceCss(); }
function saveS() { store.set('opts', S); applyLook(); }
/* ---------- logo recolour: only the purple parts take the chosen colour ---------- */
const LOGO = { orig: null, cache: {} };
function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hsl2rgb(h, s, l) { if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
function applyLogo() {
  const imgs = $$('img[data-logo]'); if (!imgs.length) return;
  if (!LOGO.orig) LOGO.orig = imgs[0].getAttribute('src');
  const t = parseHex(S.logo || ''), bgc = parseHex(S.colors.bg) || [42, 43, 37], light = lum(bgc) > .45, key = 'v2' + (t ? toHex(t) : '') + (light ? 'L' : 'D');
  /* look the images up again when applying: the recolour finishes after the page may have drawn new ones (e.g. right after a refresh) */
  const put = u => $$('img[data-logo]').forEach(i => { if (i.getAttribute('src') !== u) i.setAttribute('src', u); });
  if (LOGO.custom || (!t && !light)) return put(LOGO.orig);
  if (!LOGO.cache[key]) { const sv = store.get('logo2', null); if (sv && sv.k === key && sv.u) LOGO.cache[key] = sv.u; } // last recolour is kept, so a refresh shows it straight away
  if (LOGO.cache[key]) return put(LOGO.cache[key]);
  const im = new Image(); im.onload = () => {
    try {
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const x = cv.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, T = t ? rgb2hsl(t[0], t[1], t[2]) : null, R = [.768, .59, .6];
      const ss = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
      for (let i = 0; i < p.length; i += 4) {
        if (p[i + 3] < 8) continue;
        const mx = Math.max(p[i], p[i + 1], p[i + 2]), mn = Math.min(p[i], p[i + 1], p[i + 2]), chroma = (mx - mn) / 255, w = ss(.1, .3, chroma);
        if (w > 0 && T) {
          /* only coloured (purple) pixels move; white pixels are never touched, so no speckle */
          const [h, s, l] = rgb2hsl(p[i], p[i + 1], p[i + 2]);
          const o = hsl2rgb((T[0] + (h - R[0]) + 1) % 1, Math.max(0, Math.min(1, s * (T[1] / R[1]))), Math.max(0, Math.min(1, l + (T[2] - R[2]))));
          p[i] = p[i] * (1 - w) + o[0] * w; p[i + 1] = p[i + 1] * (1 - w) + o[1] * w; p[i + 2] = p[i + 2] * (1 - w) + o[2] * w;
        } else if (w === 0 && light && mn > 204) { p[i] = 28; p[i + 1] = 27; p[i + 2] = 33; }
      }
      x.putImageData(d, 0, 0); LOGO.cache[key] = cv.toDataURL('image/png'); put(LOGO.cache[key]); try { store.set('logo2', { k: key, u: LOGO.cache[key] }); } catch (e) { }
    } catch (e) { put(LOGO.orig); }
  }; im.src = LOGO.orig;
}
function applyLook() {
  const r = document.documentElement;
  r.dataset.board = S.board; r.dataset.pieces = S.pieces; r.dataset.coords = S.coords ? '1' : '0'; r.dataset.legal = S.legal ? '1' : '0';
  applyTheme(); injectPieceCss(); applyLogo();
}

/* ---------- profile ---------- */
const P = Object.assign({
  id: String(Math.floor(1e7 + Math.random() * 9e7)), nameSet: false, name: '', hue: Math.floor(Math.random() * 360),
  stats: { w: 0, l: 0, d: 0 }, joined: Date.now()
}, store.get('profile', {}));
if (!P.nameSet) P.name = P.id;
function saveP() { store.set('profile', P); }
/* ---------- ratings: Glicko, per time-control category (bullet / blitz / rapid) ----------
   Chess.com says it uses the Glicko system. Its exact constants are not published, so the numbers here follow the standard Glicko-1
   formulas and will not match chess.com to the point. */
const RATING = { start: 100, min: 100, rd0: 350, rdMin: 40, c: 34.6, q: Math.LN10 / 400 };
function ccCat(tc) { if (!tc) return 'rapid'; const t = tc.base + 40 * (tc.inc || 0); return t < 180 ? 'bullet' : t < 600 ? 'blitz' : 'rapid'; }
const CAT_NAME = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' };
/* on the website only signed-in accounts have a rating (everyone starts at 100); the artifact preview has no accounts, so it keeps local ratings */
function ratingsOn() { try { return !Acc.site || !!Acc.me; } catch (e) { return true; } }
function ratingOf(cat) { const x = ratingsOn() && P.ratings && P.ratings[cat]; return x ? x : { r: RATING.start, rd: RATING.rd0, n: 0, t: 0 }; }
/* rating deviation grows while you are away, up to the starting value */
function rdNow(x, now) { if (!x.t) return Math.min(RATING.rd0, x.rd); const days = Math.max(0, ((now || Date.now()) - x.t) / 864e5); return Math.min(RATING.rd0, Math.sqrt(x.rd * x.rd + RATING.c * RATING.c * days)); }
function gl_g(rd) { const q = RATING.q; return 1 / Math.sqrt(1 + 3 * q * q * rd * rd / (Math.PI * Math.PI)); }
function gl_E(r, rj, rdj) { return 1 / (1 + Math.pow(10, -gl_g(rdj) * (r - rj) / 400)); }
/* one game: returns the new { r, rd } for a player with rating r / deviation rd, against rj / rdj, score s = 1 | .5 | 0 */
function glicko(r, rd, rj, rdj, s) {
  const q = RATING.q, g = gl_g(rdj), E = gl_E(r, rj, rdj), d2 = 1 / (q * q * g * g * E * (1 - E));
  const k = q / (1 / (rd * rd) + 1 / d2), nr = r + k * g * (s - E), nrd = Math.sqrt(1 / (1 / (rd * rd) + 1 / d2));
  return { r: Math.min(typeof CFG !== 'undefined' ? CFG.v('ratingCeil', 3200) : 3200, Math.max(RATING.min, typeof CFG !== 'undefined' ? CFG.v('ratingFloor', 100) : 100, nr)), rd: Math.max(RATING.rdMin, Math.min(RATING.rd0, nrd)) };
}
/* what travels with a player into a game: picture + current rating in this category */
function ccPic() { return P.cc && P.cc.img ? { img: P.cc.img } : null; }
function ccInfo(tc) { const x = ratingOf(ccCat(tc)), o = ratingsOn() ? { r: Math.round(x.r), rd: Math.round(rdNow(x)) } : {}; if (P.cc && P.cc.img) o.img = P.cc.img; if (typeof Acc !== 'undefined' && Acc.me && Acc.me.u) o.u = Acc.me.u; return o; }
function ccTag(cc) { return cc ? (cc.r && CFG.v('showRatings', true) ? '<span class="ccr">(' + cc.r + ')</span>' : '') + (cc.u && typeof badgesHTML === 'function' ? badgesHTML(cc.u) : '') : ''; }
/* three tiles: Bullet / Blitz / Rapid. "?" marks a rating that is still provisional (few games / high deviation). */
function ratingTiles() {
  return '<div class="ratings">' + ['bullet', 'blitz', 'rapid'].map(c => { const x = ratingOf(c), prov = x.n < 1 || rdNow(x) > 110;
    return '<div class="rt rt-' + c + '"><span>' + CAT_NAME[c] + '</span><b>' + Math.round(x.r) + (prov ? '<em title="Provisional rating">?</em>' : '') + '</b><i>' + x.n + (x.n === 1 ? ' game' : ' games') + '</i></div>'; }).join('') + '</div>';
}
/* apply a finished rated game to the player's rating. Returns { cat, before, after, delta } or null. */
function applyRating(s) {
  if (s.ratingDone) return s.ratingChange || null; s.ratingDone = true;
  if (typeof CFG !== 'undefined' && CFG.flags.rated === false) return null;
  if (!ratingsOn()) return null;
  if (s.tainted || !s.rated || !s.tc || (s.kind !== 'bot' && s.kind !== 'friend') || s.status.why === 'aborted') return null;
  const o = s.outcome(); if (!o) return null;
  const opp = s.players[s.myColor === 'w' ? 'b' : 'w'], oc = opp.cc || {}, orating = +oc.r || RATING.start, ord = +oc.rd || (opp.bot ? 60 : RATING.rd0);
  const cat = ccCat(s.tc), x = ratingOf(cat), rd = rdNow(x), score = o === 'win' ? 1 : o === 'loss' ? 0 : .5;
  /* fixed points: a win is +8 (checkmate or otherwise), a loss is -8, any draw including stalemate is +4. Never below the floor. */
  const nx = glicko(x.r, rd, orating, ord, score), before = Math.round(x.r), pts = o === 'win' ? 8 : o === 'loss' ? -8 : 4, floor = Math.max(RATING.min, CFG.v('ratingFloor', RATING.min)), after = Math.min(CFG.v('ratingCeil', 3200), Math.max(floor, before + pts));
  nx.r = after;
  P.ratings = P.ratings || {}; P.ratings[cat] = { r: nx.r, rd: nx.rd, n: x.n + 1, t: Date.now() };
  saveP(); s.ratingChange = { cat, before, after, delta: after - before };
  if (typeof Acc !== 'undefined' && Acc.syncRatings) Acc.syncRatings();
  return s.ratingChange;
}
saveP();
let HISTORY = store.get('games', []);
function saveHistory() { HISTORY = HISTORY.slice(0, 80); store.set('games', HISTORY); }

function tcLabel(tc) { if (!tc) return 'Unlimited'; const m = tc.base / 60; return (m < 1 ? tc.base + 's' : (Number.isInteger(m) ? m : m.toFixed(1)) + '') + (tc.inc ? ' | ' + tc.inc : ' min'); }
function fmtClock(ms) {
  ms = Math.max(0, ms);
  if (ms < 10000) { const t = Math.floor(ms / 100); return '0:0' + Math.floor(t / 10) + '.' + (t % 10); }
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0') : m + ':' + String(x).padStart(2, '0');
}
function ago(t) { const d = (Date.now() - t) / 1000; if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago'; if (d < 86400) return Math.floor(d / 3600) + ' h ago'; return Math.floor(d / 86400) + ' d ago'; }

/* ---------- toast / modal ---------- */
function toast(msg, ms) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.classList.add('out'), ms || 2600); setTimeout(() => t.remove(), (ms || 2600) + 400);
}
function openModal(o) {
  const host = $('#modal'); host.hidden = false;
  host.innerHTML = '<div class="mcard" role="dialog" aria-modal="true"><h3>' + esc(o.title || '') + '</h3><div class="mbody">' + (o.body || '') + '</div><div class="mact"></div></div>';
  const close = () => { host.hidden = true; host.innerHTML = ''; if (o.onClose) o.onClose(); };
  const act = $('.mact', host);
  for (const a of (o.actions || [{ label: 'Close' }])) {
    const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
    b.onclick = () => { if (a.fn) { const r = a.fn(host); if (r === false) return; } close(); }; act.appendChild(b);
  }
  host.onclick = e => { if (e.target === host && !o.sticky) close(); };
  return close;
}

/* ---------- sound ---------- */
let AC = null;
function tone(f, d, type, vol, delay) {
  if (!S.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, (vol || 0.15) * (S.vol === undefined ? .7 : S.vol) / .7 * .7), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) { }
}
const SFXBUF = {};
function sfx(name, vol) {
  if (!S.sound) return false;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    const play = buf => { const s = AC.createBufferSource(), g = AC.createGain(); g.gain.value = (vol || 1) * (S.vol === undefined ? .7 : S.vol); s.buffer = buf; s.connect(g); g.connect(AC.destination); s.start(); };
    if (SFXBUF[name]) { play(SFXBUF[name]); return true; }
    if (SFXBUF[name] === false || !SFX[name]) return false;
    const bin = atob(SFX[name].split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const done = b => { SFXBUF[name] = b; play(b); };
    const p = AC.decodeAudioData(u8.buffer, done, () => { SFXBUF[name] = false; });
    if (p && p.catch) p.catch(() => { SFXBUF[name] = false; });
    return true;
  } catch (e) { return false; }
}
function preloadSfx() { if (!S.sound) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); for (const n of Object.keys(SFX)) { if (SFXBUF[n] !== undefined) continue; const bin = atob(SFX[n].split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); SFXBUF[n] = null; const ok = b => { SFXBUF[n] = b; }, no = () => { SFXBUF[n] = false; }; const p = AC.decodeAudioData(u8.buffer, ok, no); if (p && p.catch) p.catch(no); } } catch (e) { } }
document.addEventListener('pointerdown', function once() { preloadSfx(); document.removeEventListener('pointerdown', once); }, { passive: true });
const Snd = {
  move() { if (!sfx('move')) { tone(380, .06, 'triangle', .18); tone(190, .08, 'sine', .12); } },
  opp() { if (!sfx('opp')) Snd.move(); },
  cap() { if (!sfx('capture')) { tone(240, .1, 'square', .1); tone(120, .14, 'triangle', .18); } },
  check() { if (!sfx('check')) { tone(660, .1, 'triangle', .14); tone(880, .12, 'triangle', .12, .08); } },
  castle() { if (!sfx('castle')) { Snd.move(); setTimeout(Snd.move, 90); } },
  promote() { if (!sfx('promote')) Snd.cap(); },
  start() { tone(520, .1, 'sine', .14); tone(780, .14, 'sine', .14, .1); },
  end() { tone(520, .16, 'sine', .15); tone(390, .16, 'sine', .15, .16); tone(260, .3, 'sine', .15, .32); },
  win() { tone(520, .12, 'sine', .15); tone(660, .12, 'sine', .15, .12); tone(880, .24, 'sine', .15, .24); },
  low() { tone(900, .05, 'square', .06); },
  ok() { tone(700, .08, 'sine', .12); tone(1000, .1, 'sine', .12, .07); },
  bad() { tone(200, .18, 'sawtooth', .08); }
};
/* figurine notation: N -> knight symbol etc. */
const FIGS = { K: '\u2654', Q: '\u2655', R: '\u2656', B: '\u2657', N: '\u2658' };
function FIG(san) { const f = FIGS[san[0]]; return f ? '<span class="fg">' + f + '\uFE0E</span>' + esc(san.slice(1)) : esc(san); }

/* ---------- engine bridge (web worker with main-thread fallback) ---------- */
class EngineBridge {
  constructor() { this.id = 0; this.pending = new Map(); this.w = null; this.init(); }
  init() {
    try {
      const src = $('#engine-src').textContent + '\nonmessage=function(e){var d=e.data;var p=fromFEN(d.fen);var r=bestMove(p,d.o);postMessage({id:d.id,uci:(r&&r.move)?uci(r.move):null,score:r?r.score:0,depth:r?r.depth:0,all:r?r.all:null});};';
      this.w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.w.onmessage = e => { const p = this.pending.get(e.data.id); if (p) { this.pending.delete(e.data.id); p.res(e.data); } };
      this.w.onerror = () => { this.w = null; const all = [...this.pending.values()]; this.pending.clear(); for (const p of all) this.local(p); };
    } catch (e) { this.w = null; }
  }
  local(p) { setTimeout(() => { let r = null; try { r = bestMove(fromFEN(p.fen), p.o); } catch (e) { } p.res({ uci: r && r.move ? uci(r.move) : null, score: r ? r.score : 0, depth: r ? r.depth : 0, all: r ? r.all : null }); }, 20); }
  best(fen, o) {
    return new Promise(res => {
      const id = ++this.id, p = { fen, o: o || {}, res };
      if (this.w) { this.pending.set(id, p); this.w.postMessage({ id, fen, o: p.o }); } else this.local(p);
    });
  }
}
const EngPlay = new EngineBridge(), EngAnalysis = new EngineBridge();

function scoreText(cp, whiteView) {
  if (Math.abs(cp) > 29000) { const n = Math.ceil((30000 - Math.abs(cp)) / 2); return (cp > 0 ? '' : '-') + 'M' + Math.max(1, n); }
  const v = cp / 100; return (v > 0 ? '+' : '') + v.toFixed(1);
}
function sideScoreToWhite(score, turn) { return turn === 'w' ? score : -score; }
function barPct(cpWhite) { return 50 + 50 * (2 / (1 + Math.exp(-cpWhite / 330)) - 1); }

/* ---------- bots ---------- */
function botLevel(r) {
  if (r < 600) return { depth: 1, ms: 300, noise: 260 };
  if (r < 900) return { depth: 2, ms: 500, noise: 160 };
  if (r < 1200) return { depth: 2, ms: 700, noise: 80 };
  if (r < 1500) return { depth: 3, ms: 900, noise: 45 };
  if (r < 1800) return { depth: 3, ms: 1200, noise: 0 };
  return { depth: 4, ms: 1800, noise: 0 };
}
function makeBot(strength) {
  const r = strength || pick([500, 800, 1100, 1400, 1700]);
  return { name: String(Math.floor(1e7 + Math.random() * 9e7)), level: botLevel(r), bot: true, hue: Math.floor(Math.random() * 360), rating: r, cc: { r: r, rd: 60 } };
}
const COMPUTER_LEVELS = [
  { n: 1, rating: 400, name: 'Beginner' }, { n: 2, rating: 700, name: 'Casual' }, { n: 3, rating: 1000, name: 'Club' }, { n: 4, rating: 1300, name: 'Regular' },
  { n: 5, rating: 1600, name: 'Strong' }, { n: 6, rating: 1900, name: 'Expert' }
];


/* ---------- away detection: no touch, key or scroll anywhere on the page for AWAY_MS ---------- */
let StaffHook = null; /* set only for admin accounts, by the staff payload; null for everyone else */
const awayMs = () => (typeof CFG !== 'undefined' ? CFG.v('awaySecs', 120) : 120) * 1000;
const Away = {
  last: Date.now(),
  touch() { this.last = Date.now(); },
  is() { return Date.now() - this.last >= awayMs(); },
  since() { return this.last + awayMs(); }
};
['pointerdown', 'pointermove', 'mousedown', 'touchstart', 'touchmove', 'keydown', 'wheel', 'scroll', 'click'].forEach(ev => window.addEventListener(ev, () => Away.touch(), { passive: true, capture: true }));
window.addEventListener('focus', () => Away.touch());
document.addEventListener('visibilitychange', () => { if (!document.hidden) Away.touch(); });
