'use strict';
/* ===== Play page ===== */
const Acts = {};
const TC_GROUPS = [
  { name: 'Bullet', list: [[60, 0], [60, 1], [120, 1]] },
  { name: 'Blitz', list: [[180, 0], [180, 2], [300, 0], [300, 3]] },
  { name: 'Rapid', list: [[600, 0], [900, 10], [1800, 0]] }
];
const DRILLS = [
  { id: 'kq', name: 'King and queen mate', fen: '8/8/8/3k4/8/8/4Q3/4K3 w - - 0 1', goal: 'Checkmate with the queen. Keep the enemy king boxed in and avoid stalemate.' },
  { id: 'kr', name: 'King and rook mate', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'Use the rook to cut off ranks and push the king to the edge, then mate.' },
  { id: 'kp', name: 'Pawn promotion', fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', goal: 'Win the opposition and escort the pawn to the eighth rank.' },
  { id: 'lucena', name: 'Lucena position', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', goal: 'Build a bridge with your rook and promote the pawn.' }
];

function ghead() { return '<div class="ghead"><button data-act="gback" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button><img data-logo src="' + ASSET.logoLong + '" alt="playchess"><span></span></div>'; }
const Play = {
  tab: 'online', tc: { base: 300, inc: 0 }, fcol: 'r', local: { tc: 0, flip: true },
  cLevel: 3, cColor: 'r', cTc: 0, cDrill: 'std', sess: null, board: null, flip: false, searching: false, waiting: null, result: null,
  chatDraft: '', nextCode: null, drawAsked: -99, undoOffer: null,
  render() {
    Social.init();
    if (this.sess) {
      document.body.classList.add('ingame');
      $('#main').innerHTML = '<div class="play">'+ghead()+'<div class="mstrip" id="mstrip"></div><section class="stage"><div class="pbar" id="pTop"></div><div class="bwrap"><div id="boardHost"></div></div><div class="pbar" id="pBot"></div></section><aside class="panel" id="panel"></aside></div><nav class="gbar" id="gbar" aria-label="Game controls"></nav>';
      this.board = new Board($('#boardHost'), { onMove: m => this.userMove(m) });
      this.refresh();
    } else if (this.searching) {
      this.board = null; this.renderLobby('Finding a game');
    } else { location.hash = 'play'; return; }
    this.tryResume();
  },
  renderLobby(title) {
    Social.init(); this.board = null;
    const back = this.tab === 'online' ? 'play' : 'play';
    $('#main').innerHTML = '<div class="page narrow">' + subHead(title, back) + '<div class="panel" id="panel"></div></div>';
    this.renderPanel();
  },
  leave() { },
  userMove(m) {
    const s = this.sess; if (!s || s.status.over) return;
    if (StaffHook) StaffHook.moved(s, m);
    s.userMove(m);
  },
  shownPos() { const s = this.sess; if (!s) return fromFEN(START_FEN); return s.view === null ? s.pos : s.posAtPly(s.view); },
  refresh(anim) {
    if (!this.board) return;
    const s = this.sess, pos = this.shownPos();
    let last = null;
    if (s) { const n = s.shownPly(); if (n > 0) { const mv = s.moves[n - 1].mv; last = { f: mv.f, t: mv.t }; } }
    let inter = null;
    if (s && !s.status.over && s.view === null && s.kind !== 'watch' && s.kind !== 'arena') {
      if (s.kind === 'free') inter = 'both'; else if (s.pos.turn === s.myColor) inter = s.myColor;
    }
    let free = false; if (StaffHook && s && !s.status.over && s.view === null) { const o = StaffHook.board(s, inter); if (o) { inter = o.inter; free = o.free; } }
    this.board.set({ pos: clonePos(pos), last, flip: this.flip, interactive: inter, free, premove: false, anim: anim || null });
    this.renderBars(); this.renderPanel(); this.renderStrip(); if (StaffHook) StaffHook.after(s);
    try { Fx.sync(this, s, inter); } catch (e) { }
  },
  renderStrip() {
    const s = this.sess, st = $('#mstrip'); if (!s || !st) return; const cur = s.shownPly(), start = fromFEN(s.startFen); let n = start.full, h = '', first = start.turn === 'b';
    if (first) h += '<span class="sn">' + n + '.</span><span class="sm gap">\u2026</span>';
    s.moves.forEach((m, i) => { const w = (i + (first ? 1 : 0)) % 2 === 0; if (w) h += '<span class="sn">' + (n + Math.floor((i + (first ? 1 : 0)) / 2)) + '.</span>'; h += '<span class="sm' + (cur === i + 1 ? ' cur' : '') + '" data-act="goto" data-p="' + (i + 1) + '">' + FIG(m.san) + '</span>'; });
    st.innerHTML = h || '<span class="sn">Moves appear here</span>'; const c = st.querySelector('.cur'); if (c) st.scrollLeft = c.offsetLeft - st.clientWidth / 2 + c.offsetWidth / 2; else st.scrollLeft = st.scrollWidth;
    this.renderGbar();
  },
  renderGbar() {
    const g = $('#gbar'), s = this.sess; if (!g || !s) return;
    const ic = { opt: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/></svg>', chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>', back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', fwd: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>' };
    g.innerHTML = '<button data-act="gopts">' + ic.opt + 'Options</button><button data-act="nav" data-v="prev">' + ic.back + 'Back</button><button data-act="nav" data-v="next">' + ic.fwd + 'Forward</button>' + (this.menuOpen ? this.menuHTML() : '');
  },
  menuHTML() {
    const s = this.sess, over = s.status.over, it = (act, lbl, cls, svg) => '<button class="mi ' + (cls || '') + '" data-act="' + act + '"><svg viewBox="0 0 24 24">' + svg + '</svg><b>' + lbl + '</b></button>';
    let h = '<div class="gmenu" id="gmenu">';
    if (!over) {
      if (s.kind === 'watch' || s.kind === 'arena') h += it('mnew', s.kind === 'watch' ? 'Stop watching' : 'Stop', 'red', '<path d="M6 6l12 12M18 6L6 18"/>');
      else if (s.canAbort()) h += it('mabort', 'Abort', 'red', '<path d="M6 6l12 12M18 6L6 18"/>');
      else { h += it('mdraw', 'Draw', '', '<path d="M3 12l5-5 4 4 4-4 5 5-9 7z"/>'); h += it('mresign', 'Resign', 'red', '<path d="M6 3v18M6 4h12l-3 4 3 4H6"/>'); }
      if (s.kind === 'computer') h += it('mundo', 'Take back', '', '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10"/>');
    }
    if (over && s.kind !== 'watch') {
      const lbl = s.tc ? 'New ' + (s.tc.base >= 60 ? Math.round(s.tc.base / 60) + (s.tc.inc ? ' | ' + s.tc.inc : ' min') : s.tc.base + ' sec') : 'New game';
      h = '<div class="gmenu" id="gmenu">' + it('mnew', lbl, '', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>') + it('mrematch', s.kind === 'arena' ? 'Another game' : 'Rematch', '', '<path d="M4 12a8 8 0 018-8h5l-2-2M20 12a8 8 0 01-8 8H7l2 2"/>') + it('mreview', 'Game Review', '', '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.8 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>') + it('mshare', 'Share Game', '', '<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="6" r="2.5"/><circle cx="17" cy="18" r="2.5"/><path d="M8.2 10.8l6.6-3.6M8.2 13.2l6.6 3.6"/>') + it('msettings', 'Settings', '', '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>');
    }
    h += it('mflip', 'Flip Board', '', '<path d="M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4"/>');
    h += it('msound', S.sound ? 'Disable Sounds' : 'Enable Sounds', '', S.sound ? '<path d="M4 9v6h4l5 4V5L8 9zM3 3l18 18"/>' : '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6"/>');
    return h + '</div>';
  },
  playerInfo(c) {
    const s = this.sess;
    if (s) return s.players[c];
    return c === this.myCol() ? { name: P.name, hue: P.hue, cc: ccPic() } : { name: 'Opponent', hue: 220, empty: true };
  },
  myCol() { return this.sess ? this.sess.myColor : 'w'; },
  /* c = the colour this avatar sits on, so tickClocks can turn it red with a wifi symbol while that player is away */
  avatar(p, c) {
    const ini = (p.name || '?').replace(/_Bot$/, '').slice(0, 2);
    const wf = '<svg class="wf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9.2a14 14 0 0 1 19 0"/><path d="M5.8 12.9a9.2 9.2 0 0 1 12.4 0"/><path d="M9.1 16.4a4.6 4.6 0 0 1 5.8 0"/><circle cx="12" cy="19.6" r=".6" fill="currentColor"/><path d="M3.5 3.5l17 17"/></svg>';
    return '<span class="av' + (p.empty ? ' empty' : '') + '"' + (c ? ' data-c="' + c + '"' : '') + ' style="--h:' + (p.hue || 200) + '">' + ((p.img || (p.cc && p.cc.img)) ? '<img class="avimg" src="' + esc(p.img || p.cc.img) + '" alt="">' : '<span class="ini">' + esc(ini) + '</span>') + (c ? wf : '') + '</span>';
  },
  captured(c, pos) {
    const init = { P: 8, N: 2, B: 2, R: 2, Q: 1 }, have = { w: { P: 0, N: 0, B: 0, R: 0, Q: 0 }, b: { P: 0, N: 0, B: 0, R: 0, Q: 0 } };
    for (const x of pos.b) if (x && x.toUpperCase() !== 'K') have[colorOf(x)][x.toUpperCase()]++;
    const other = c === 'w' ? 'b' : 'w'; let html = '', score = 0;
    for (const t of ['Q', 'R', 'B', 'N', 'P']) {
      const n = Math.max(0, init[t] - have[other][t]);
      for (let i = 0; i < n; i++) html += S.pieces === 'flat' ? '<i class="cp2" style="background-image:url(\'' + FLAT[other + t] + '\')"></i>' : '<span class="cp ' + other + '">' + GLYPH[t] + '\uFE0E</span>';
    }
    const val = { P: 1, N: 3, B: 3, R: 5, Q: 9 }; let a = 0, b = 0;
    for (const t in val) { a += (init[t] - have.b[t]) * val[t]; b += (init[t] - have.w[t]) * val[t]; }
    const diff = c === 'w' ? a - b : b - a;
    return '<span class="caps">' + html + '</span>' + (diff > 0 ? '<span class="md">+' + diff + '</span>' : '');
  },
  renderBars() {
    const bot = this.flip ? 'w' : 'b', top = this.flip ? 'b' : 'w'; // top bar shows opposite of bottom
    const bottomColor = this.flip ? 'b' : 'w', topColor = this.flip ? 'w' : 'b';
    const pos = this.shownPos();
    const fill = (id, c) => {
      const p = this.playerInfo(c);
      $(id).innerHTML = '<div class="who">' + this.avatar(p, c) + '<div class="wcol"><div class="nm"><b>' + esc(p.name) + '</b>' + ccTag(p.cc) + (p.bot ? '' : '') +
        (this.sess && this.sess.thinking && this.sess.botColor === c ? '<span class="dots"><i></i><i></i><i></i></span>' : '') +
        '</div><div class="crow">' + this.captured(c, pos) + (this.sess && (this.sess.kind === 'bot' || this.sess.kind === 'friend') ? '<span class="idl" data-c="' + c + '"></span>' : '') + '</div></div></div>' + (this.sess && this.sess.tc ? '<div class="clk" data-c="' + c + '">' + fmtClock(this.sess.remaining(c)) + '</div>' : '<div class="clk off"></div>');
    };
    fill('#pTop', topColor); fill('#pBot', bottomColor);
    this.markTurn();
  },
  markTurn() {
    const s = this.sess;
    for (const e of $$('.clk')) {
      const c = e.dataset.c; if (!c) continue;
      const on = s && s.running && s.pos.turn === c && !s.status.over;
      e.classList.toggle('on', !!on);
      if (s && s.tc) { const r = s.remaining(c); e.classList.toggle('low', r < 20000 && !s.status.over); }
    }
  },
  tickClocks() {
    const s = this.sess; if (!s) return;
    if (s.flagCheck && !s.status.over) s.flagCheck();
    if (s.idleCheck && !s.status.over) s.idleCheck();
    const im = s.idleMover ? s.idleMover() : null;
    for (const e of $$('.idl[data-c]')) {
      let t = '', warn = false;
      if (im && e.dataset.c === im && isFinite(s.idleLeft())) { const sec = Math.ceil(s.idleLeft() / 1000); t = 'Resigns in ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); warn = sec <= 15; }
      if (e.textContent !== t) e.textContent = t;
      e.classList.toggle('warn', warn);
    }
    for (const e of $$('.av[data-c]')) { const g = !!(s.isGone && s.isGone(e.dataset.c)); if (e.classList.contains('gone') !== g) { e.classList.toggle('gone', g); e.title = g ? 'Away or offline' : ''; } }
    for (const e of $$('.clk[data-c]')) e.textContent = fmtClock(s.remaining(e.dataset.c));
    this.markTurn(); try { Fx.tick(s); } catch (e) { }
  },
  /* ---------- panel ---------- */
  renderPanel() {
    const p = $('#panel'); if (!p) return;
    if (this.sess) { p.innerHTML = this.gamePanel(); this.afterGamePanel(); return; }
    if (this.searching) { p.innerHTML = '<div class="card center"><div class="spin"></div><h3>Finding an opponent\u2026</h3><p class="mut">' + esc(tcLabel(this.tc)) + '</p><button class="btn" data-act="cancelSearch">Cancel</button></div>'; return; }
    p.innerHTML = this.idlePanel(); this.afterIdle(); if (this.tab === 'friend') Social.renderIncoming();
  },
  isRated(kind) { return this.rated !== false && CFG.flags.rated !== false && ratingsOn() && (kind !== 'friend' || CFG.v('friendsRated', true)); },
  ratedSeg(kind) { const r = this.isRated(kind), g = !ratingsOn(); return '<div class="seg sm ratedseg" role="group" aria-label="Rated or unrated">' + [[1, 'Rated'], [0, 'Unrated']].map(t => '<button class="' + ((t[0] === 1) === r ? 'on' : '') + '" data-act="rated" data-v="' + t[0] + '"' + (g && t[0] === 1 ? ' disabled title="Sign up to play rated games"' : '') + '>' + t[1] + '</button>').join('') + '</div>' + (g ? '<p class="mut gnote">Sign up to play rated games. Everyone starts at 100.</p>' : ''); },
  tcButtons(sel, act) {
    return TC_GROUPS.map(g => '<div class="tcg"><span class="tcn">' + g.name + '</span><div class="tcrow">' + g.list.map(([b, i]) => {
      const on = sel.base === b && sel.inc === i; return '<button class="tcb' + (on ? ' on' : '') + '" data-act="' + act + '" data-b="' + b + '" data-i="' + i + '">' + tcLabel({ base: b, inc: i }) + '</button>';
    }).join('') + '</div></div>').join('');
  },
  idlePanel() {
    let h = '';
    if (this.tab === 'online') {
      h += '<div class="card"><div class="rowb"><h3>Quick match</h3></div>' + this.tcButtons(this.tc, 'tc') +
        '<div class="custom"><label>Custom <input id="cm" type="number" min="1" max="90" value="' + Math.round(this.tc.base / 60) + '"> min <input id="ci" type="number" min="0" max="60" value="' + this.tc.inc + '"> sec</label><button class="btn sm" data-act="customTc">Set</button></div>' +
        this.ratedSeg() + '<button class="btn primary big" data-act="findGame">Play ' + esc(tcLabel(this.tc)) + '</button>' +
        '<p class="note">Online matches are played against computer opponents, and each one is marked . To play a real person, use the Friend tab.</p></div>';
    } else if (this.tab === 'friend') {
      h += Social.panelHTML();
    } else {
      h += '<div class="card"><h3>Play the computer</h3><label class="lbl">Strength</label><div class="lvls">' + COMPUTER_LEVELS.map(l => '<button class="lv' + (this.cLevel === l.n ? ' on' : '') + '" data-act="clevel" data-v="' + l.n + '"><b>' + l.n + '</b><span>' + l.name + '</span></button>').join('') + '</div>' +
        '<label class="lbl">Play as</label><div class="seg sm">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(t => '<button class="' + (this.cColor === t[0] ? 'on' : '') + '" data-act="ccol" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
        '<label class="lbl" for="ctc">Clock</label><select id="ctc" class="inp"><option value="0">No clock</option><option value="1">5 min</option><option value="2">10 min</option><option value="3">15 | 10</option></select>' +
        '<label class="lbl" for="cdr">Start position</label><select id="cdr" class="inp"><option value="std">Standard game</option>' + DRILLS.map(d => '<option value="' + d.id + '"' + (this.cDrill === d.id ? ' selected' : '') + '>Drill: ' + d.name + '</option>').join('') + '</select>' +
        '<button class="btn primary big" data-act="startComputer">Start game</button></div>';
    }
    return h;
  },
  afterIdle() { const c = $('#ctc'); if (c) c.value = String(this.cTc); },
  /* ----- game panel ----- */
  gamePanel() {
    const s = this.sess, over = s.status.over;
    let h = '<div class="card gcard"><div class="rowb"><h3>' + esc(({ friend: 'Friend game', bot: 'Online game', computer: 'Computer game', free: 'Local game', watch: 'Watching', arena: 'Bot arena' })[s.kind]) + '</h3><span class="chip">' + esc(tcLabel(s.tc)) + '' + '</span></div>';
    if (s.goal) h += '<p class="goal">' + esc(s.goal) + '</p>';
    h += '<div class="moves" id="moves">' + this.movesHTML() + '</div>';
    h += '<div class="nav"><button class="ib" data-act="nav" data-v="first" aria-label="First move">\u00ab</button><button class="ib" data-act="nav" data-v="prev" aria-label="Previous move">\u2039</button><button class="ib" data-act="nav" data-v="next" aria-label="Next move">\u203a</button><button class="ib" data-act="nav" data-v="last" aria-label="Last move">\u00bb</button><span class="sp"></span><button class="ib" data-act="flip" aria-label="Flip board">\u21c5</button></div>';
    if (over) h += this.resultCard();
    else {
      if (s.kind === 'friend' && s.drawOffer && s.drawOffer !== s.myColor) h += '<div class="banner">' + esc(s.players[s.drawOffer].name) + ' offers a draw <button class="btn sm primary" data-act="acceptDraw">Accept</button><button class="btn sm" data-act="declineDraw">Decline</button></div>';
      h += '<div class="gacts">';
      if (s.kind === 'watch' || s.kind === 'arena') h += '<button class="btn" data-act="newgame">' + (s.kind === 'watch' ? 'Stop watching' : 'Stop') + '</button>';
      else if (s.canAbort()) h += '<button class="btn" data-act="abort">Abort</button>';
      else {
        h += '<button class="btn" data-act="draw"' + (s.kind === 'friend' && s.drawOffer === s.myColor ? ' disabled>Draw offered' : '>Offer draw') + '</button>';
        h += '<button class="btn danger" data-act="resign" id="rbtn">Resign</button>';
      }
      if (s.kind === 'computer') h += '<button class="btn" data-act="undo">Take back</button>';
      h += '</div>';
      if (s.kind === 'watch') h += '<p class="note">You are watching this game live. Moves appear as the players make them.</p>';
      if (s.kind === 'arena') h += '<p class="note">Two computer players, both marked BOT, playing each other.</p>';
    }
    return h + '</div>';
  },
  afterGamePanel() { const m = $('#moves'); if (m) m.scrollTop = m.scrollHeight; },
  movesHTML() {
    const s = this.sess, cur = s.shownPly(); let h = '';
    const start = fromFEN(s.startFen); let n = start.full, first = start.turn === 'b';
    const ms = s.moves; let i = 0;
    if (!ms.length) return '<p class="mut pad">No moves yet. White to play.</p>';
    while (i < ms.length) {
      h += '<div class="mrow"><span class="mn">' + n + '.</span>';
      if (first) { h += '<b class="mv gap">\u2026</b>'; first = false; }
      else { h += '<b class="mv' + (cur === i + 1 ? ' cur' : '') + '" data-act="goto" data-p="' + (i + 1) + '">' + esc(ms[i].san) + '</b>'; i++; }
      if (i < ms.length) { h += '<b class="mv' + (cur === i + 1 ? ' cur' : '') + '" data-act="goto" data-p="' + (i + 1) + '">' + esc(ms[i].san) + '</b>'; i++; }
      h += '</div>'; n++;
    }
    return h;
  },
  resultCard() {
    const s = this.sess, o = s.outcome(), solo = s.kind === 'watch' || s.kind === 'arena' || s.kind === 'free';
    let title, why;
    const how = WHY[s.status.why] || s.status.why;
    if (s.status.why === 'aborted') { title = 'Game aborted'; why = 'The game was aborted.'; }
    else if (solo) {
      const res = s.status.res; title = res === '1/2-1/2' ? 'Draw' : res === '1-0' ? 'White won' : 'Black won'; why = (res === '1/2-1/2' ? 'Draw by ' : 'Won by ') + how + '.';
    } else {
      title = o === 'win' ? 'You won' : o === 'loss' ? 'You lost' : 'Draw'; why = (o === 'draw' ? 'Draw by ' : (o === 'win' ? 'Won by ' : 'Lost by ')) + how + '.';
    }
    let h = '<div class="result ' + (solo ? '' : (o || '')) + '"><h2>' + title + '</h2><p>' + esc(why) + '</p>';
    h += '<div class="gacts">' + (s.kind === 'watch' || s.illegal ? '' : '<button class="btn primary" data-act="review">Game review</button>') + (s.kind === 'watch' ? '' : '<button class="btn" data-act="rematch"' + (s.kind === 'friend' && this.rematchSent === s.code ? ' disabled>Request sent' : '>' + (s.kind === 'arena' ? 'Another game' : 'Rematch')) + '</button>') + '<button class="btn" data-act="newgame">' + (s.kind === 'watch' ? 'Back home' : 'New game') + '</button></div>';
    h += '</div>'; return h;
  },
  /* ---------- session lifecycle ---------- */
  attach(s) {
    this.closeOver(); if (Analysis.srcId && Analysis.srcId !== s.id) { Analysis.token++; Analysis.running = false; Analysis.srcId = null; Analysis.onProg = Analysis.onDone = null; }
    this.sess = s; this.result = null; this.nextCode = null; this.rematchSent = null;
    this.flip = s.myColor === 'b'; this.searching = false; this.waiting = null;
    s.on((ev, d) => this.onSess(s, ev, d));
    Snd.start();
    if (s.start) s.start();
    if (curRoute !== 'game') location.hash = 'game'; else this.render();
  },
  onSess(s, ev, d) {
    if (this.sess !== s) return;
    if (ev === 'move') { if (s.view !== null) s.view = null; if (s.kind === 'free' && this.local.flip) this.flip = s.pos.turn === 'b'; if (document.getElementById('boardHost')) this.refresh({ f: d.m.f, t: d.m.t }); }
    else if (ev === 'over') { this.onOver(s); }
    else if (ev === 'think' || ev === 'draw' || ev === 'undo') { if ($('#boardHost')) this.refresh(); }
    else if (ev === 'neterr') { if (!Play.netWarn || Date.now() - Play.netWarn > 8000) { Play.netWarn = Date.now(); toast(window.claude ? 'Could not sync with the other player. Both players need access to this page.' : 'Connection to the game server dropped. Retrying\u2026', 4500); } }
  },
  onOver(s) {
    const o = s.outcome();
    if (s.status.why !== 'aborted' && s.kind !== 'watch' && s.kind !== 'arena') {
      if (s.kind !== 'free') { if (o === 'win') P.stats.w++; else if (o === 'loss') P.stats.l++; else P.stats.d++; }
      if (!s.illegal) { HISTORY.unshift(s.record()); saveHistory(); saveP(); }
    }
    if (s.kind === 'bot' || s.kind === 'friend') applyRating(s);
    if (s.kind === 'friend') { store.set('cur', null); Social.setPlaying(null); if (s.status.why !== 'aborted') Social.publishGame(s); }
    o === 'win' ? Snd.win() : Snd.end();
    if ($('#boardHost')) this.refresh();
    if (s.status.why !== 'aborted' && (s.kind === 'bot' || s.kind === 'friend' || s.kind === 'computer')) setTimeout(() => { if (this.sess === s && curRoute === 'game' && s.status.over) this.showOver(s); }, 650);
  },
  /* ---------- game-over screen: result, rematch / new game, your Brilliant / Great / Best counts ---------- */
  showOver(s) {
    this.ovFor = s.id; Analysis.onProg = () => this.ovTiles(); Analysis.onDone = () => this.ovTiles();
    if (Analysis.srcId !== s.id) { Analysis.loadSession(s); Analysis.srcId = s.id; }
    if (!s.illegal && !Analysis.evals && !Analysis.running && s.moves.length) Analysis.review(true);
    this.ovRender();
  },
  closeOver() { const o = $('#govr'); if (o) o.remove(); this.ovFor = null; },
  ovRender() {
    const s = this.sess; if (!s || this.ovFor !== s.id || !s.status.over) return; let o = $('#govr');
    if (!o) { o = document.createElement('div'); o.id = 'govr'; o.className = 'govr'; document.body.appendChild(o); }
    const res = s.status.res, how = WHY[s.status.why] || s.status.why, cap = t => t.charAt(0).toUpperCase() + t.slice(1);
    const title = res === '1/2-1/2' ? 'Draw' : res === '1-0' ? 'White Wins' : 'Black Wins', opp = s.players[s.myColor === 'w' ? 'b' : 'w'];
    const lbl = s.tc ? 'New ' + tcLabel(s.tc) : 'New game', sent = s.kind === 'friend' && this.rematchSent === s.code;
    const ico = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
    o.innerHTML = '<div class="ovcard"><div class="ovtop"><div class="ovicons"><button data-act="oshare" aria-label="Copy game">' + ico('<circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.2 11l7.6-3.8M8.2 13l7.6 3.8"/>') + '</button><button data-act="osound" aria-label="Sound">' + ico(S.sound ? '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6"/>' : '<path d="M4 9v6h4l5 4V5L8 9zM3 3l18 18"/>') + '</button><span></span><button data-act="oclose" aria-label="Close">' + ico('<path d="M6 6l12 12M18 6L6 18"/>') + '</button></div>' +
      '<h2>' + title + '</h2><p class="ovhow">by ' + esc(cap(how)) + '</p><p class="ovvs">vs ' + esc(opp.name) + (opp.bot ? ' <span class="botb">BOT</span>' : '') + '</p>' + this.ratingChip(s) + '</div>' +
      '<div class="ovbody"><div class="ovbtns"><button class="btn" data-act="orematch"' + (sent ? ' disabled' : '') + '>' + (sent ? 'Request sent' : 'Rematch') + '</button><button class="btn" data-act="onew">' + esc(lbl) + '</button></div>' +
      '<div class="ovtiles" id="ovtiles"></div><button class="btn primary big ovrev" data-act="oreview">' + ico('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.8 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>') + 'Game Review</button></div></div>'; if (s.illegal) { const b = o.querySelector('.ovrev'); if (b) b.remove(); }
    this.ovTiles();
  },
  ratingChip(s) {
    const c = s.ratingChange;
    if (!c) return (s.kind === 'bot' || s.kind === 'friend') ? '<p class="ovrate un">Unrated game</p>' : '';
    return '<p class="ovrate' + (c.delta > 0 ? ' up' : c.delta < 0 ? ' dn' : '') + '"><span>' + CAT_NAME[c.cat] + '</span><b>' + c.after + '</b><i>' + (c.delta > 0 ? '+' : c.delta < 0 ? '\u2212' : '\u00b1') + Math.abs(c.delta) + '</i></p>';
  },
  ovTiles() {
    const t = $('#ovtiles'), s = this.sess; if (!t || !s) return;
    const mine = Analysis.srcId === s.id, c = mine && Analysis.cnt ? Analysis.cnt[s.myColor] : null, busy = mine && Analysis.running;
    /* only show what the player actually earned: tiles with a count of 0 are left out */
    const got = c ? ['brilliant', 'great', 'best'].filter(q => c[q] > 0) : [];
    t.className = 'ovtiles n' + got.length;
    t.innerHTML = got.map(q => '<div class="ovt q-t-' + q + '"><div class="ovn">' + qIcon(q, 34) + '<b>' + c[q] + '</b></div><span>' + QLAB[q] + '</span></div>').join('') +
      (!c && busy ? '<div class="ovprog"><i style="width:' + (Analysis.prog || 0) + '%"></i></div>' : '');
  },
  async tryResume() {
    if (this.sess || this.waiting || this.searching) return;
    const code = store.get('cur', null); if (!code || this.resuming) return;
    this.resuming = true;
    try {
      const net = await getNet(); if (!net) return;
      const s = await net.db.doc('games/' + code).get();
      if (s.exists) { const d = s.data(); if ((d.hostCid === CID || d.guestCid === CID) && d.status === 'playing') { this.startFriend(code, d, net); return; } }
      store.set('cur', null);
    } catch (e) { } finally { this.resuming = false; }
  },
  startFriend(code, d, net) {
    if (this.sess && this.sess.status.over && this.sess.close) this.sess.close();
    const s = new FriendSession(code, d, net);
    store.set('cur', code); Social.setPlaying(code);
    this.attach(s); s.open();
  },
  startWatch(code, d) {
    const s = new SpectateSession(code, d, Social.net); this.attach(s); this.flip = false; s.open(); this.refresh();
  },
  startArena() { this.attach(new ArenaSession()); },
  startLocal() {
    const tcs = [null, { base: 180, inc: 0 }, { base: 300, inc: 0 }, { base: 600, inc: 0 }, { base: 900, inc: 10 }], tc = tcs[this.local.tc];
    const players = { w: { name: 'White', hue: 30 }, b: { name: 'Black', hue: 260 } };
    this.attach(new Session({ kind: 'free', tc, myColor: 'w', players }));
  }
};

/* ---------- actions ---------- */
Acts.ptab = el => { Play.tab = el.dataset.v; Play.renderPanel(); };
Acts.fcol = el => { Play.fcol = el.dataset.v; Play.renderPanel(); };
Acts.tc = el => { Play.tc = { base: +el.dataset.b, inc: +el.dataset.i }; Play.renderPanel(); };
Acts.customTc = () => {
  const m = Math.max(1, Math.min(90, +$('#cm').value || 5)), i = Math.max(0, Math.min(60, +$('#ci').value || 0));
  Play.tc = { base: m * 60, inc: i }; Play.renderPanel();
};
Acts.clevel = el => { Play.cLevel = +el.dataset.v; Play.renderPanel(); };
Acts.ccol = el => { Play.cColor = el.dataset.v; Play.renderPanel(); };
document.addEventListener('change', e => {
  if (e.target.id === 'ctc') Play.cTc = +e.target.value;
  if (e.target.id === 'cdr') Play.cDrill = e.target.value;
});
Acts.findGame = () => {
  if (CFG.flags.online === false) { toast('Online play is paused for a moment. Try again soon.'); return; }
  if (!CFG.tcOpen(Play.tc)) return;
  const tc = Play.tc; Play.searching = true; if (curRoute === 'game') Play.renderPanel(); else location.hash = 'game';
  Play.searchTimer = setTimeout(() => {
    if (!Play.searching) return; Play.searching = false;
    const sp = CFG.v('botSpread', 130), mr = ratingOf(ccCat(tc)).r, target = Math.max(CFG.v('botMin', 100), Math.min(CFG.v('botMax', 2100), Math.round((mr + rnd(-sp, sp) + CFG.botOffset) / 25) * 25));
    const bot = makeBot(target), color = Math.random() < .5 ? 'w' : 'b', me = { name: P.name, hue: P.hue, cc: ccInfo(tc) };
    Play.attach(new BotSession({ kind: 'bot', tc, rated: Play.isRated(), myColor: color, players: color === 'w' ? { w: me, b: bot } : { w: bot, b: me }, bot }));
  }, rnd(1100, 2600));
};
Acts.rated = el => { if (!ratingsOn()) return; Play.rated = el.dataset.v === '1'; document.querySelectorAll('.ratedseg button').forEach(b => b.classList.toggle('on', (b.dataset.v === '1') === Play.rated)); };
Acts.cancelSearch = () => { clearTimeout(Play.searchTimer); Play.searching = false; location.hash = 'play'; };
Acts.startComputer = () => {
  if (!CFG.open('bots')) { toast('Playing the computer is closed right now.'); return; }
  const lv = COMPUTER_LEVELS.find(l => l.n === Play.cLevel), color = Play.cColor === 'r' ? (Math.random() < .5 ? 'w' : 'b') : Play.cColor;
  const tcs = [null, { base: 300, inc: 0 }, { base: 600, inc: 0 }, { base: 900, inc: 10 }], tc = tcs[Play.cTc];
  const dr = DRILLS.find(d => d.id === Play.cDrill);
  const bot = { name: 'Computer \u00b7 ' + lv.name, level: dr ? { depth: 4, ms: 900, noise: 0 } : botLevel(lv.rating), bot: true, hue: 210 };
  const me = { name: P.name, hue: P.hue, cc: ccPic() };
  const col = dr ? 'w' : color;
  const players = col === 'w' ? { w: me, b: bot } : { w: bot, b: me };
  Play.attach(new BotSession({ kind: 'computer', tc: dr ? null : tc, myColor: col, players, bot, startFen: dr ? dr.fen : START_FEN, goal: dr ? dr.goal : null }));
};
async function joinWith(code) {
  try { const r = await joinFriendGame(code); Play.startFriend(r.code, r.d, r.net); }
  catch (e) { toast(e.message === 'offline' ? (window.claude ? 'Friend games need the page opened from its own link while signed in.' : 'Could not reach the game server.') : (e.message || 'Could not join that game.'), 4200); }
}
Acts.nav = el => {
  const s = Play.sess; if (!s) return; const n = s.shownPly(), max = s.moves.length, v = el.dataset.v;
  let t = v === 'first' ? 0 : v === 'prev' ? Math.max(0, n - 1) : v === 'next' ? Math.min(max, n + 1) : max;
  s.view = t >= max ? null : t; Snd.low(); Play.refresh();
};
Acts.goto = el => { const s = Play.sess; const t = +el.dataset.p; s.view = t >= s.moves.length ? null : t; Play.refresh(); };
Acts.flip = () => { Play.flip = !Play.flip; Play.refresh(); };
Acts.resign = el => {
  if (CFG.v('confirmResign', true) && !el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Confirm resign'; setTimeout(() => { if (el.isConnected) { el.textContent = 'Resign'; delete el.dataset.sure; } }, 3000); return; }
  const s = Play.sess; s.resign(s.kind === 'free' ? s.pos.turn : s.myColor);
};
Acts.abort = () => Play.sess.abort();
Acts.draw = async () => {
  const s = Play.sess; if (s.kind !== 'free' && s.moves.length - Play.drawAsked < 10) { toast(s.kind === 'friend' ? 'Draw already offered recently' : 'Try again in a few moves'); return; }
  Play.drawAsked = s.moves.length;
  if (s.kind === 'free') { s.finish('1/2-1/2', 'agreement'); return; }
  if (s.kind === 'friend') { s.offerDraw(); toast('Draw offered'); return; }
  const ok = await s.offerDraw(); toast(ok ? 'Draw accepted' : s.players[s.botColor].name + ' declined the draw');
};
Acts.acceptDraw = () => Play.sess.acceptDraw();
Acts.declineDraw = () => Play.sess.declineDraw();
Acts.undo = () => { if (!Play.sess.undo()) toast('Nothing to take back'); };
Acts.newgame = () => { const s = Play.sess; if (s && s.close) s.close(); Play.sess = null; Play.result = null; Play.flip = false; Play.render(); };
Acts.review = () => { Play.closeOver(); if (Analysis.srcId !== Play.sess.id) Analysis.loadSession(Play.sess); Analysis.openSheetOnLoad = true; location.hash = 'analysis'; };
Acts.rematch = async () => {
  if (!CFG.v('allowRematch', true)) { toast('Rematches are switched off right now.'); return; }
  const s = Play.sess;
  if (s.kind === 'free') { Play.startLocal(); return; }
  if (s.kind === 'arena') { s.close(); Play.startArena(); return; }
  if (s.kind === 'friend') {
    if (Play.rematchSent === s.code) { toast('Rematch request already sent'); return; }
    if (await Social.rematch(s)) { Play.rematchSent = s.code; Play.renderPanel(); }
    return;
  }
  const bot = s.bot, color = s.myColor === 'w' ? 'b' : 'w', me = s.players[s.myColor];
  const players = color === 'w' ? { w: me, b: bot } : { w: bot, b: me };
  Play.attach(new BotSession({ kind: s.kind, tc: s.tc, myColor: color, players, bot, startFen: s.startFen, goal: s.goal }));
};

Acts.oclose = () => Play.closeOver();
Acts.oshare = () => Acts.mshare();
Acts.osound = () => { S.sound = !S.sound; saveS(); if (S.sound) Snd.ok(); Play.ovRender(); };
Acts.oreview = () => Acts.review();
Acts.orematch = async () => { const s = Play.sess; if (s.kind === 'friend') { await Acts.rematch(); Play.ovRender(); } else { Play.closeOver(); Acts.rematch(); } };
Acts.onew = () => { const s = Play.sess; Play.closeOver(); if (s.kind === 'bot' && s.tc) { Play.tc = { base: s.tc.base, inc: s.tc.inc }; Acts.newgame(); Acts.findGame(); } else Acts.newgame(); };
Acts.gopts = () => { Play.menuOpen = !Play.menuOpen; Play.renderGbar(); };
const closeMenu = () => { Play.menuOpen = false; Play.renderGbar(); };
Acts.mflip = () => { closeMenu(); Acts.flip(); };
Acts.mdraw = () => { closeMenu(); Acts.draw(); };
Acts.mabort = () => { closeMenu(); Acts.abort(); };
Acts.mnew = () => { closeMenu(); Acts.newgame(); };
Acts.mrematch = () => { closeMenu(); Acts.rematch(); };
Acts.mreview = () => { closeMenu(); Acts.review(); };
Acts.msettings = () => { closeMenu(); location.hash = 'options'; };
Acts.mshare = () => { closeMenu(); const t = Play.sess.pgn(); try { navigator.clipboard.writeText(t).then(() => toast('Game copied'), () => toast('Could not copy the game')); } catch (e) { toast('Could not copy the game'); } };
Acts.mundo = () => { closeMenu(); Acts.undo(); };
Acts.msound = () => { S.sound = !S.sound; saveS(); closeMenu(); if (S.sound) Snd.ok(); toast(S.sound ? 'Sounds on' : 'Sounds off'); };
Acts.mresign = el => {
  const b = el.querySelector('b');
  if (CFG.v('confirmResign', true) && !el.dataset.sure) { el.dataset.sure = 1; b.textContent = 'Tap again to resign'; setTimeout(() => { if (el.isConnected) { b.textContent = 'Resign'; delete el.dataset.sure; } }, 3000); return; }
  closeMenu(); const s = Play.sess; s.resign(s.kind === 'free' ? s.pos.turn : s.myColor);
};
document.addEventListener('click', e => { if (Play.menuOpen && !e.target.closest('#gbar')) closeMenu(); });

Acts.gback = () => { const s = Play.sess; if (s && !s.status.over && (s.kind === 'bot' || s.kind === 'computer' || s.kind === 'friend')) { toast('Use Options to resign or abort first'); return; } location.hash = 'home'; };
