'use strict';
/* ===== Site configuration set from the staff console (/api/config): extra presets and boards, piece sets, logo, badges, banner, switches. ===== */
const BADGE_ICONS = {
  crown: 'M3 18h18l1-11-5 4-5-7-5 7-5-4z', star: 'M12 2l3 7 7.5.6-5.7 4.9 1.8 7.4L12 17.8l-6.6 4.1 1.8-7.4L1.5 9.6 9 9z', bolt: 'M13 2L4 14h6l-1 8 9-12h-6z',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z', heart: 'M12 21s-8-5.2-8-11a4.5 4.5 0 018-2.700A4.5 4.5 0 0120 10c0 5.8-8 11-8 11z',
  flame: 'M12 2s5 4 5 9.500a5 5 0 01-10 0C7 9 8.5 7.5 9 6.500c.5 2 1.5 3 2.5 3C11.5 6 12 4 12 2z', gem: 'M6 3h12l4 6-10 12L2 9z',
  trophy: 'M7 3h10v5a5 5 0 01-10 0zM4 4h3v3a3 3 0 01-3-3zm16 0h-3v3a3 3 0 003-3zM11 13h2v4h3v3H8v-3h3z', rocket: 'M12 2c3 2 5 6 5 10l-2 3H9l-2-3c0-4 2-8 5-10zM8 16l-3 4 4-1zm8 0l3 4-4-1z',
  check: 'M9 16.200L5.5 12.7 4 14.200l5 5L20 8.2 18.6 6.800z', eye: 'M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 110-8 4 4 0 010 8z', moon: 'M20 14A8 8 0 1110 4a7 7 0 0010 10z',
  sun: 'M12 7a5 5 0 100 10 5 5 0 000-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3z', leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15z',
  pawn: 'M12 3a3 3 0 00-1.8 5.400C8.5 9.2 8 10.5 8 12h2c-.3 3-2 5-3 7h10c-1-2-2.7-4-3-7h2c0-1.5-.5-2.8-2.2-3.600A3 3 0 0012 3z'
};
const CFG = {
  site: !window.claude, d: null, flags: { online: true, rated: true, friends: true, signup: true }, botOffset: 0, holders: {}, psets: [], banner: null, logoVer: 0,
  badges: { admin: { name: 'Admin', color: '#f5b73b', icon: 'crown', desc: 'Runs playchess' } },
  _p: [], _b: [], _origLogo: null, _sets: {},
  load() {
    if (!this.site) return;
    const c = store.get('cfg', null); if (c) this.apply(c);
    fetch('/api/config').then(r => r.json()).then(j => {
      if (!j || !j.ok || !j.cfg) return; const changed = !this.d || this.d.rev !== j.cfg.rev;
      this.apply(j.cfg); try { store.set('cfg', j.cfg); } catch (e) { } if (changed && curRoute && curRoute !== 'game') this.refreshUI();
    }).catch(() => { });
  },
  apply(c) {
    this.d = c;
    for (const k of this._p) delete PRESETS[k]; this._p = Object.keys(c.presets || {}); for (const k of this._p) PRESETS[k] = Object.assign({}, c.presets[k]);
    for (const b of this._b) { const i = BOARDS.findIndex(x => x[0] === b); if (i >= 0) BOARDS.splice(i, 1); } this._b = [];
    for (const b of (c.boards || [])) { const i = BOARDS.findIndex(x => x[0] === b[0]); if (i < 0) BOARDS.push(b.slice()); else BOARDS[i] = b.slice(); this._b.push(b[0]); }
    let st = document.getElementById('cbcss'); if (!st) { st = document.createElement('style'); st.id = 'cbcss'; document.head.appendChild(st); }
    st.textContent = (c.boards || []).map(b => ':root[data-board="' + b[0] + '"]{--light:' + b[2] + ';--dark:' + b[3] + '}').join('\n');
    this.flags = Object.assign({ online: true, rated: true, friends: true, signup: true }, c.flags); this.botOffset = +c.botOffset || 0; this.holders = c.holders || {};
    this.badges = Object.assign({ admin: { name: 'Admin', color: '#f5b73b', icon: 'crown', desc: 'Runs playchess' } }, c.badges); this.psets = c.psets || []; this.banner = c.banner || null;
    if (typeof RATING !== 'undefined') RATING.start = Math.max(100, +c.startRating || 100);
    /* a piece set that was removed falls back to the default pieces */
    if (/^s_/.test(S.pieces) && !this.psets.some(p => p.id === S.pieces)) { S.pieces = 'flat'; saveS(); }
    if (/^s_/.test(S.pieces)) this.ensureSet(S.pieces);
    /* first visit: start from the preset the staff chose */
    if (c.defaultPreset && PRESETS[c.defaultPreset] && store.get('opts', null) === null && !store.get('defd', 0)) { Acts.presetSet(c.defaultPreset); store.set('defd', 1); }
    this.applyLogo(c.logoVer || 0);
    if (typeof applyLook === 'function') applyLook();
  },
  applyLogo(ver) {
    const rail = $('.rail .logo img'); if (!rail) return; if (!this._origLogo) this._origLogo = rail.getAttribute('src');
    if (ver === this.logoVer && LOGO.orig) return; this.logoVer = ver;
    const url = ver ? '/api/config?logo=1&v=' + ver : this._origLogo; LOGO.orig = url; LOGO.cache = {}; LOGO.custom = !!ver; rail.setAttribute('src', url);
    $$('img[data-logo]').forEach(i => i.setAttribute('src', url)); applyLogo();
  },
  /* piece sets are loaded on demand, then remembered on the device */
  async ensureSet(id) {
    const meta = this.psets.find(p => p.id === id); if (!meta) return false; if (this._sets[id]) return true;
    const key = 'pset.' + id + '.' + meta.v; let imgs = store.get(key, null);
    if (!imgs) { try { const j = await (await fetch('/api/config?set=' + encodeURIComponent(id))).json(); if (j.ok) { imgs = j.imgs; try { store.set(key, imgs); } catch (e) { } } } catch (e) { } }
    if (!imgs) return false; this._sets[id] = imgs; this.injectSets(); return true;
  },
  injectSets() {
    let st = document.getElementById('psetcss'); if (!st) { st = document.createElement('style'); st.id = 'psetcss'; document.head.appendChild(st); }
    st.textContent = Object.keys(this._sets).map(id => Object.keys(this._sets[id]).filter(k => /^[wb][KQRBNP]$/.test(k) && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(this._sets[id][k]))
      .map(k => ':root[data-pieces="' + id + '"] .pc[data-k="' + k + '"]{font-size:0;background:url(' + this._sets[id][k] + ') center/contain no-repeat;-webkit-text-stroke:0;text-shadow:none}').join('\n')).join('\n');
  },
  refreshUI() { if (curRoute && ROUTES[curRoute] && ROUTES[curRoute].render && /^(home|theme|me|friend|play)$/.test(curRoute)) { if (curRoute === 'theme') Theme.refreshBody(); else ROUTES[curRoute].render(); } },
  bannerHTML() {
    const b = this.banner; if (!b || !b.text) return ''; let gone = false; try { gone = sessionStorage.getItem('bnx') === b.text; } catch (e) { }
    return gone ? '' : '<div class="sbanner" style="--bc:' + esc(b.color) + '" role="status"><span>' + esc(b.text) + '</span><button data-act="bnx" aria-label="Dismiss">\u2715</button></div>';
  }
};
/* small badge icons shown after a player's name. The badges come from the site configuration, looked up by account name. */
function badgesHTML(u, max) {
  const ids = u && CFG.holders[u]; if (!ids || !ids.length) return '';
  return '<span class="bdgs">' + ids.slice(0, max || 3).map(id => { const b = CFG.badges[id]; if (!b || !BADGE_ICONS[b.icon]) return ''; return badgeChip(b, true); }).join('') + '</span>';
}
function badgeChip(b, small) {
  return '<span class="bdg' + (small ? ' sm' : '') + '" style="--bc:' + esc(b.color) + '" title="' + esc(b.name + (b.desc ? ': ' + b.desc : '')) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + BADGE_ICONS[b.icon] + '"/></svg>' + (small ? '' : '<i>' + esc(b.name) + '</i>') + '</span>';
}
Acts.bnx = () => { try { sessionStorage.setItem('bnx', CFG.banner && CFG.banner.text); } catch (e) { } const b = $('.sbanner'); if (b) b.remove(); };
Acts.presetSet = k => { const p = PRESETS[k]; if (!p) return; S.preset = k; S.colors = { bg: p.bg, c1: p.c1, c2: p.c2, c3: p.c3 }; S.board = p.board; S.logo = p.logo || ''; saveS(); };
