'use strict';
/* ===== Game review: move classification, review sheet, phone layout for the analysis board ===== */
const QLAB = { brilliant: 'Brilliant', great: 'Great', tricky: 'Tricky', best: 'Best', good: 'Good', inacc: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder' };
const QORDER = ['brilliant', 'great', 'tricky', 'best', 'good', 'inacc', 'mistake', 'miss', 'blunder'];
const QTXT = { brilliant: 'a brilliant move', great: 'a great move', tricky: 'a tricky move', best: 'the best move', good: 'a good move', inacc: 'an inaccuracy', mistake: 'a mistake', miss: 'a miss', blunder: 'a blunder' };
const clipCp = x => Math.max(-1000, Math.min(1000, x));
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
function isSac(pos, m, th) {
  try {
    const pt = m.p.toUpperCase(); if (pt === 'K' || VAL[pt] < 300) return false;
    const mover = pos.turn, p = clonePos(pos); make(p, { f: m.f, t: m.t, p: m.p, c: m.c, pr: m.pr, fl: m.fl });
    const caps = legal(clonePos(p)).filter(x => x.t === m.t && x.c); if (!caps.length) return false;
    const minAtt = Math.min.apply(null, caps.map(x => VAL[x.p.toUpperCase()]));
    const lossIfCap = attacked(p, m.t, mover) ? VAL[pt] - minAtt : VAL[pt], capVal = m.c ? VAL[m.c.toUpperCase()] : 0;
    return lossIfCap - capVal >= (th || 200);
  } catch (e) { return false; }
}
QSYM.skill = '\u2605';
function qIcon(q, sz) { return '<i class="qb q-' + q + ' flat" style="' + (sz ? 'width:' + sz + 'px;height:' + sz + 'px;font-size:' + Math.round(sz * .5) + 'px' : '') + '">' + (QSYM[q] || '') + '</i>'; }

Object.assign(Analysis, {
  reviewMode: false, menuOpen: false, sheet: false,
  async review() {
    const d = this.data, N = d.moves.length; if (!N || this.running) return;
    this.running = true; const tok = ++this.token; this.prog = 0; this.reviewMode = false; if (curRoute === 'analysis') this.sheetUpdate();
    const rows = [];
    for (let i = 0; i < N; i++) {
      const pos = this.posAt(i), r = await EngAnalysis.best(toFEN(pos), { depth: 3, ms: 650, full: true, all: true });
      if (tok !== this.token) return;
      rows.push(r); this.prog = Math.round((i + 1) / (N + 1) * 100); this.progUI(); if (this.onProg) this.onProg();
    }
    const last = this.posAt(N); let lastCp;
    if (legal(clonePos(last)).length === 0) lastCp = inCheck(clonePos(last)) ? (last.turn === 'w' ? -30000 : 30000) : 0;
    else { const r = await EngAnalysis.best(toFEN(last), { depth: 3, ms: 400, full: true }); if (tok !== this.token) return; lastCp = sideScoreToWhite(r.score, last.turn); }
    const ev = rows.map((r, i) => ({ cp: sideScoreToWhite(r.score, this.posAt(i).turn), best: r.uci })); ev.push({ cp: lastCp, best: null });
    const cnt = { w: {}, b: {} }, sum = { w: [0, 0], b: [0, 0] }, adv = { w: { o: [0, 0], t: [0, 0], s: [0, 0] }, b: { o: [0, 0], t: [0, 0], s: [0, 0] } };
    for (const q of QORDER) { cnt.w[q] = 0; cnt.b[q] = 0; }
    const cls = [null];
    for (let i = 0; i < N; i++) {
      const r = rows[i], mv = d.moves[i], by = mv.by, pos = this.posAt(i), all = (r.all || []).slice().sort((a, b) => b.sc - a.sc);
      const bestSc = clipCp(all.length ? all[0].sc : r.score), mine = all.find(x => x.u === uci(mv.m));
      const pl = clipCp(mine ? mine.sc : (by === 'w' ? ev[i + 1].cp : -ev[i + 1].cp)), loss = Math.max(0, bestSc - pl);
      const second = all.length > 1 ? clipCp(all[1].sc) : -1000, only = bestSc - second, prev = cls[i];
      let q;
      if (loss <= 40 && pl >= -80 && bestSc < 650 && isSac(pos, mv.m)) q = 'brilliant';
      else if (loss <= 12) q = (only >= 180 && bestSc > -900 && all.length > 2) ? 'great' : 'best';
      else if (loss <= 45) q = 'good'; else if (loss <= 110) q = 'inacc'; else if (loss <= 240) q = 'mistake'; else q = 'blunder';
      if ((q === 'best' || q === 'good') && loss <= 20 && isSac(pos, mv.m, 100)) q = 'tricky';
      if ((q === 'mistake' || q === 'blunder' || q === 'inacc') && loss >= 100 && bestSc >= 200 && prev && (prev === 'mistake' || prev === 'blunder' || prev === 'miss')) q = 'miss';
      cls.push(q); ev[i + 1].q = q; cnt[by][q]++;
      const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, winPct(bestSc) - winPct(pl))) - 3.1669));
      sum[by][0] += acc; sum[by][1]++;
      const bucket = i < 10 ? 'o' : (mv.m.c || /[+#]/.test(mv.san)) ? 't' : 's'; adv[by][bucket][0] += acc; adv[by][bucket][1]++;
      if (i < 10) { /* opening moves also count towards the other buckets */ const b2 = (mv.m.c || /[+#]/.test(mv.san)) ? 't' : 's'; adv[by][b2][0] += acc; adv[by][b2][1]++; }
    }
    this.acc = { w: sum.w[1] ? Math.round(sum.w[0] / sum.w[1] * 10) / 10 : 100, b: sum.b[1] ? Math.round(sum.b[0] / sum.b[1] * 10) / 10 : 100 };
    const tier = a => a[1] ? (a[0] / a[1] >= 92 ? 'star' : a[0] / a[1] >= 75 ? 'check' : 'dot') : null;
    this.adv = { w: { Opening: tier(adv.w.o), Tactics: tier(adv.w.t), Strategy: tier(adv.w.s) }, b: { Opening: tier(adv.b.o), Tactics: tier(adv.b.t), Strategy: tier(adv.b.s) } };
    const rate = a => Math.round((100 + 2400 * Math.pow(Math.max(0, a - 20) / 80, 2.5)) / 50) * 50;
    this.rating = { w: rate(this.acc.w), b: rate(this.acc.b) };
    this.cnt = cnt; this.cls = cls; this.evals = ev; this.running = false;
    if (curRoute === 'analysis' && this.board && $('#boardHost')) { this.sheetUpdate(); this.panel(); this.show(); } else this.sheetUpdate();
    if (this.onDone) this.onDone();
  },
  /* ----- layout ----- */
  render() {
    if (!this.data) this.setGame(START_FEN, [], 'Analysis board', '*', 'w');
    document.body.classList.add('ingame');
    $('#main').innerHTML = '<div class="play ana">' + ghead() + '<div class="mstrip" id="mstrip"></div><section class="stage"><div class="bwrap evw"><div class="evalbar" id="evbar" aria-label="Evaluation"><i id="evfill"></i><span id="evtxt">0.0</span></div><div id="boardHost"></div></div><div class="coach" id="coach"></div></section><aside class="panel" id="panel"></aside></div>' +
      '<nav class="gbar" id="gbar" aria-label="Board controls"></nav><div class="rsheet" id="rsheet" hidden></div>';
    this.board = new Board($('#boardHost'), { onMove: m => this.userMove(m) }); this.flip = this.flip || false; this.sheet = false; this.menuOpen = false;
    this.show(); this.panel();
    if (this.autostart) { this.autostart = false; this.ply = 0; this.show(); this.togglePlay(); }
    if (this.openSheetOnLoad) { this.openSheetOnLoad = false; this.openSheet(); }
  },
  show() {
    const d = this.data, pos = this.posAt(this.ply); let last = null; if (this.ply) { const m = d.moves[this.ply - 1].m; last = { f: m.f, t: m.t }; }
    const q = this.reviewMode && this.cls && this.ply ? this.cls[this.ply] : null;
    this.board.set({ pos: clonePos(pos), last, flip: !!this.flip, interactive: 'both', badge: q ? { sq: d.moves[this.ply - 1].m.t, q } : null });
    this.live(); this.strip(); this.coach(); this.gbar();
  },
  strip() {
    const st = $('#mstrip'); if (!st) return; const d = this.data, start = fromFEN(d.start); let n = start.full, h = '', first = start.turn === 'b';
    if (first) h += '<span class="sn">' + n + '.</span><span class="sm gap">\u2026</span>';
    d.moves.forEach((m, i) => { const w = (i + (first ? 1 : 0)) % 2 === 0; if (w) h += '<span class="sn">' + (n + Math.floor((i + (first ? 1 : 0)) / 2)) + '.</span>'; const q = this.reviewMode && this.cls ? this.cls[i + 1] : null; h += '<span class="sm' + (this.ply === i + 1 ? ' cur' : '') + (q ? ' q-' + q : '') + '" data-act="aply" data-p="' + (i + 1) + '">' + FIG(m.san) + '</span>'; });
    st.innerHTML = h || '<span class="sn">Make a move on the board</span>'; const c = st.querySelector('.cur'); if (c) st.scrollLeft = c.offsetLeft - st.clientWidth / 2 + c.offsetWidth / 2; else st.scrollLeft = st.scrollWidth;
  },
  coach() {
    const h = $('#coach'); if (!h) return; const d = this.data;
    if (!this.reviewMode || !this.cls || !this.ply) { h.innerHTML = ''; h.hidden = true; return; }
    h.hidden = false; const q = this.cls[this.ply], m = d.moves[this.ply - 1], cp = this.evals[this.ply].cp;
    let extra = '';
    if (q === 'inacc' || q === 'mistake' || q === 'miss' || q === 'blunder') { const b = this.evals[this.ply - 1].best, pos = this.posAt(this.ply - 1), bm = b && legal(clonePos(pos)).find(x => uci(x) === b); if (bm) extra = '<span class="mut">Best was <b>' + FIG(sanOf(clonePos(pos), bm)) + '</b></span>'; }
    h.innerHTML = qIcon(q, 28) + '<div><b>' + FIG(m.san) + ' is ' + QTXT[q] + '</b>' + (extra ? '<br>' + extra : '') + '</div><em>' + scoreText(cp) + '</em>';
  },
  gbar() {
    const g = $('#gbar'); if (!g) return;
    const ic = { opt: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/></svg>', back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', fwd: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>', star: '<svg viewBox="0 0 24 24" class="st"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.8 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>' };
    const it = (act, lbl, svg) => '<button class="mi" data-act="' + act + '"><svg viewBox="0 0 24 24">' + svg + '</svg><b>' + lbl + '</b></button>';
    const menu = this.menuOpen ? '<div class="gmenu" id="gmenu">' + it('aopen', 'Game review', '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.8 6.6 19.8l1.1-6.1L3.2 9.4l6.1-.8z"/>') + it('aflip', 'Flip board', '<path d="M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4"/>') + it('acopy', 'Copy PGN', '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>') + it('areset', 'Reset board', '<path d="M4 12a8 8 0 108-8M4 4v5h5"/>') + '</div>' : '';
    g.innerHTML = '<button data-act="amenu">' + ic.opt + 'Options</button><button class="starb" data-act="astar" aria-label="Game review">' + ic.star + '</button><button data-act="anav" data-v="prev">' + ic.back + 'Back</button><button data-act="anav" data-v="next">' + ic.fwd + 'Forward</button>' + menu;
  },
  panel() {
    const d = this.data, n = this.ply; let mv = '';
    d.moves.forEach((x, i) => {
      if (i % 2 === 0 && x.by === 'w') mv += '<span class="mn">' + (Math.floor(i / 2) + 1) + '.</span>';
      else if (i === 0) mv += '<span class="mn">1...</span>';
      const q = this.cls && this.cls[i + 1];
      mv += '<b class="mv' + (i + 1 === n ? ' cur' : '') + (q ? ' q-' + q : '') + '" data-act="aply" data-p="' + (i + 1) + '">' + FIG(x.san) + (q === 'blunder' ? '??' : q === 'mistake' ? '?' : q === 'inacc' ? '?!' : q === 'brilliant' ? '!!' : q === 'great' ? '!' : '') + '</b>';
    });
    const has = !!(this.evals && this.acc);
    $('#panel').innerHTML = '<div class="card"><h3>' + esc(this.title) + '</h3><p id="bestline" class="mut">Thinking\u2026</p><div class="moves flow" id="amoves">' + (mv || '<p class="mut pad">Make moves on the board, or load a game below.</p>') + '</div>' +
      '<div class="nav"><button class="ib" data-act="aplay" aria-label="' + (this.timer ? 'Pause' : 'Play') + '">' + (this.timer ? '\u275a\u275a' : '\u25b6') + '</button><button class="ib" data-act="anav" data-v="first">\u00ab</button><button class="ib" data-act="anav" data-v="prev">\u2039</button><button class="ib" data-act="anav" data-v="next">\u203a</button><button class="ib" data-act="anav" data-v="last">\u00bb</button><button class="ib" data-act="aflip" aria-label="Flip board">\u21c5</button></div>' +
      '<label class="chk"><input type="checkbox" id="showbest" ' + (this.showBest ? 'checked' : '') + '> Show best move arrow</label>' +
      (d.moves.length ? '<button class="btn primary" data-act="aopen">' + (has ? 'Game review' : 'Run game review') + '</button>' : '') + '</div>' +
      '<div class="card"><h4>Load a game</h4><label class="lbl" for="imp">Paste PGN or FEN</label><textarea id="imp" class="inp" rows="4" placeholder="1. e4 e5 2. Nf3 Nc6 ..."></textarea><div class="gacts"><button class="btn" data-act="doImport">Load</button><button class="btn" data-act="copyPgn">Copy PGN</button><button class="btn ghost" data-act="resetBoard">Reset</button></div></div>';
    const a = $('#amoves'); if (a) { const c = $('.cur', a); if (c) c.scrollIntoView({ block: 'nearest' }); }
  },
  /* ----- the review sheet (like the app's Game Review screen) ----- */
  openSheet() { this.sheet = true; const s = $('#rsheet'); if (!s) return; s.hidden = false; this.sheetUpdate(); if (!this.evals && !this.running && this.data.moves.length) this.review(); },
  closeSheet() { this.sheet = false; const s = $('#rsheet'); if (s) s.hidden = true; },
  progUI() { const b = $('#rvprog'); if (b) b.style.width = this.prog + '%'; },
  sheetUpdate() {
    const s = $('#rsheet'); if (!s || s.hidden) return; const d = this.data, has = !!(this.evals && this.acc && this.cnt);
    const names = d.title || this.title, parts = String(this.title).split(' vs '), wn = parts[0] || 'White', bn = parts[1] || 'Black';
    const av = (c, n) => '<div class="rvp"><span class="av ' + c + '"></span><b>' + esc(n) + '</b></div>';
    const accBox = (c, v) => '<div class="rvacc ' + c + '">' + (has ? v.toFixed(1) : '\u2013') + '</div>';
    const row = q => '<div class="rvr"><span class="l">' + QLAB[q] + '</span><span class="n q-' + q + '">' + (has ? this.cnt.w[q] : 0) + '</span>' + qIcon(q, 26) + '<span class="n q-' + q + '">' + (has ? this.cnt.b[q] : 0) + '</span></div>';
    const adv = k => '<div class="rvr"><span class="l">' + k + '</span><span class="n">' + (has ? this.advIcon(this.adv.w[k]) : '') + '</span><span></span><span class="n">' + (has ? this.advIcon(this.adv.b[k]) : '') + '</span></div>';
    s.innerHTML = '<div class="rhead"><button class="ib" data-act="aclose" aria-label="Close">\u2715</button><h2>Game Review</h2><button class="ib" data-act="aset" aria-label="Settings"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg></button></div><div class="rbody">' + (has ? this.graph() : '') +
      '<div class="rvgrid"><div class="rvr head"><span class="l">Players</span>' + av('w', wn) + '<span></span>' + av('b', bn) + '</div><div class="rvr"><span class="l">Accuracy</span>' + accBox('w', has ? this.acc.w : 0) + '<span></span>' + accBox('b', has ? this.acc.b : 0) + '</div>' +
      '<div class="rvr"><span class="l">Skills</span><span class="n sk">' + (has ? '+' + (this.cnt.w.brilliant + this.cnt.w.great) : '') + '</span>' + qIcon('skill', 26) + '<span class="n sk">' + (has ? '+' + (this.cnt.b.brilliant + this.cnt.b.great) : '') + '</span></div><div class="rvsep"></div>' + QORDER.filter(q => q !== 'good' && q !== 'inacc').map(row).join('') + '<button class="rvmore' + (this.moreRows ? ' open' : '') + '" data-act="arows" aria-label="' + (this.moreRows ? 'Show fewer' : 'Show more') + '"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>' + (this.moreRows ? row('inacc') + row('good') : '') + '<div class="rvr"><span class="l">Game Rating<small class="mut"> estimate</small></span><span class="rvrate w">' + (has ? this.rating.w : '\u2013') + '</span><span></span><span class="rvrate b">' + (has ? this.rating.b : '\u2013') + '</span></div>' + '<div class="rvsep"></div><h4 class="rvh">Advanced Stats</h4>' + adv('Opening') + adv('Tactics') + adv('Strategy') + '<button class="btn big rvnew" data-act="anew">New Game</button></div></div>' +
      '<div class="rfoot">' + (this.running ? '<div class="prog big"><i id="rvprog" style="width:' + (this.prog || 0) + '%"></i></div><p class="mut c">Analysing\u2026 ' + (this.prog || 0) + '%</p>' : '<button class="btn primary big" data-act="astart"' + (has ? '' : ' disabled') + '>Start Review</button>') + '</div>';
  },
  advIcon(t) { return t === 'star' ? qIcon('best', 22) : t === 'check' ? qIcon('good', 22) : t === 'dot' ? '<i class="qb q-inacc flat" style="width:22px;height:22px;font-size:11px">!</i>' : '<span class="mut">\u2013</span>'; },
  startReview() { this.closeSheet(); this.reviewMode = true; this.ply = Math.max(1, this.ply); this.stopPlay(); this.ply = 0; this.show(); this.panel(); },
  graph() {
    const ev = this.evals; if (!ev) return ''; const W = 300, H = 70, n = ev.length - 1; if (n < 1) return '';
    let pts = ''; for (let i = 0; i <= n; i++) { const y = H - barPct(ev[i].cp) / 100 * H, x = i / n * W; pts += x.toFixed(1) + ',' + y.toFixed(1) + ' '; }
    return '<svg class="graph" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Evaluation graph"><rect width="' + W + '" height="' + H + '" fill="#ffffff"/><polygon points="0,' + H + ' ' + pts + W + ',' + H + '" fill="#4a4a4a"/><line x1="0" y1="' + H / 2 + '" x2="' + W + '" y2="' + H / 2 + '" stroke="#9aa0a6" stroke-width="1"/></svg>';
  }
});
Acts.aopen = () => { Analysis.menuOpen = false; Analysis.openSheet(); Analysis.gbar(); };
Acts.aclose = () => Analysis.closeSheet();
Acts.aset = () => { Analysis.closeSheet(); location.hash = 'options'; };
Acts.arows = () => { Analysis.moreRows = !Analysis.moreRows; Analysis.sheetUpdate(); };
Acts.anew = () => { Analysis.closeSheet(); location.hash = 'play'; };
Acts.astart = () => Analysis.startReview();
Acts.amenu = () => { Analysis.menuOpen = !Analysis.menuOpen; Analysis.gbar(); };
Acts.astar = () => { if (!Analysis.evals || !Analysis.reviewMode) { Analysis.openSheet(); return; } Analysis.showBest = !Analysis.showBest; if (!Analysis.showBest) Analysis.board.setArrows([]); else Analysis.live(); };
Acts.acopy = () => { Analysis.menuOpen = false; Analysis.gbar(); Acts.copyPgn(); };
Acts.areset = () => { Analysis.menuOpen = false; Acts.resetBoard(); };
Acts.aflip = () => { Analysis.flip = !Analysis.flip; Analysis.menuOpen = false; Analysis.show(); };
Acts.anav = el => { Analysis.stopPlay(); const n = Analysis.data.moves.length, v = el.dataset.v; Analysis.ply = v === 'first' ? 0 : v === 'prev' ? Math.max(0, Analysis.ply - 1) : v === 'next' ? Math.min(n, Analysis.ply + 1) : n; Analysis.show(); Analysis.panel(); };
Acts.aply = el => { Analysis.stopPlay(); Analysis.ply = +el.dataset.p; Analysis.show(); Analysis.panel(); };
Acts.runReview = () => Analysis.openSheet();
document.addEventListener('click', e => { if (Analysis.menuOpen && !e.target.closest('#gmenu') && !e.target.closest('[data-act="amenu"]')) { Analysis.menuOpen = false; Analysis.gbar(); } });
