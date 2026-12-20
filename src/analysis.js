/* ===== Analysis & game review ===== */
const Analysis = {
  data: null, ply: 0, board: null, evals: null, running: false, token: 0, title: 'Analysis board', timer: null, autostart: false,
  leave() { this.stopPlay(); },
  stopPlay() { if (this.timer) { clearInterval(this.timer); this.timer = null; } },
  togglePlay() {
    if (this.timer) { this.stopPlay(); this.panel(); return; }
    if (this.ply >= this.data.moves.length) this.ply = 0;
    this.show(); this.panel();
    this.timer = setInterval(() => { if (this.ply >= this.data.moves.length) { this.stopPlay(); this.panel(); return; } this.ply++; Snd.move(); this.show(); this.panel(); }, 1000);
  },
  loadSession(s) { this.setGame(s.startFen, s.moves.map(m => m.mv ? ({ f: m.mv.f, t: m.mv.t, p: m.mv.p, c: m.mv.c, pr: m.mv.pr, fl: m.mv.fl }) : null), s.players.w.name + ' vs ' + s.players.b.name, s.status.res, s.myColor); this.srcId = s.id; },
  loadRecord(r) { const p = fromFEN(r.start || START_FEN); const mv = []; for (const u of r.moves) { const m = legal(p).find(x => uci(x) === u); if (!m) break; mv.push(m); make(p, m); } this.setGame(r.start || START_FEN, mv, r.w + ' vs ' + r.b, r.res, r.my); },
  loadMoves(moves, fen, title) { this.setGame(fen, moves, title, '*', 'w'); },
  setGame(fen, moves, title, res, my) {
    const p = fromFEN(fen), list = [];
    for (const m of moves) { const lm = legal(p); const mm = lm.find(x => x.f === m.f && x.t === m.t && x.pr === m.pr); if (!mm) break; const san = sanOf(p, mm, lm); make(p, mm); list.push({ san, m: { f: mm.f, t: mm.t, p: mm.p, c: mm.c, pr: mm.pr, fl: mm.fl }, fen: toFEN(p), by: mm.p === mm.p.toUpperCase() ? 'w' : 'b' }); }
    this.reviewMode = false; this.cls = null; this.cnt = null; this.adv = null; this.data = { start: fen, moves: list, res, my: my || 'w' }; this.ply = 0; this.evals = null; this.acc = null; this.title = title || 'Analysis board'; this.token++; this.running = false; this.pv = null; this.srcId = null;
    this.lastAcc = null;
  },
  posAt(n) { return n === 0 ? fromFEN(this.data.start) : fromFEN(this.data.moves[n - 1].fen); },
  render() {
    if (!this.data) this.setGame(START_FEN, [], 'Analysis board', '*', 'w');
    $('#main').innerHTML = '<div class="play"><section class="stage"><div class="bwrap evw"><div class="evalbar" id="evbar" aria-label="Evaluation"><i id="evfill"></i><span id="evtxt">0.0</span></div><div id="boardHost"></div></div></section><aside class="panel" id="panel"></aside></div>';
    this.board = new Board($('#boardHost'), { onMove: m => this.userMove(m) }); this.flip = this.flip || false;
    this.show(); this.panel();
    if (this.autostart) { this.autostart = false; this.ply = 0; this.show(); this.togglePlay(); }
  },
  userMove(m) {
    const d = this.data; const san = sanOf(this.posAt(this.ply), m);
    const p = this.posAt(this.ply); make(p, m);
    const nm = { san, m: { f: m.f, t: m.t, p: m.p, c: m.c, pr: m.pr, fl: m.fl }, fen: toFEN(p), by: m.p === m.p.toUpperCase() ? 'w' : 'b' };
    if (d.moves[this.ply] && d.moves[this.ply].san === san) { this.ply++; } else { d.moves = d.moves.slice(0, this.ply); d.moves.push(nm); this.evals = null; this.ply++; }
    Snd.move(); this.show(); this.panel();
  },
  show() {
    const d = this.data, pos = this.posAt(this.ply); let last = null; if (this.ply) { const m = d.moves[this.ply - 1].m; last = { f: m.f, t: m.t }; }
    this.board.set({ pos: clonePos(pos), last, flip: !!this.flip, interactive: 'both' });
    this.live();
  },
  async live() {
    const tok = ++this.liveTok || (this.liveTok = 1); this.liveTok = tok;
    const pos = this.posAt(this.ply), turn = pos.turn;
    let cpW;
    const cached = this.evals && this.evals[this.ply];
    if (legal(clonePos(pos)).length === 0) { cpW = inCheck(clonePos(pos)) ? (turn === 'w' ? -30000 : 30000) : 0; this.setBar(cpW); this.pv = null; this.pvText(); return; }
    if (cached) { this.setBar(cached.cp); }
    const r = await EngAnalysis.best(toFEN(pos), { depth: 4, ms: 900, full: true });
    if (tok !== this.liveTok) return;
    cpW = sideScoreToWhite(r.score, turn); this.setBar(cpW); this.pv = { uci: r.uci, cp: cpW, pos };
    this.pvText(); if (this.showBest) this.board.setArrows(this.pv.uci ? [{ f: nameSq(this.pv.uci.slice(0, 2)), t: nameSq(this.pv.uci.slice(2, 4)) }] : []);
  },
  setBar(cpW) {
    const f = $('#evfill'), t = $('#evtxt'); if (!f) return; const pct = barPct(cpW);
    f.style.height = pct + '%'; t.textContent = scoreText(cpW); t.className = cpW >= 0 ? 'lo' : 'hi';
  },
  pvText() {
    const e = $('#bestline'); if (!e) return;
    if (!this.pv || !this.pv.uci) { e.textContent = 'Game over in this position.'; return; }
    const m = legal(clonePos(this.pv.pos)).find(x => uci(x) === this.pv.uci);
    e.innerHTML = 'Engine suggests <b>' + (m ? esc(sanOf(clonePos(this.pv.pos), m)) : this.pv.uci) + '</b> <span class="mut">(' + scoreText(this.pv.cp) + ', depth ' + 4 + ')</span>';
  },
  panel() {
    const d = this.data, n = this.ply; let mv = '';
    d.moves.forEach((x, i) => {
      if (i % 2 === 0 && x.by === 'w') mv += '<span class="mn">' + (Math.floor(i / 2) + 1) + '.</span>';
      else if (i === 0) mv += '<span class="mn">1...</span>';
      const q = this.evals && this.evals[i + 1] && this.evals[i + 1].q;
      mv += '<b class="mv' + (i + 1 === n ? ' cur' : '') + (q ? ' q-' + q : '') + '" data-act="aply" data-p="' + (i + 1) + '">' + esc(x.san) + (q === 'blunder' ? '??' : q === 'mistake' ? '?' : q === 'inacc' ? '?!' : q === 'best' ? '' : '') + '</b>';
    });
    let rev = '';
    if (this.running) rev = '<div class="prog"><i id="revprog" style="width:' + (this.prog || 0) + '%"></i></div><p class="mut">Reviewing\u2026</p>';
    else if (this.evals && this.acc) rev = this.reviewHTML();
    $('#panel').innerHTML = '<div class="card"><h3>' + esc(this.title) + '</h3><p id="bestline" class="mut">Thinking\u2026</p><div class="moves flow" id="amoves">' + (mv || '<p class="mut pad">Make moves on the board, or load a game below.</p>') + '</div>' +
      '<div class="nav"><button class="ib" data-act="aplay" aria-label="' + (this.timer ? 'Pause' : 'Play') + '">' + (this.timer ? '\u275a\u275a' : '\u25b6') + '</button><button class="ib" data-act="anav" data-v="first">\u00ab</button><button class="ib" data-act="anav" data-v="prev">\u2039</button><button class="ib" data-act="anav" data-v="next">\u203a</button><button class="ib" data-act="anav" data-v="last">\u00bb</button><span class="sp"></span><label class="chk tight"><input type="checkbox" id="showbest" ' + (this.showBest ? 'checked' : '') + '> Best move</label><button class="ib" data-act="aflip" aria-label="Flip board">\u21c5</button></div>' +
      (d.moves.length ? '<button class="btn primary" data-act="runReview"' + (this.running ? ' disabled' : '') + '>' + (this.evals ? 'Review again' : 'Run game review') + '</button>' : '') + rev + '</div>' +
      '<div class="card"><h4>Load a game</h4><label class="lbl" for="imp">Paste PGN or FEN</label><textarea id="imp" class="inp" rows="4" placeholder="1. e4 e5 2. Nf3 Nc6 ..."></textarea><div class="gacts"><button class="btn" data-act="doImport">Load</button><button class="btn" data-act="copyPgn">Copy PGN</button><button class="btn" data-act="resetBoard">Reset</button></div></div>';
    const a = $('#amoves'); if (a) { const c = $('.cur', a); if (c) c.scrollIntoView({ block: 'nearest' }); }
  },
  reviewHTML() {
    const a = this.acc, cnt = this.counts;
    const row = (c, n, l) => '<div class="rv"><i class="q-' + c + '"></i><span>' + l + '</span><b>' + (cnt[c] || 0) + '</b></div>';
    return '<div class="review"><div class="accs"><div><b>' + a.w + '%</b><span>White accuracy</span></div><div><b>' + a.b + '%</b><span>Black accuracy</span></div></div>' + this.graph() +
      '<div class="rvg">' + row('best', 0, 'Best / good') + row('inacc', 0, 'Inaccuracies') + row('mistake', 0, 'Mistakes') + row('blunder', 0, 'Blunders') + '</div></div>';
  },
  graph() {
    const ev = this.evals; if (!ev) return ''; const W = 300, H = 70, n = ev.length - 1; if (n < 1) return '';
    let pts = ''; for (let i = 0; i <= n; i++) { const y = H - barPct(ev[i].cp) / 100 * H, x = i / n * W; pts += x.toFixed(1) + ',' + y.toFixed(1) + ' '; }
    const cx = this.ply / n * W;
    return '<svg class="graph" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Evaluation graph"><rect width="' + W + '" height="' + H + '" fill="var(--gbg)"/><polygon points="0,' + H + ' ' + pts + W + ',' + H + '" fill="var(--gfill)"/><line x1="0" y1="' + H / 2 + '" x2="' + W + '" y2="' + H / 2 + '" stroke="var(--line)" stroke-width="1"/><line x1="' + cx + '" y1="0" x2="' + cx + '" y2="' + H + '" stroke="var(--accent)" stroke-width="1.5"/></svg>';
  },
  async review() {
    const d = this.data; if (!d.moves.length || this.running) return;
    this.running = true; const tok = ++this.token; this.prog = 0; this.panel();
    const ev = []; const N = d.moves.length;
    for (let i = 0; i <= N; i++) {
      if (tok !== this.token) return;
      const pos = this.posAt(i), turn = pos.turn; let cp;
      if (legal(clonePos(pos)).length === 0) cp = inCheck(clonePos(pos)) ? (turn === 'w' ? -30000 : 30000) : 0;
      else { const r = await EngAnalysis.best(toFEN(pos), { depth: 3, ms: 250, full: true }); cp = sideScoreToWhite(r.score, turn); ev.push({ cp, best: r.uci }); this.prog = Math.round(i / N * 100); const p = $('#revprog'); if (p) p.style.width = this.prog + '%'; continue; }
      ev.push({ cp, best: null }); this.prog = Math.round(i / N * 100);
    }
    if (tok !== this.token) return;
    const sums = { w: [0, 0], b: [0, 0] }; this.counts = { best: 0, inacc: 0, mistake: 0, blunder: 0 };
    for (let i = 1; i <= N; i++) {
      const by = d.moves[i - 1].by, before = ev[i - 1].cp, after = ev[i].cp;
      const loss = Math.max(0, by === 'w' ? before - after : after - before), cl = Math.min(loss, 1000);
      let q = 'best'; if (cl > 300) q = 'blunder'; else if (cl > 150) q = 'mistake'; else if (cl > 60) q = 'inacc';
      ev[i].q = q; this.counts[q]++;
      const acc = Math.max(0, Math.min(100, 103.17 * Math.exp(-0.004354 * cl * 0.35) - 3.17)); sums[by][0] += acc; sums[by][1]++;
    }
    this.acc = { w: sums.w[1] ? Math.round(sums.w[0] / sums.w[1]) : 100, b: sums.b[1] ? Math.round(sums.b[0] / sums.b[1]) : 100 };
    this.evals = ev; this.running = false; this.panel(); this.live();
  },
  parse(text) {
    text = text.trim(); if (!text) return null;
    const fenM = text.match(/\[FEN "([^"]+)"\]/); let fen = START_FEN;
    if (fenM) fen = fenM[1]; else if (/^[rnbqkpRNBQKP1-8\/]+ [wb] /.test(text) && text.split('/').length === 8) { try { const p = fromFEN(text); return { fen: text, moves: [] }; } catch (e) { } }
    let body = text.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/;[^\n]*/g, ' ').replace(/\$\d+/g, ' ');
    body = body.replace(/\d+\.(\.\.)?/g, ' ').replace(/1-0|0-1|1\/2-1\/2|\*/g, ' ');
    const p = fromFEN(fen), mv = [];
    for (const tk of body.split(/\s+/).filter(Boolean)) { const m = moveFromSAN(p, tk); if (!m) break; mv.push({ f: m.f, t: m.t, p: m.p, c: m.c, pr: m.pr, fl: m.fl }); make(p, m); }
    return { fen, moves: mv, white: (text.match(/\[White "([^"]*)"\]/) || [])[1], black: (text.match(/\[Black "([^"]*)"\]/) || [])[1] };
  }
};
Acts.aplay = () => Analysis.togglePlay();
Acts.aply_old = el => { Analysis.stopPlay(); Analysis.ply = +el.dataset.p; Analysis.show(); Analysis.panel(); };
Acts.anav = el => { Analysis.stopPlay(); const n = Analysis.data.moves.length, v = el.dataset.v; Analysis.ply = v === 'first' ? 0 : v === 'prev' ? Math.max(0, Analysis.ply - 1) : v === 'next' ? Math.min(n, Analysis.ply + 1) : n; Snd.low(); Analysis.show(); Analysis.panel(); };
Acts.aflip = () => { Analysis.flip = !Analysis.flip; Analysis.show(); };
Acts.runReview = () => Analysis.review();
Acts.resetBoard = () => { Analysis.setGame(START_FEN, [], 'Analysis board', '*', 'w'); Analysis.render(); };
Acts.doImport = () => {
  const r = Analysis.parse($('#imp').value); if (!r) { toast('Paste a PGN or FEN first'); return; }
  Analysis.setGame(r.fen, r.moves, r.white && r.black ? r.white + ' vs ' + r.black : 'Imported game', '*', 'w'); Analysis.render(); toast(r.moves.length ? 'Loaded ' + r.moves.length + ' moves' : 'Position loaded');
};
Acts.copyPgn = () => {
  const d = Analysis.data; const p = fromFEN(d.start); let parts = [], n = p.full;
  d.moves.forEach((m, i) => { if (m.by === 'w') parts.push(n + '. ' + m.san); else { parts.push((i === 0 ? n + '... ' : '') + m.san); n++; } });
  const txt = (d.start !== START_FEN ? '[SetUp "1"]\n[FEN "' + d.start + '"]\n\n' : '') + parts.join(' ');
  try { navigator.clipboard.writeText(txt).then(() => toast('PGN copied'), () => { $('#imp').value = txt; $('#imp').select(); toast('Press Ctrl+C to copy'); }); } catch (e) { $('#imp').value = txt; $('#imp').select(); }
};
document.addEventListener('change', e => { if (e.target.id === 'showbest') { Analysis.showBest = e.target.checked; if (!Analysis.showBest) Analysis.board.setArrows([]); else Analysis.live(); } });

