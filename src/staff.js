/* ===== Staff game tools. Part of the staff payload: only admin accounts ever receive this code (admin action 'ui').
   They work in games against a bot, the computer, or on one device. They are refused in games against another person.
   The public game code only calls the small StaffHook object below, which is null for everyone else. ===== */
const Staff = {
  KINDS: ['bot', 'computer', 'free'], key: 'pc.staff',
  /* every cheat: key, name, what it does, group. The console's Cheats tab and the in-game panel both draw their switches from this list. */
  CHEATS: [
    ['autobest', 'Next best move', 'Lights up the piece to move and the square to move it to, only on your screen', 'Help'],
    ['hinttext', 'Say the best move', 'Writes the best move in words, e.g. "Knight g1 to f3"', 'Help'],
    ['showeval', 'Show evaluation', 'The score for the position, shown on the Staff button', 'Help'],
    ['predict', 'Peek at the bot\u2019s reply', 'A red arrow shows what the other side would play next', 'Help'],
    ['threats', 'Threat map', 'Tints every square the other side attacks', 'Help'],
    ['hanging', 'Hanging pieces', 'Rings every piece that nothing defends', 'Help'],
    ['auto', 'Engine plays my moves', 'The engine picks my moves for me', 'Help'],
    ['freeze', 'Freeze my clock', 'My clock does not run on my turn', 'Clocks'],
    ['drain', 'Drain their clock', 'The other side\u2019s clock runs three times faster', 'Clocks'],
    ['bonus', '+5 seconds every move', 'I get five extra seconds each time I move', 'Clocks'],
    ['dumb', 'Blundering bot', 'The bot plays random legal moves', 'Bot'],
    ['super', 'Perfect bot', 'The bot plays as hard as it can', 'Bot'],
    ['pacifist', 'Pacifist bot', 'The bot never captures unless it has no other move', 'Bot'],
    ['hold', 'Hold the bot', 'The bot waits until you press Bot moves now', 'Bot'],
    ['either', 'Control the bot', 'Move the bot\u2019s pieces on its turn (legal moves)', 'Rule breaking'],
    ['illegal', 'Illegal moves', 'Move any piece to any square, either colour, ignoring check', 'Rule breaking'],
    ['chaos', 'Total chaos', 'Control the bot and play illegal moves, and the game never ends, whatever state it is in. It may become unplayable.', 'Rule breaking']
  ],
  t: {}, busy: false, open: false, ev: '', abKey: '', bm: null, pm: null,
  swHTML(pre, s) { let g = '', h = ''; for (const c of this.CHEATS) { if (c[3] !== g) { g = c[3]; h += '<h4 class="cgrp">' + g + '</h4>'; } h += '<label class="swrow"><span><b>' + c[1] + '</b><i>' + c[2] + '</i></span><input type="checkbox" id="' + pre + c[0] + '"' + (this.t[c[0]] ? ' checked' : '') + ' data-act="staff" data-do="sw" data-v="' + c[0] + '"' + (c[0] === 'hold' && s && !s.botColor ? ' disabled' : '') + '></label>'; } return h; },
  load() { try { Object.assign(this.t, JSON.parse(localStorage.getItem(this.key) || '{}')); } catch (e) { } const t = {}; for (const c of this.CHEATS) t[c[0]] = !!this.t[c[0]]; this.t = t; },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.t)); } catch (e) { } },
  /* only a signed-in admin, and only a game with no other person in it */
  ok(s) { return !!(s && Acc.me && Acc.me.admin && this.KINDS.includes(s.kind)); },
  any() { return Object.keys(this.t).some(k => this.t[k]); },
  /* a position the engine can safely look at: one king each, no pawns on the end ranks */
  sane(p) { const n = c => p.b.filter(x => x === c).length; return n('K') === 1 && n('k') === 1 && !p.b.slice(0, 8).concat(p.b.slice(56)).some(x => x === 'P' || x === 'p'); },
  taint(s) { if (!s.tainted) { s.tainted = true; s.rated = false; } },
  /* ---------- hooks called by the game code ---------- */
  board(s, inter) {
    if (!this.ok(s) || !this.any()) return null;
    const botTurn = s.botColor && s.pos.turn === s.botColor;
    let i = inter, free = false;
    if (this.t.either || (this.t.hold && botTurn)) i = 'both';
    if (this.t.illegal || this.t.chaos) { free = true; i = 'both'; }
    if (this.t.chaos) i = 'both';
    return { inter: i, free };
  },
  hold(s) { return this.ok(s) && !!s.botColor && (this.t.hold || (this.t.chaos && !this.sane(s.pos))); },
  /* total chaos: nothing ends the game */
  status(s) { return this.ok(s) && this.t.chaos ? { over: false } : null; },
  /* bot strength and choice */
  level(s, lv) { if (!this.ok(s)) return null; if (this.t.super) return Object.assign({}, lv, { depth: Math.max(lv.depth || 3, 6), ms: 2500, noise: 0 }); return null; },
  pick(s, res) {
    if (!this.ok(s) || !(this.t.dumb || this.t.pacifist)) return null; let all = []; try { all = legal(s.pos); } catch (e) { return null; } if (!all.length) return null;
    const ra = a => a[Math.floor(Math.random() * a.length)];
    if (this.t.dumb) return { uci: uci(ra(all)) };
    const quiet = all.filter(m => !m.c), cur = res && res.uci && all.find(x => uci(x) === res.uci);
    return cur && cur.c && quiet.length ? { uci: uci(ra(quiet)) } : null;
  },
  moved(s, m) { if (!this.ok(s)) return; if (this.t.bonus && s.tc && s.clock && !s.status.over) s.clock[s.pos.turn] += 5000; if (m.ill) { s.illegal = true; this.taint(s); } else if (this.any()) this.taint(s); },
  after(s) {
    const want = this.ok(s) && curRoute === 'game'; let b = document.getElementById('staffbtn');
    if (!want) { if (b) b.remove(); const p = document.getElementById('staffpanel'); if (p) p.remove(); this.open = false; return; }
    if (!b) { b = document.createElement('button'); b.id = 'staffbtn'; b.type = 'button'; b.dataset.act = 'staff'; b.dataset.do = 'toggle'; document.body.appendChild(b); }
    this.watch(s); this.marks(s);
    b.textContent = 'Staff' + (this.t.showeval && this.ev ? ' ' + this.ev : '') + (this.any() ? ' \u25cf' : ''); b.className = 'staffbtn' + (this.any() ? ' on' : '');
    if (this.open) this.paint();
  },
  /* best move, evaluation and the bot's likely reply, recomputed whenever the position changes */
  watch(s) {
    const need = this.t.autobest || this.t.showeval || this.t.hinttext, pre = this.t.predict;
    if (!(need || pre) || s.status.over || !this.sane(s.pos)) { if (!this.t.showeval) this.ev = ''; this.abKey = ''; this.bm = null; this.pm = null; this.hint(); return; }
    const fen = toFEN(s.pos), mine = s.kind === 'free' || s.pos.turn === s.myColor; if (fen === this.abKey) return; this.abKey = fen; this.bm = null; this.pm = null;
    const fresh = () => Play.sess === s && toFEN(s.pos) === fen && curRoute === 'game';
    if (need) EngAnalysis.best(fen, { depth: 4, ms: 700, noise: 0 }).then(r => {
      if (!fresh()) return; const turn = s.pos.turn, w = r && typeof r.score === 'number' ? sideScoreToWhite(r.score, turn) : null;
      if (this.t.showeval && w !== null) this.ev = scoreText(w);
      const m = r && r.uci && legal(s.pos).find(x => uci(x) === r.uci);
      if (m && (this.t.autobest || this.t.hinttext) && mine) this.bm = { fen, f: m.f, t: m.t, san: sanOf(s.pos, m), piece: PNAME[(m.p || '').toUpperCase()] || 'Piece' };
      this.marks(s); this.btn(s);
    }).catch(() => { });
    if (pre && s.botColor && s.pos.turn === s.myColor && !inCheck(clonePos(s.pos))) {
      const q = fen.split(' '); q[1] = q[1] === 'w' ? 'b' : 'w'; if (q.length > 3) q[3] = '-';
      EngAnalysis.best(q.join(' '), { depth: 3, ms: 500, noise: 0 }).then(r => { if (!fresh()) return; const sw = fromFEN(q.join(' ')), m = r && r.uci && legal(sw).find(x => uci(x) === r.uci); if (m) { this.pm = { fen, f: m.f, t: m.t }; this.marks(s); } }).catch(() => { });
    }
  },
  btn(s) { const b = document.getElementById('staffbtn'); if (b) b.textContent = 'Staff' + (this.t.showeval && this.ev ? ' ' + this.ev : '') + (this.any() ? ' \u25cf' : ''); this.hint(); },
  /* one line in words under the board area */
  hint() {
    let h = document.getElementById('staffhint'); const m = this.t.hinttext && this.bm && Play.sess && this.bm.fen === toFEN(Play.sess.pos) ? this.bm : null;
    if (!m || curRoute !== 'game') { if (h) h.remove(); return; }
    if (!h) { h = document.createElement('div'); h.id = 'staffhint'; h.className = 'staffhint'; document.body.appendChild(h); }
    h.textContent = 'Best: ' + m.piece + ' ' + sqName(m.f) + ' to ' + sqName(m.t) + ' (' + m.san + ')';
  },
  /* paint the cheats on the board: best move squares and arrows, threat map, hanging pieces */
  marks(s) {
    const g = document.querySelector('#boardHost .grid, .board .grid'); if (!g || !Play.board) return;
    g.querySelectorAll('.cht').forEach(e => e.classList.remove('cht', 'cht-from', 'cht-to', 'cht-thr', 'cht-hang'));
    const sq = i => g.querySelector('[data-i="' + i + '"]'), add = (i, c) => { const e = sq(i); if (e) e.classList.add('cht', c); }, fen = toFEN(s.pos), p = s.pos;
    if (!this.ok(s) || s.view !== null || s.status.over) { return; }
    const arrows = [];
    if (this.t.autobest && this.bm && this.bm.fen === fen) { add(this.bm.f, 'cht-from'); add(this.bm.t, 'cht-to'); arrows.push({ f: this.bm.f, t: this.bm.t }); }
    if (this.t.predict && this.pm && this.pm.fen === fen) arrows.push({ f: this.pm.f, t: this.pm.t, c: '#e5484d' });
    if ((this.t.threats || this.t.hanging) && this.sane(p)) {
      const me = s.kind === 'free' ? p.turn : s.myColor, opp = me === 'w' ? 'b' : 'w';
      for (let i = 0; i < 64; i++) {
        if (this.t.threats && attacked(p, i, opp)) add(i, 'cht-thr');
        const pc = p.b[i]; if (this.t.hanging && pc && pc.toUpperCase() !== 'K') { const c = pc === pc.toUpperCase() ? 'w' : 'b', o = c === 'w' ? 'b' : 'w'; if (attacked(p, i, o) && !attacked(p, i, c)) add(i, 'cht-hang'); }
      }
    }
    if (arrows.length || this.t.autobest || this.t.predict) Play.board.setArrows(arrows);
  },
  /* ---------- panel ---------- */
  paint() {
    const s = Play.sess; let p = document.getElementById('staffpanel');
    if (!s || !this.ok(s)) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'staffpanel'; p.className = 'staffpanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Staff game tools'); document.body.appendChild(p); }
    const bot = !!s.botColor, clock = !!s.tc, act = (d, l, x) => '<button class="btn sm" data-act="staff" data-do="' + d + '"' + (x || '') + '>' + l + '</button>';
    p.innerHTML = '<div class="sphead"><b>Staff game tools</b><button class="lnk" data-act="staff" data-do="toggle" aria-label="Close">\u2715</button></div>' +
      '<p class="note">Only in games against a bot, the computer or on one device. Using them makes the game unrated.' + (s.illegal ? ' This game has illegal moves, so it is not saved or reviewed.' : s.tainted ? ' This game is unrated.' : '') + '</p>' +
      this.swHTML('st-', s) +
      '<div class="gacts">' + (bot ? act('botnow', 'Bot moves now') : '') + act('best', 'Show best move') + act('undo', 'Undo move') + (clock ? act('addme', '+1 min me') + act('addopp', '+1 min them') + act('flag', 'Flag them') : '') + '</div>' +
      (bot ? '<label class="lbl" for="st-rate">Bot rating (100 to 3200)</label><div class="cform"><input id="st-rate" class="inp sm" inputmode="numeric" value="' + Math.round((s.bot && s.bot.rating) || 1000) + '"><button class="btn sm" data-act="staff" data-do="rate">Set</button></div>' : '') +
      '<label class="lbl" for="st-fen">Set up a position (FEN)</label><div class="cform"><input id="st-fen" class="inp mono" value="' + esc(toFEN(s.pos)) + '" autocomplete="off" spellcheck="false"><button class="btn sm" data-act="staff" data-do="fen">Load</button></div>' +
      '<div class="gacts"><button class="btn sm" data-act="staff" data-do="win">I win</button><button class="btn sm" data-act="staff" data-do="draw">Draw</button><button class="btn sm" data-act="staff" data-do="lose">They win</button></div>';
  },
  async act(el) {
    const s = Play.sess, d = el.dataset.do; if (d === 'toggle') { this.open = !this.open; if (!this.open) { const p = document.getElementById('staffpanel'); if (p) p.remove(); } else this.paint(); return; }
    if (d === 'sw') {
      const k = el.dataset.v; this.t[k] = el.checked; this.save(); this.abKey = '';
      if (!this.ok(s)) { const c = document.getElementById('cheatcount'); if (c) c.textContent = Object.keys(this.t).filter(x => this.t[x]).length; return; }
      if (this.t[k]) this.taint(s);
      if (k === 'chaos' && el.checked) { s.illegal = true; if (s.status && !s.status.over) { /* nothing ends the game now */ } }
      if (k === 'hold' && el.checked) { s.tok++; if (s.thinking) { s.thinking = false; s.emit('think', false); } }
      if ((k === 'hold' || k === 'chaos') && !el.checked && s.maybeThink) s.maybeThink();
      if (!this.t.showeval) this.ev = ''; this.bm = null; this.pm = null; if (Play.board && !this.t.autobest && !this.t.predict) Play.board.setArrows([]);
      Play.refresh(); this.paint(); return;
    }
    if (!this.ok(s)) return; const over = s.status.over, refresh = () => { Play.refresh(); this.paint(); };
    if (over && d !== 'fen') { toast('The game is over.'); return; }
    if (d === 'botnow' && s.think) { this.taint(s); s.tok++; s.think(); toast('Bot is thinking'); }
    else if (d === 'best') { const r = await EngAnalysis.best(toFEN(s.pos), { depth: 4, ms: 900, noise: 0 }); const m = r && r.uci && legal(s.pos).find(x => uci(x) === r.uci); if (m && Play.board) { Play.board.setArrows([{ f: m.f, t: m.t }]); toast('Best move: ' + sanOf(s.pos, m)); } else toast('No move found'); }
    else if (d === 'undo') { this.undo(s); refresh(); }
    else if (d === 'addme') { this.taint(s); s.clock[s.myColor] += 60000; refresh(); }
    else if (d === 'addopp') { this.taint(s); s.clock[s.myColor === 'w' ? 'b' : 'w'] += 60000; refresh(); }
    else if (d === 'flag') { this.taint(s); s.clock[s.myColor === 'w' ? 'b' : 'w'] = 0; s.flagCheck(); refresh(); }
    else if (d === 'rate') { const r = Math.round(+($('#st-rate') || {}).value); if (!(r >= 100 && r <= 3200) || !s.bot) { toast('Enter a rating from 100 to 3200.'); return; } this.taint(s); s.bot.rating = r; s.bot.level = botLevel(r); s.bot.cc = { r, rd: 60 }; toast('Bot set to ' + r); refresh(); }
    else if (d === 'fen') { this.setup(s, ($('#st-fen') || {}).value || ''); refresh(); }
    else if (d === 'win' || d === 'draw' || d === 'lose') {
      this.taint(s); const mine = s.myColor, res = d === 'draw' ? '1/2-1/2' : (d === 'win') === (mine === 'w') ? '1-0' : '0-1'; s.tok++; s.finish(res, 'ended by staff'); this.open = false; const p = document.getElementById('staffpanel'); if (p) p.remove();
    }
  },
  undo(s) {
    if (!s.moves.length) { toast('Nothing to undo.'); return; } this.taint(s); s.tok++; if (s.thinking) { s.thinking = false; s.emit('think', false); }
    const pop = () => { s.moves.pop(); s.keys.pop(); const l = s.moves[s.moves.length - 1]; s.pos = fromFEN(l ? l.fen : s.startFen); s.lastMove = l ? { f: l.mv.f, t: l.mv.t } : null; };
    pop(); if (s.botColor && s.pos.turn !== s.myColor && s.moves.length) pop();
    s.view = null; if (s.moves.length < 2) s.running = false; else s.turnStart = Date.now(); s.drawOffer = null;
  },
  setup(s, fen) {
    const p = (() => { try { return fromFEN(fen); } catch (e) { return null; } })();
    if (!p || String(fen).trim().split(/\s+/).length < 2) { toast('That is not a valid FEN.'); return; }
    const n = c => p.b.filter(x => x === c).length; if (n('K') !== 1 || n('k') !== 1) { toast('A position needs exactly one king of each colour.'); return; }
    if (p.b.slice(0, 8).concat(p.b.slice(56)).some(x => x === 'P' || x === 'p')) { toast('Pawns cannot stand on the first or last rank.'); return; }
    this.taint(s); s.illegal = true; s.tok++; if (s.thinking) { s.thinking = false; s.emit('think', false); }
    s.startFen = toFEN(p); s.pos = p; s.moves = []; s.keys = [posKey(p)]; s.lastMove = null; s.view = null; s.running = false; s.status = { over: false }; s.turnStart = 0;
    if (s.maybeThink) s.maybeThink();
  },
  /* the engine plays my side while "Engine plays my moves" is on */
  tick() {
    const s = Play.sess; if (!this.t.auto || this.busy || curRoute !== 'game' || !this.ok(s) || s.status.over || s.view !== null) return;
    if (s.kind !== 'free' && s.pos.turn !== s.myColor) return; this.busy = true; const fen = toFEN(s.pos);
    EngAnalysis.best(fen, { depth: 3, ms: 500, noise: 0 }).then(r => {
      this.busy = false; if (Play.sess !== s || s.status.over || toFEN(s.pos) !== fen || !this.t.auto) return;
      const m = r && r.uci && legal(s.pos).find(x => uci(x) === r.uci); if (m) Play.userMove(m);
    }).catch(() => { this.busy = false; });
  }
};
Staff.load();
const PNAME = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn' };
StaffHook = { board: (s, i) => Staff.board(s, i), hold: s => Staff.hold(s), moved: (s, m) => Staff.moved(s, m), after: s => Staff.after(s), S: Staff, status: s => Staff.status(s), level: (s, l) => Staff.level(s, l), pick: (s, r) => Staff.pick(s, r) };
setInterval(() => Staff.tick(), 700);
/* freeze: push my turn start forward so my clock never runs down on my own turn */
setInterval(() => { const s = Play.sess; if (Staff.t.freeze && curRoute === 'game' && Staff.ok(s) && s.running && !s.status.over && s.pos.turn === s.myColor) s.turnStart = Date.now(); }, 150);
/* drain: while it is the other side's turn their clock loses extra time */
setInterval(() => { const s = Play.sess; if (Staff.t.drain && curRoute === 'game' && Staff.ok(s) && s.running && !s.status.over && s.pos.turn !== s.myColor && s.turnStart) s.turnStart -= 300; }, 150);
Acts.staff = (el, e) => { if (e && el.tagName === 'A') e.preventDefault(); Staff.act(el); };
