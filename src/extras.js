'use strict';
/* ===== Final touches: pre-moves glue, effects, haptics, sound settings, appearance, shortcuts, sharing, rating graph, empty states ===== */
const Fx = {
  seen: new WeakMap(), lastSec: -1, t0: Date.now(),
  reduced() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } },
  on(k, d) { return S[k] === undefined ? d : !!S[k]; },

  /* ---------- haptics: Vibration API where it exists, the iOS 18 switch trick elsewhere ---------- */
  buzzEl: null,
  buzz(p) {
    if (!this.on('haptics', true)) return;
    try { if (navigator.vibrate && navigator.vibrate(p)) return; } catch (e) { }
    try {
      if (!this.buzzEl) { const l = document.createElement('label'); l.setAttribute('aria-hidden', 'true'); l.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden'; l.innerHTML = '<input type="checkbox" switch>'; document.body.appendChild(l); this.buzzEl = l; }
      this.buzzEl.click();
    } catch (e) { }
  },

  /* ---------- called after every board refresh in a game ---------- */
  sync(Pl, s, inter) {
    const b = Pl.board; if (!b || !s) return;
    /* pre-moves */
    const mine = s.myColor;
    const elig = this.on('premove', true) && ['bot', 'computer', 'friend'].includes(s.kind) && !!mine && !s.status.over && s.view === null && inter === null && s.pos.turn !== mine;
    if (elig) { b.premove = true; b.interactive = mine; b.lm = b.legalFor(b.pos); } else b.premove = false;
    if (b.pre) {
      if (inter === mine && s.pos.turn === mine && !s.status.over && s.view === null) {
        const pr = b.pre; b.pre = null;
        const m = legal(clonePos(s.pos)).find(x => x.f === pr.f && x.t === pr.t && (pr.pr ? x.pr === pr.pr : !x.pr));
        if (m) setTimeout(() => { if (Play.sess === s && !s.status.over && s.pos.turn === mine && s.view === null) Play.userMove(m); }, 140); else b.render();
      } else if (!elig) { b.pre = null; b.render(); }
    }
    /* capture ripple, checkmate pulse, confetti */
    const n = s.moves.length, was = this.seen.get(s);
    this.seen.set(s, n);
    const sq = i => b.grid.querySelector('.sq[data-i="' + i + '"]'), add = (i, c) => { const e = sq(i); if (e) { const x = document.createElement('i'); x.className = c; e.appendChild(x); setTimeout(() => x.remove(), 1400); } };
    if (!this.reduced() && s.view === null && was !== undefined && n > was) {
      const m = s.moves[n - 1];
      if (m && m.cap) add(m.mv.t, 'rip');
    }
    if (s.status.over && s.status.why === 'checkmate' && !s._mp && s.view === null) {
      s._mp = true; const ks = s.pos.k[s.pos.turn]; if (ks >= 0 && !this.reduced()) add(ks, 'matepulse');
      this.buzz([40, 50, 40]);
    }
    if (s.status.over && !s._cf && s.view === null) {
      s._cf = true;
      const win = (s.status.res === '1-0' && mine === 'w') || (s.status.res === '0-1' && mine === 'b');
      if (win && ['bot', 'computer', 'friend'].includes(s.kind) && this.on('confetti', true) && !this.reduced()) this.confetti();
    }
  },

  /* ---------- low time: red clock and a soft tick under ten seconds ---------- */
  tick(s) {
    if (!s || !s.tc || !s.myColor) return;
    const rem = s.remaining(s.myColor), low = !s.status.over && rem > 0 && rem < 10000 && this.on('lowtime', true);
    for (const e of $$('.clk[data-c="' + s.myColor + '"]')) e.classList.toggle('low', low);
    if (low && s.pos.turn === s.myColor && s.running !== false) {
      const sec = Math.ceil(rem / 1000); if (sec !== this.lastSec) { this.lastSec = sec; Snd.low(); this.buzz(6); }
    } else if (!low) this.lastSec = -1;
  },

  /* ---------- confetti ---------- */
  confetti() {
    const c = document.createElement('canvas'); c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight; document.body.appendChild(c);
    const x = c.getContext('2d'), cols = ['#FF746C', '#ffd166', '#06d6a0', '#4f8cff', '#b388ff', '#ffffff'], P = [];
    for (let i = 0; i < 110; i++) P.push({ x: c.width / 2 + (Math.random() - .5) * 120, y: c.height * .42, vx: (Math.random() - .5) * 11, vy: -Math.random() * 12 - 3, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length] });
    const t0 = performance.now();
    const f = t => { const k = t - t0; x.clearRect(0, 0, c.width, c.height); for (const p of P) { p.vy += .32; p.vx *= .992; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.globalAlpha = Math.max(0, 1 - k / 2600); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); } if (k < 2600) requestAnimationFrame(f); else c.remove(); };
    requestAnimationFrame(f); this.buzz([20, 40, 20, 40, 40]);
  },

  /* ---------- appearance: match the phone, or stay on the chosen preset ---------- */
  isDark() { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return true; } },
  presetDark(k) { const p = PRESETS[k]; return !!p && lum(parseHex(p.bg) || [0, 0, 0]) <= .5; },
  setPreset(k) { const p = PRESETS[k]; if (!p) return; S.preset = k; S.colors = { bg: p.bg, c1: p.c1, c2: p.c2, c3: p.c3 }; S.board = p.board; S.logo = p.logo || ''; },
  applyMode(save) {
    const m = S.mode || 'off'; if (m === 'off') return;
    const dark = m === 'dark' || (m === 'auto' && this.isDark());
    const want = dark ? (S.darkP && PRESETS[S.darkP] ? S.darkP : 'midnight') : (S.lightP && PRESETS[S.lightP] ? S.lightP : 'clean');
    if (S.preset !== want) { this.setPreset(want); if (save !== false) saveS(); }
  },
  setMode(m) { S.mode = m; if (m !== 'off') { const cur = S.preset; if (PRESETS[cur]) { if (this.presetDark(cur)) S.darkP = cur; else S.lightP = cur; } this.applyMode(false); } saveS(); if (curRoute === 'theme') Theme.render(); },
  themeCard() {
    const pg = $('#main .page'); if (!pg || $('#fxappear')) return; const m = S.mode || 'off';
    const b = (v, l) => '<button class="' + (m === v ? 'on' : '') + '" data-act="fxmode" data-v="' + v + '">' + l + '</button>';
    let mini = ''; for (let i = 0; i < 16; i++) mini += '<i class="' + (((i >> 2) + i) % 2 ? 'd' : 'l') + '"></i>';
    const d = document.createElement('div'); d.className = 'card'; d.id = 'fxappear';
    d.innerHTML = '<div class="rowb"><h3>Appearance</h3><span class="mut">' + (m === 'auto' ? 'Matches your phone' : m === 'off' ? 'My own colours' : m === 'dark' ? 'Always dark' : 'Always light') + '</span></div>' +
      '<div class="seg" role="group" aria-label="Appearance">' + b('auto', 'Match phone') + b('light', 'Light') + b('dark', 'Dark') + b('off', 'Custom') + '</div>' +
      '<div class="bprev"><div class="mini" aria-hidden="true">' + mini + '</div><p class="note">Your board colours, live. Pick any board in the Board tab below and this changes with it. Light and Dark remember the preset you last picked for each.</p></div>';
    const first = pg.querySelector('.card'); if (first) pg.insertBefore(d, first); else pg.appendChild(d);
  },

  /* ---------- PGN of a saved game ---------- */
  pgnOf(g) {
    const p = fromFEN(g.start || START_FEN), out = []; let n = p.full, wt = p.turn === 'w';
    if (!wt) out.push(n + '...');
    for (const u of g.moves || []) { const lm = legal(p), m = lm.find(x => uci(x) === u); if (!m) break; if (wt) out.push(n + '.'); out.push(sanOf(p, m, lm)); make(p, m); if (!wt) n++; wt = !wt; }
    const d = new Date(g.at || Date.now()), pad = v => String(v).padStart(2, '0');
    const hd = [['Event', 'playchess game'], ['Date', d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate())], ['White', g.w || '?'], ['Black', g.b || '?'], ['Result', g.res || '*']];
    if (g.start && g.start !== START_FEN) hd.push(['SetUp', '1'], ['FEN', g.start]);
    return hd.map(h => '[' + h[0] + ' "' + String(h[1]).replace(/"/g, "'") + '"]').join('\n') + '\n\n' + out.join(' ') + ' ' + (g.res || '*');
  },
  async share(text, title) {
    try { if (navigator.share) { await navigator.share({ title: title || 'playchess game', text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Game copied'); } catch (e) { toast('Could not copy the game'); }
  },

  /* ---------- small helpers ---------- */
  empty(icon, title, text, btn) { return '<div class="empty"><div class="ei">' + icon + '</div><b>' + title + '</b><p class="mut">' + text + '</p>' + (btn || '') + '</div>'; },
  skel(n) { let h = '<div class="skels" aria-busy="true" aria-label="Loading">'; for (let i = 0; i < (n || 3); i++) h += '<div class="skel"><i class="sa"></i><div><i class="sl"></i><i class="sl s"></i></div></div>'; return h + '</div>'; },
  install: null
};
const EI = {
  game: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6"/><circle cx="17.5" cy="9" r="2.6"/><path d="M17 14.6c2.6.2 4.2 1.8 4.6 4.4"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.7-6.5 10-6.5S22 12 22 12s-3.7 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
};

/* ---------- sound settings: per-kind switches and a master volume, quieter by default ---------- */
(function () {
  const map = { move: 'sndMove', opp: 'sndMove', castle: 'sndMove', promote: 'sndMove', cap: 'sndCap', check: 'sndCheck', low: 'sndClock', start: 'sndEnd', end: 'sndEnd', win: 'sndEnd' };
  const hap = { move: 7, opp: 5, castle: 10, promote: 14, cap: 14, check: [18, 40, 18], end: [30, 60, 30], win: [20, 40, 20, 40, 40] };
  for (const k of Object.keys(map)) {
    const orig = Snd[k];
    Snd[k] = function () { if (S[map[k]] === false) return; if (hap[k] && k !== 'opp') Fx.buzz(hap[k]); return orig.apply(this, arguments); };
  }
  Snd.low = function () { if (S.sndClock === false) return; tone(760, .05, 'sine', .08); };
})();

/* ---------- more board colours ---------- */
(function () {
  const add = [['sand', 'Sand', '#f0e3c8', '#c9a46b'], ['forest', 'Forest', '#dfe8d0', '#4f7a4a'], ['ocean', 'Ocean', '#dcecf4', '#4c8ba8'], ['coral', 'Coral', '#fbe4de', '#e07a6a'], ['charcoal', 'Charcoal', '#b9bdc4', '#3a3f48'], ['candy', 'Candy', '#fde6f1', '#c78bd6'], ['wood', 'Wood', '#efd9b4', '#9c6b3f'], ['mint', 'Mint', '#e6f5ee', '#69b79a']];
  let css = '';
  for (const b of add) { if (!BOARDS.some(x => x[0] === b[0])) BOARDS.push(b); css += ':root[data-board="' + b[0] + '"] { --light: ' + b[2] + '; --dark: ' + b[3] + '; }\n'; }
  const st = document.createElement('style'); st.id = 'fxboards'; st.textContent = css; document.head.appendChild(st);
})();

/* ---------- theme colour of the browser bar follows the preset ---------- */
(function () {
  const old = applyTheme;
  applyTheme = function () { old.apply(this, arguments); try { let m = document.querySelector('meta[name="theme-color"]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); } m.content = S.colors.bg || '#2a2b25'; } catch (e) { } };
})();

/* ---------- rating history for the graph ---------- */
(function () {
  const old = applyRating;
  applyRating = function (s) {
    const first = !s.ratingDone, c = old.apply(this, arguments);
    if (first && c) { try { P.rh = (P.rh || []).concat([{ t: Date.now(), c: c.cat, r: c.after }]).slice(-240); saveP(); } catch (e) { } }
    return c;
  };
})();
Fx.graph = function () {
  const h = (P.rh || []).filter(x => CAT_NAME[x.c]); const col = { bullet: '#e5484d', blitz: '#f5a524', rapid: '#3b82f6' };
  if (h.length < 2) return '<div class="rgraph"><p class="note">Your rating graph appears here after a couple of rated games.</p></div>';
  const W = 320, H = 120, px = 10, t0 = h[0].t, t1 = h[h.length - 1].t || t0 + 1, lo = Math.min.apply(null, h.map(x => x.r)) - 6, hi = Math.max.apply(null, h.map(x => x.r)) + 6;
  const X = t => px + (t1 === t0 ? .5 : (t - t0) / (t1 - t0)) * (W - 2 * px), Y = r => H - 14 - (r - lo) / (hi - lo || 1) * (H - 28);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rg" role="img" aria-label="Rating over time">';
  for (const k of [0, .5, 1]) { const y = 14 + k * (H - 28); svg += '<line x1="' + px + '" x2="' + (W - px) + '" y1="' + y + '" y2="' + y + '" class="gl"/>'; }
  svg += '<text x="' + px + '" y="10" class="gt">' + Math.round(hi) + '</text><text x="' + px + '" y="' + (H - 3) + '" class="gt">' + Math.round(lo) + '</text>';
  const legend = [];
  for (const c of ['bullet', 'blitz', 'rapid']) {
    const pts = h.filter(x => x.c === c); if (!pts.length) continue; legend.push('<span><i style="background:' + col[c] + '"></i>' + CAT_NAME[c] + ' ' + Math.round(pts[pts.length - 1].r) + '</span>');
    svg += '<polyline fill="none" stroke="' + col[c] + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map(x => X(x.t).toFixed(1) + ',' + Y(x.r).toFixed(1)).join(' ') + '"/>';
    const l = pts[pts.length - 1]; svg += '<circle cx="' + X(l.t).toFixed(1) + '" cy="' + Y(l.r).toFixed(1) + '" r="3.4" fill="' + col[c] + '"/>';
  }
  return '<div class="rgraph">' + svg + '</svg><div class="rleg">' + legend.join('') + '</div></div>';
};

/* ---------- wrappers around existing pages ---------- */
(function () {
  const wrap = (obj, name, fn) => { const o = obj[name]; obj[name] = function () { const r = o.apply(this, arguments); try { fn.call(this, r, arguments); } catch (e) { } return r; }; };
  wrap(Theme, 'render', () => Fx.themeCard());
  /* history: sort, share, graph, empty state */
  Profile.sort = 'new';
  const filt = Profile.filtered; Profile.filtered = function () { const l = filt.apply(this, arguments); return this.sort === 'old' ? l.slice().reverse() : l; };
  const row = Profile.row; Profile.row = function (g, compact) { const h = row.apply(this, arguments); if (compact) return h; return h.replace('<div class="gacts">', '<div class="gacts"><button class="btn sm" data-act="gshare" data-i="' + HISTORY.indexOf(g) + '">Share</button>'); };
  wrap(Profile, 'renderList', () => {
    const l = $('#glist'); if (!l) return; const p = l.querySelector('p.mut.pad');
    if (p) l.innerHTML = Fx.empty(EI.game, HISTORY.length ? 'Nothing matches' : 'No games yet', p.textContent, HISTORY.length ? '' : '<a class="btn primary sm" href="#play">Play a game</a>');
  });
  wrap(Profile, 'render', () => {
    const l = $('#glist'); if (l && !$('#gsortrow')) { const d = document.createElement('div'); d.className = 'chips'; d.id = 'gsortrow'; d.innerHTML = [['new', 'Newest first'], ['old', 'Oldest first']].map(x => '<button class="fchip' + (Profile.sort === x[0] ? ' on' : '') + '" data-act="gsort" data-v="' + x[0] + '">' + x[1] + '</button>').join(''); l.parentNode.insertBefore(d, l); }
    const r = $('#main .ratings'); if (r && !$('#main .rgraph')) { const d = document.createElement('div'); d.innerHTML = Fx.graph(); r.parentNode.insertBefore(d.firstChild, r.nextSibling); }
  });
  /* friends: skeleton while loading, friendly empty state */
  const fh = Social.friendsHTML; Social.friendsHTML = function () {
    if (Acc.site && !Social.ready && Date.now() - Fx.t0 < 6000 && !this.friends.length && !this.frIn.length) return Fx.skel(2);
    const h = fh.apply(this, arguments);
    return h.replace('<p class="mut">No friends yet. Add someone by their username or ID.</p>', Fx.empty(EI.people, 'No friends yet', 'Add someone by their username or ID and they show up here.'));
  };
  wrap(Watch, 'render', () => { const c = $$('#main .card').pop(); if (c) { const p = c.querySelector('p.mut'); if (p && /Finished games show up here/.test(p.textContent)) p.outerHTML = Fx.empty(EI.eye, 'No games to replay', 'Finished games show up here so you can watch them back.', '<a class="btn primary sm" href="#play">Play a game</a>'); } });
  const fg = Acts.findGames; Acts.findGames = function () { const g = $('#gid'); if (g && g.closest('.card')) { let b = $('#fxsk'); if (!b) { b = document.createElement('div'); b.id = 'fxsk'; g.closest('.card').appendChild(b); } b.innerHTML = Fx.skel(2); } return Promise.resolve(fg.apply(this, arguments)).finally(() => { const b = $('#fxsk'); if (b) b.remove(); }); };
  /* options: sounds, feedback, install */
  wrap(Options, 'render', () => {
    const pg = $('#main .page'); if (!pg || $('#fxopts')) return;
    const sw = (k, l, d, def) => '<label class="swrow"><span><b>' + l + '</b>' + (d ? '<i>' + d + '</i>' : '') + '</span><input type="checkbox" data-fx="' + k + '"' + (S[k] === undefined ? def : S[k]) + '></label>';
    const on = (k, d) => (S[k] === undefined ? d : S[k]) ? ' checked' : '';
    const vol = Math.round((S.vol === undefined ? .7 : S.vol) * 100);
    const d = document.createElement('div'); d.className = 'card'; d.id = 'fxopts';
    d.innerHTML = '<h3>Sounds</h3><label class="vol"><span>Volume</span><input type="range" id="fxvol" min="0" max="100" value="' + vol + '"><b id="fxvolv">' + vol + '%</b></label>' +
      [['sndMove', 'Moves', ''], ['sndCap', 'Captures', ''], ['sndCheck', 'Check', ''], ['sndClock', 'Clock ticks', 'Soft tick in the last 10 seconds'], ['sndEnd', 'Game start and end', '']].map(x => sw(x[0], x[1], x[2], on(x[0], true))).join('') +
      '<h3 style="margin-top:18px">Feel</h3>' +
      [['haptics', 'Haptic feedback', 'A small buzz on moves, captures and check. Needs a phone that allows it.'], ['premove', 'Pre-moves', 'Queue a move while the other side is thinking'], ['lowtime', 'Low-time warning', 'Red clock under 10 seconds'], ['confetti', 'Confetti on a win', '']].map(x => sw(x[0], x[1], x[2], on(x[0], true))).join('') +
      '<p class="note">Desktop keys: \u2190 \u2192 step through moves, \u2191 \u2193 or Home End jump to the start or end, F flips the board, Esc closes menus and cancels a pre-move, ? shows this list.</p>';
    pg.appendChild(d);
    if (Acc.site) {
      const standalone = (navigator.standalone === true) || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
      const c = document.createElement('div'); c.className = 'card'; c.id = 'fxinst';
      c.innerHTML = '<h3>Install the app</h3>' + (standalone ? '<p class="mut">You are using the installed app.</p>' : Fx.install ? '<p class="mut">Add playchess to your home screen for a full-screen app.</p><button class="btn primary" data-act="fxinstall">Install</button>' : '<p class="mut">On iPhone: tap the Share button in Safari, then Add to Home Screen. On Android: open the browser menu and choose Install app.</p>');
      pg.appendChild(c);
    }
  });
})();
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); Fx.install = e; });

/* ---------- actions ---------- */
Acts.fxmode = el => Fx.setMode(el.dataset.v);
Acts.gsort = el => { Profile.sort = el.dataset.v; $$('#gsortrow .fchip').forEach(b => b.classList.toggle('on', b === el)); Profile.renderList(); };
Acts.gshare = el => { const g = HISTORY[+el.dataset.i]; if (g) Fx.share(Fx.pgnOf(g), (g.w || '') + ' vs ' + (g.b || '')); };
Acts.fxinstall = async () => { const e = Fx.install; if (!e) return; try { e.prompt(); await e.userChoice; } catch (x) { } Fx.install = null; if (curRoute === 'options') Options.render(); };
const _preset = Acts.preset;
Acts.preset = function (el) {
  const k = el.dataset.k, p = PRESETS[k];
  if (p) { const dark = Fx.presetDark(k); if (dark) S.darkP = k; else S.lightP = k; if ((S.mode || 'off') !== 'off' && (S.mode === 'dark' ? !dark : S.mode === 'light' ? dark : dark !== Fx.isDark())) S.mode = 'off'; }
  return _preset.apply(this, arguments);
};
document.addEventListener('input', e => { if (e.target.id === 'fxvol') { S.vol = +e.target.value / 100; const v = $('#fxvolv'); if (v) v.textContent = e.target.value + '%'; saveS(); } });
document.addEventListener('change', e => {
  const k = e.target.dataset && e.target.dataset.fx; if (!k) return;
  S[k] = e.target.checked; saveS(); if (k === 'haptics' && S[k]) Fx.buzz(12); if (/^snd/.test(k) && S[k]) { if (k === 'sndCap') Snd.cap(); else if (k === 'sndCheck') Snd.check(); else if (k === 'sndClock') Snd.low(); else if (k === 'sndEnd') Snd.start(); else Snd.move(); }
  if (k === 'premove' && Play.board && !S.premove) { Play.board.pre = null; Play.refresh(); }
});
try { const mq = matchMedia('(prefers-color-scheme: dark)'); const f = () => { if ((S.mode || 'off') === 'auto') { Fx.applyMode(); if (curRoute === 'theme') Theme.render(); } }; mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener(f); } catch (e) { }
Fx.applyMode(false);

/* ---------- desktop keys ---------- */
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
  const k = e.key, game = curRoute === 'game' && Play.sess, ana = curRoute === 'analysis';
  if (k === 'f' || k === 'F') { if (game) Acts.flip(); else if (ana) Acts.aflip(); else return; e.preventDefault(); }
  else if (k === 'Home' || k === 'ArrowUp') { if (game) Acts.nav({ dataset: { v: 'first' } }); else if (ana) Acts.anav({ dataset: { v: 'first' } }); else return; e.preventDefault(); }
  else if (k === 'End' || k === 'ArrowDown') { if (game) Acts.nav({ dataset: { v: 'last' } }); else if (ana) Acts.anav({ dataset: { v: 'last' } }); else return; e.preventDefault(); }
  else if (k === 'Escape') {
    let did = false; const md = $('#modal'); if (md && !md.hidden) { md.click(); did = true; }
    if (Play.menuOpen) { closeMenu(); did = true; }
    if (Play.board) { if (Play.board.pre) { Play.board.pre = null; Play.board.render(); did = true; } if (!Play.board.promoEl.hidden) { Play.board.promoEl.hidden = true; Play.board.sel = -1; Play.board.targets = []; Play.board.render(); did = true; } if (Play.board.sel >= 0) { Play.board.sel = -1; Play.board.targets = []; Play.board.render(); did = true; } }
    if (did) e.preventDefault();
  }
  else if (k === '?') toast('Keys: \u2190 \u2192 moves, \u2191 \u2193 start/end, F flip, Esc close or cancel', 5200);
});
