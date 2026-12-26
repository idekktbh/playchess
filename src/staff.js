/* ===== Staff game tools. Part of the staff payload: only admin accounts ever receive this code (admin action 'ui').
   They work in games against a bot, the computer, or on one device. They are refused in games against another person.
   The public game code only calls the small StaffHook object below, which is null for everyone else. ===== */
const Staff = {
  KINDS: ['bot', 'computer', 'free'], key: 'pc.staff',
  t: { illegal: false, either: false, hold: false, auto: false, autobest: false, showeval: false, freeze: false }, busy: false, open: false, ev: '', abKey: '',
  load() { try { Object.assign(this.t, JSON.parse(localStorage.getItem(this.key) || '{}')); } catch (e) { } for (const k of Object.keys(this.t)) this.t[k] = !!this.t[k]; },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.t)); } catch (e) { } },
  /* only a signed-in admin, and only a game with no other person in it */
  ok(s) { return !!(s && Acc.me && Acc.me.admin && this.KINDS.includes(s.kind)); },
  any() { return this.t.illegal || this.t.either || this.t.hold || this.t.auto || this.t.autobest || this.t.showeval || this.t.freeze; },
  taint(s) { if (!s.tainted) { s.tainted = true; s.rated = false; } },
  /* ---------- hooks called by the game code ---------- */
  board(s, inter) {
    if (!this.ok(s) || !this.any()) return null;
    const botTurn = s.botColor && s.pos.turn === s.botColor;
    let i = inter, free = false;
    if (this.t.either || (this.t.hold && botTurn)) i = 'both';
    if (this.t.illegal) { free = true; i = 'both'; }
    return { inter: i, free };
  },
  hold(s) { return this.ok(s) && this.t.hold && !!s.botColor; },
  moved(s, m) { if (!this.ok(s)) return; if (m.ill) { s.illegal = true; this.taint(s); } else if (this.any()) this.taint(s); },
  after(s) {
    const want = this.ok(s) && curRoute === 'game'; let b = document.getElementById('staffbtn');
    if (!want) { if (b) b.remove(); const p = document.getElementById('staffpanel'); if (p) p.remove(); this.open = false; return; }
    if (!b) { b = document.createElement('button'); b.id = 'staffbtn'; b.type = 'button'; b.dataset.act = 'staff'; b.dataset.do = 'toggle'; document.body.appendChild(b); }
    this.watch(s);
    b.textContent = 'Staff' + (this.t.showeval && this.ev ? ' ' + this.ev : '') + (this.any() ? ' \u25cf' : ''); b.className = 'staffbtn' + (this.any() ? ' on' : '');
    if (this.open) this.paint();
  },
  /* best move arrow and evaluation for the side to move, recomputed whenever the position changes */
  watch(s) {
    if (!(this.t.autobest || this.t.showeval) || s.status.over) { if (!this.t.showeval) this.ev = ''; this.abKey = ''; return; }
    const fen = toFEN(s.pos), mine = s.kind === 'free' || s.pos.turn === s.myColor; if (fen === this.abKey) return; this.abKey = fen;
    EngAnalysis.best(fen, { depth: 4, ms: 700, noise: 0 }).then(r => {
      if (Play.sess !== s || toFEN(s.pos) !== fen || curRoute !== 'game') return;
      const turn = s.pos.turn, w = r && typeof r.score === 'number' ? sideScoreToWhite(r.score, turn) : null;
      if (this.t.showeval && w !== null) { this.ev = scoreText(w); const b = document.getElementById('staffbtn'); if (b) b.textContent = 'Staff ' + this.ev + (this.any() ? ' \u25cf' : ''); }
      if (this.t.autobest && mine && Play.board && s.view === null) { const m = r && r.uci && legal(s.pos).find(x => uci(x) === r.uci); if (m) Play.board.setArrows([{ f: m.f, t: m.t }]); }
    }).catch(() => { });
  },
  /* ---------- panel ---------- */
  paint() {
    const s = Play.sess; let p = document.getElementById('staffpanel');
    if (!s || !this.ok(s)) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'staffpanel'; p.className = 'staffpanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Staff game tools'); document.body.appendChild(p); }
    const sw = (k, l, d) => '<label class="swrow"><span><b>' + l + '</b><i>' + d + '</i></span><input type="checkbox" id="st-' + k + '"' + (this.t[k] ? ' checked' : '') + ' data-act="staff" data-do="sw" data-v="' + k + '"' + (k === 'hold' && !s.botColor ? ' disabled' : '') + '></label>';
    const bot = !!s.botColor, clock = !!s.tc, act = (d, l, x) => '<button class="btn sm" data-act="staff" data-do="' + d + '"' + (x || '') + '>' + l + '</button>';
    p.innerHTML = '<div class="sphead"><b>Staff game tools</b><button class="lnk" data-act="staff" data-do="toggle" aria-label="Close">\u2715</button></div>' +
      '<p class="note">Only in games against a bot, the computer or on one device. Using them makes the game unrated.' + (s.illegal ? ' This game has illegal moves, so it is not saved or reviewed.' : s.tainted ? ' This game is unrated.' : '') + '</p>' +
      sw('illegal', 'Illegal moves', 'Move any piece to any square, either colour, ignoring check') + sw('either', 'Move for both sides', 'Move the bot\u2019s pieces on its turn (legal moves)') +
      sw('hold', 'Hold the bot', 'The bot waits until you press Bot moves now') + sw('auto', 'Engine plays my moves', 'The engine picks my moves for me') + sw('autobest', 'Best move every turn', 'The engine\u2019s best move is highlighted on your turn') + sw('showeval', 'Show evaluation', 'The score for the position, shown on the Staff button') + sw('freeze', 'Freeze my clock', 'My clock does not run on my turn') +
      '<div class="gacts">' + (bot ? act('botnow', 'Bot moves now') : '') + act('best', 'Show best move') + act('undo', 'Undo move') + (clock ? act('addme', '+1 min me') + act('addopp', '+1 min them') + act('flag', 'Flag them') : '') + '</div>' +
      (bot ? '<label class="lbl" for="st-rate">Bot rating (100 to 3200)</label><div class="cform"><input id="st-rate" class="inp sm" inputmode="numeric" value="' + Math.round((s.bot && s.bot.rating) || 1000) + '"><button class="btn sm" data-act="staff" data-do="rate">Set</button></div>' : '') +
      '<label class="lbl" for="st-fen">Set up a position (FEN)</label><div class="cform"><input id="st-fen" class="inp mono" value="' + esc(toFEN(s.pos)) + '" autocomplete="off" spellcheck="false"><button class="btn sm" data-act="staff" data-do="fen">Load</button></div>' +
      '<div class="gacts"><button class="btn sm" data-act="staff" data-do="win">I win</button><button class="btn sm" data-act="staff" data-do="draw">Draw</button><button class="btn sm" data-act="staff" data-do="lose">They win</button></div>';
  },
  async act(el) {
    const s = Play.sess, d = el.dataset.do; if (d === 'toggle') { this.open = !this.open; if (!this.open) { const p = document.getElementById('staffpanel'); if (p) p.remove(); } else this.paint(); return; }
    if (!this.ok(s)) return; const over = s.status.over, refresh = () => { Play.refresh(); this.paint(); };
    if (d === 'sw') {
      const k = el.dataset.v; this.t[k] = el.checked; this.save(); if (this.t[k]) this.taint(s);
      if (k === 'hold' && el.checked) { s.tok++; if (s.thinking) { s.thinking = false; s.emit('think', false); } }
      if (k === 'hold' && !el.checked && s.maybeThink) s.maybeThink();
      if (k === 'autobest' || k === 'showeval') { this.abKey = ''; if (!this.t.showeval) this.ev = ''; if (!this.t.autobest && Play.board) Play.board.setArrows([]); }
      refresh(); return;
    }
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
StaffHook = { board: (s, i) => Staff.board(s, i), hold: s => Staff.hold(s), moved: (s, m) => Staff.moved(s, m), after: s => Staff.after(s) };
setInterval(() => Staff.tick(), 700);
/* freeze: push my turn start forward so my clock never runs down on my own turn */
setInterval(() => { const s = Play.sess; if (Staff.t.freeze && curRoute === 'game' && Staff.ok(s) && s.running && !s.status.over && s.pos.turn === s.myColor) s.turnStart = Date.now(); }, 150);
Acts.staff = (el, e) => { if (e && el.tagName === 'A') e.preventDefault(); Staff.act(el); };
