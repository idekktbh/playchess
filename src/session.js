'use strict';
/* ===== Game sessions: local, bot and friend (db) ===== */
function hasMatingMaterial(pos, color) {
  let minors = 0;
  for (const x of pos.b) {
    if (!x || colorOf(x) !== color) continue;
    const t = x.toUpperCase();
    if (t === 'P' || t === 'R' || t === 'Q') return true;
    if (t === 'B' || t === 'N') minors++;
  }
  return minors >= 2;
}
function pgnResultText(res, myColor) {
  if (res === '1/2-1/2') return 'draw';
  return (res === '1-0') === (myColor === 'w') ? 'win' : 'loss';
}
const idleMs = () => (typeof CFG !== 'undefined' ? CFG.v('idleSecs', 60) : 60) * 1000; // online games: the player to move has this long to move before they resign
const WHY = { checkmate: 'checkmate', stalemate: 'stalemate', timeout: 'timeout', resignation: 'resignation', inactivity: 'inactivity', agreement: 'agreement', aborted: 'abort' };

class Session {
  constructor(o) {
    this.kind = o.kind; this.tc = o.tc || null; this.myColor = o.myColor || 'w'; this.players = o.players;
    this.rated = !!o.rated; this.startFen = o.startFen || START_FEN; this.goal = o.goal || null;
    this.id = Math.random().toString(36).slice(2); this.listeners = new Set();
    this.reset();
  }
  reset() {
    this.pos = fromFEN(this.startFen); this.moves = []; this.keys = [posKey(this.pos)];
    const base = this.tc ? this.tc.base * 1000 : 0; this.clock = { w: base, b: base };
    this.turnStart = 0; this.running = false; this.status = { over: false }; this.view = null; this.drawOffer = null;
    this.startedAt = Date.now(); this.lastMove = null; this.result = null; this.idleAt = Date.now();
  }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit(ev, d) { for (const f of [...this.listeners]) f(ev, d); }
  get cat() { return catOf(this.tc); }
  remaining(c) {
    let r = this.clock[c];
    if (this.running && this.pos.turn === c && !this.status.over) r -= Date.now() - this.turnStart;
    return Math.max(0, r);
  }
  posAtPly(n) { return n === 0 ? fromFEN(this.startFen) : fromFEN(this.moves[n - 1].fen); }
  shownPly() { return this.view === null ? this.moves.length : this.view; }
  applyMove(m, quiet) {
    if (this.status.over) return false;
    const mover = this.pos.turn, san = sanOf(this.pos, m), now = Date.now();
    if (this.tc && this.running) { this.clock[mover] -= now - this.turnStart; this.clock[mover] += this.tc.inc * 1000; }
    const plain = { f: m.f, t: m.t, p: m.p, c: m.c, pr: m.pr, fl: m.fl };
    make(this.pos, plain);
    if (m.c === 'K') this.pos.k.w = -1; else if (m.c === 'k') this.pos.k.b = -1; /* a king taken by an illegal staff move */
    this.keys.push(posKey(this.pos));
    this.moves.push({ san, uci: uci(m), fen: toFEN(this.pos), by: mover, cap: m.c || null, mv: plain });
    this.lastMove = { f: m.f, t: m.t }; this.idleAt = now;
    if (this.tc && this.moves.length >= 2) { this.running = true; this.turnStart = now; }
    if (!quiet) {
      const chk = inCheck(this.pos);
      const mine = this.kind === 'local' || this.kind === 'free' || this.kind === 'arena' || this.kind === 'watch' || mover === this.myColor;
      if (chk) Snd.check(); else if (m.fl === 3 || m.fl === 4) Snd.castle(); else if (m.pr) Snd.promote(); else if (m.c) Snd.cap(); else if (mine) Snd.move(); else Snd.opp();
    }
    let st; try { st = (StaffHook && StaffHook.status && StaffHook.status(this)) || gameStatus(this.pos, this.keys); } catch (e) { st = { over: false }; } /* staff 'total chaos' can leave positions no rules cover */
    this.emit('move', { san, m: plain, mover });
    if (st.over) this.finish(st.res, st.why);
    return true;
  }
  finish(res, why) {
    if (this.status.over) return;
    if (this.running) { this.clock[this.pos.turn] = Math.max(0, this.clock[this.pos.turn] - (Date.now() - this.turnStart)); }
    this.running = false; this.status = { over: true, res, why };
    this.view = null;
    this.emit('over', this.status);
  }
  outcome() { if (!this.status.over || this.status.why === 'aborted') return null; return pgnResultText(this.status.res, this.myColor); }
  flagCheck() {
    if (this.status.over || !this.running || !this.tc) return false;
    const c = this.pos.turn;
    if (this.remaining(c) > 0) return false;
    const other = c === 'w' ? 'b' : 'w';
    if (!hasMatingMaterial(this.pos, other)) this.finish('1/2-1/2', 'timeout'); else this.finish(c === 'w' ? '0-1' : '1-0', 'timeout');
    return true;
  }
  resign(color, why) { this.finish(color === 'w' ? '0-1' : '1-0', why || 'resignation'); }
  /* inactivity: quick-match and friend games only. A player who has not touched the page for AWAY_MS is "away"
     (red avatar with a wifi symbol). If they are the one to move, IDLE_MS later they resign. */
  idleMover() {
    if (this.status.over) return null;
    if (this.kind === 'bot') return this.pos.turn === this.myColor ? this.pos.turn : null;
    if (this.kind === 'friend') return this.doc && this.doc.status === 'playing' && this.doc.guest ? this.pos.turn : null;
    return null;
  }
  /* when did this player go away? null while they are present */
  awayStart(c) { return (this.kind === 'bot' || this.kind === 'friend') && c === this.myColor && Away.is() ? Away.since() : null; }
  isGone(c) { return !this.status.over && this.awayStart(c) != null; }
  idleStart() { const c = this.idleMover(); if (!c) return null; const a = this.awayStart(c); return a == null ? null : Math.max(a, this.idleAt); }
  idleLeft() { const st = this.idleStart(); return st == null ? Infinity : Math.max(0, idleMs() - (Date.now() - st)); }
  idleCheck() { const c = this.idleMover(); if (!c || this.idleLeft() > 0) return false; this.resign(c, 'inactivity'); return true; }
  canAbort() { return this.moves.length < 2 && !this.status.over; }
  abort() { this.finish('*', 'aborted'); }
  userMove(m) { return this.applyMove(m); }
  pgn(extra) {
    const d = new Date(); const dt = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
    const res = this.status.over && this.status.res !== '*' ? this.status.res : '*';
    const h = [['Event', this.kind === 'friend' ? 'Friendly game' : this.kind === 'bot' ? 'Online game' : this.kind === 'free' ? 'Local game' : 'Computer game'], ['Site', 'playchess'], ['Date', dt],
    ['White', this.players.w.name], ['Black', this.players.b.name], ['Result', res]];
    if (this.tc) h.push(['TimeControl', this.tc.base + (this.tc.inc ? '+' + this.tc.inc : '')]);
    if (this.startFen !== START_FEN) { h.push(['SetUp', '1']); h.push(['FEN', this.startFen]); }
    let t = h.map(x => '[' + x[0] + ' "' + x[1] + '"]').join('\n') + '\n\n';
    let line = '', n = fromFEN(this.startFen).full, turn = fromFEN(this.startFen).turn;
    const parts = [];
    this.moves.forEach((mv, i) => { if (mv.by === 'w') parts.push(n + '. ' + mv.san); else { parts.push((i === 0 ? n + '... ' : '') + mv.san); n++; } });
    return t + parts.join(' ') + ' ' + res;
  }
  record(delta) {
    return {
      id: this.id, at: Date.now(), kind: this.kind, tc: this.tc, my: this.myColor, w: this.players.w.name, b: this.players.b.name,
      wbot: !!this.players.w.bot, bbot: !!this.players.b.bot,
      res: this.status.res, why: this.status.why, moves: this.moves.map(m => m.uci), start: this.startFen, fen: toFEN(this.pos)
    };
  }
}

class BotSession extends Session {
  constructor(o) {
    super(o); this.bot = o.bot; this.botColor = this.myColor === 'w' ? 'b' : 'w'; this.tok = 0; this.thinking = false;
    this.chat = [];
  }
  start() { this.maybeThink(); }
  userMove(m) { if (this.pos.turn === this.botColor && this.thinking) { this.tok++; this.thinking = false; this.emit('think', false); } /* staff only: moving for the bot */ const ok = this.applyMove(m); if (ok) this.maybeThink(); return ok; }
  maybeThink() { if (StaffHook && StaffHook.hold(this)) return; if (!this.status.over && this.pos.turn === this.botColor) this.think(); }
  delayFor() {
    const n = this.moves.length;
    let d = rnd(350, n < 10 ? 1100 : 2200);
    if (this.kind === 'computer') d = rnd(250, 800);
    d = d * CFG.v('botThink', 100) / 100;
    if (this.tc) { const rem = this.remaining(this.botColor); d = Math.min(d, Math.max(80, rem * 0.07)); }
    return d;
  }
  async think() {
    const tok = ++this.tok; this.thinking = true; this.emit('think', true);
    const t0 = Date.now(); let lv = this.bot.level; try { lv = (StaffHook && StaffHook.level && StaffHook.level(this, lv)) || lv; } catch (e) { }
    let ms = lv.ms; if (this.tc) ms = Math.min(ms, Math.max(60, this.remaining(this.botColor) * 0.05));
    let res = await EngPlay.best(toFEN(this.pos), { depth: lv.depth, ms, noise: lv.noise });
    try { res = (StaffHook && StaffHook.pick && StaffHook.pick(this, res)) || res; } catch (e) { }
    await sleep(Math.max(0, this.delayFor() - (Date.now() - t0)));
    if (tok !== this.tok || this.status.over) return;
    this.thinking = false; this.emit('think', false);
    let m = null; try { m = legal(this.pos).find(x => res && x.f !== undefined && uci(x) === res.uci); } catch (e) { }
    if (m) this.applyMove(m);
  }
  resign(c, w) { this.tok++; super.resign(c, w); }
  abort() { this.tok++; super.abort(); }
  finish(a, b) { this.tok++; this.thinking = false; super.finish(a, b); }
  async offerDraw() {
    const r = await EngPlay.best(toFEN(this.pos), { depth: 2, ms: 300, full: true });
    const botScore = this.pos.turn === this.botColor ? r.score : -r.score;
    const accept = CFG.v('botDraws', true) && (this.moves.length >= 24 && botScore < 40 || botScore < -250);
    if (accept) this.finish('1/2-1/2', 'agreement');
    return accept;
  }
  undo() {
    if (this.kind !== 'computer' || !this.moves.length || this.status.over) return false;
    this.tok++; this.thinking = false;
    let keep = this.moves.slice(0, this.pos.turn === this.myColor ? -2 : -1);
    if (keep.length < 0) keep = [];
    const list = keep.map(x => x.uci); this.reset();
    for (const u of list) { const m = legal(this.pos).find(x => uci(x) === u); this.applyMove(m, true); }
    this.emit('undo'); this.maybeThink(); return true;
  }
}

/* ---------- friend games over the shared db ---------- */
let DBH = null, UID = null;
let NETP = null;
async function getNet() {
  if (DBH && UID) return { db: DBH, uid: UID };
  try {
    if (window.claude && window.claude.use) {
      const db = await window.claude.use('db'), user = await window.claude.use('user');
      if (!db || !user) return null;
      const id = await user.id(); if (!id) return null;
      DBH = db; UID = id; return { db, uid: id };
    }
    /* hosted copy (Vercel): use the site's own /api/db */
    if (!NETP) NETP = RemoteDB.open();
    const n = await NETP; if (!n) { NETP = null; return null; }
    DBH = n.db; UID = n.uid; return n;
  } catch (e) { return null; }
}
function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }

class FriendSession extends Session {
  constructor(code, d, net) {
    const hostW = d.hostColor === 'w';
    const players = { w: { name: hostW ? d.hostName : d.guestName, cc: hostW ? d.hostCC : d.guestCC, rating: 0, uid: hostW ? d.host : d.guest, cid: hostW ? d.hostCid : d.guestCid }, b: { name: hostW ? d.guestName : d.hostName, cc: hostW ? d.guestCC : d.hostCC, rating: 0, uid: hostW ? d.guest : d.host, cid: hostW ? d.guestCid : d.hostCid } };
    super({ kind: 'friend', tc: d.tc, myColor: (d.hostCid ? CID === d.hostCid : net.uid === d.host) ? d.hostColor : (d.hostColor === 'w' ? 'b' : 'w'), players, rated: !!d.rated });
    this.code = code; this.net = net; this.ref = net.db.doc('games/' + code); this.q = Promise.resolve(); this.unsub = null; this.chatUnsub = null; this.chat = []; this.doc = d;
  }
  get oppColor() { return this.myColor === 'w' ? 'b' : 'w'; }
  open() {
    this.unsub = this.ref.onSnapshot(s => { if (s.exists) this.sync(s.data()); }, e => this.emit('neterr', e));
    this.sync(this.doc);
  }
  close() { if (this.unsub) this.unsub(); this.unsub = null; }
  write(data) {
    this.pend = Object.assign(this.pend || {}, data);
    const go = async () => {
      const payload = this.pend; this.pend = null; if (!payload) return;
      for (let i = 0; i < 4; i++) {
        try {
          try { await this.ref.update(payload); }
          catch (e) { /* the game document is gone (e.g. server restarted): every client holds the full game, so write it back */ await this.ref.set(Object.assign({}, this.doc, payload)); }
          this.doc = Object.assign({}, this.doc, payload); this.netBad = false; return;
        } catch (e) { await sleep(500 * (i + 1)); }
      }
      this.emit('neterr', new Error('write'));
    };
    this.q = this.q.then(go);
    return this.q;
  }
  sync(d) {
    this.doc = d; this.opp = d.guest;
    if (d.status === 'playing' && !this.playFlag) { this.playFlag = true; this.idleAt = Date.now(); this.oppBeat = Date.now(); }
    if (this.kind === 'friend') {
      const oc = this.myColor === 'w' ? 'b' : 'w', hb = d['hb' + oc] || 0, aw = !!d['away' + oc];
      if (hb !== this.oppHb) { this.oppHb = hb; this.oppBeat = Date.now(); }
      if (aw !== this.oppAway) { this.oppAway = aw; this.oppAwaySince = aw ? Date.now() : null; }
    }
    const remote = d.moves || [];
    if (this.kind === 'friend' && remote.length < this.moves.length && !this.resyncT) { this.resyncT = setTimeout(() => { this.resyncT = null; if ((this.doc.moves || []).length < this.moves.length) this.write({ moves: this.moves.map(x => x.uci), clock: this.clock ? { w: Math.round(this.clock.w), b: Math.round(this.clock.b) } : null }); }, 1200); }
    if (remote.length > this.moves.length) {
      for (let i = this.moves.length; i < remote.length; i++) {
        const m = legal(this.pos).find(x => uci(x) === remote[i]); if (!m) break;
        this.applyMove(m, i < remote.length - 1);
      }
      if (d.clock && this.tc) { this.clock = { w: d.clock.w, b: d.clock.b }; this.turnStart = Date.now(); this.running = this.moves.length >= 2 && !this.status.over; }
    }
    if (d.status === 'over' && !this.status.over) this.finish(d.result, d.why);
    if ((d.drawOffer || null) !== this.drawOffer) { this.drawOffer = d.drawOffer || null; this.emit('draw'); }
    if (d.next && d.next !== this.nextCode) { this.nextCode = d.next; this.emit('next', d.next); }
  }
  userMove(m) {
    const ok = this.applyMove(m); if (!ok) return false;
    const data = { moves: this.moves.map(x => x.uci), clock: { w: Math.round(this.clock.w), b: Math.round(this.clock.b) }, drawOffer: null };
    if (this.status.over) { data.status = 'over'; data.result = this.status.res; data.why = this.status.why; }
    this.write(data); return true;
  }
  finish(res, why) { super.finish(res, why); }
  endRemote(res, why) { this.finish(res, why); this.write({ status: 'over', result: res, why }); }
  resign() { this.endRemote(this.myColor === 'w' ? '0-1' : '1-0', 'resignation'); }
  abort() { this.endRemote('*', 'aborted'); }
  /* presence: each side writes away/heartbeat fields into the game document; the other side reads them */
  presTick() {
    const now = Date.now();
    if (this.lastTick && now - this.lastTick > 5000) this.oppBeat = now; // this tab was frozen: do not blame the opponent
    this.lastTick = now;
    const d = this.doc; if (!d || d.status !== 'playing' || !d.guest || this.status.over || !this.ref) return;
    const me = this.myColor, away = Away.is();
    if (away !== this.myAway || now - (this.hbAt || 0) >= 15000) {
      this.myAway = away; this.hbAt = now; this.hbN = (this.hbN || 0) + 1;
      const o = {}; o['away' + me] = away; o['hb' + me] = now;
      try { Promise.resolve(this.ref.update(o)).catch(() => { }); } catch (e) { }
    }
  }
  oppAwayStart() {
    if (this.oppAway && this.oppAwaySince) return this.oppAwaySince;
    if (this.oppHb && Date.now() - this.oppBeat > 45000) return this.oppBeat + 45000;
    return null;
  }
  awayStart(c) { return c === this.myColor ? super.awayStart(c) : (this.kind === 'friend' && this.doc && this.doc.status === 'playing' ? this.oppAwayStart() : null); }
  idleCheck() {
    this.presTick();
    const c = this.idleMover(); if (!c || this.idleLeft() > 0) return false;
    const loser = c === 'w' ? '0-1' : '1-0';
    if (c === this.myColor) { this.endRemote(loser, 'inactivity'); return true; }
    // the opponent ran out: give them a few seconds of grace, then confirm with the server before ending the game
    if (Date.now() - this.idleStart() > idleMs() + 5000 && !this.idleBusy && Date.now() >= (this.idleRetry || 0)) this.idleOpp(c, loser);
    return false;
  }
  async idleOpp(c, loser) {
    this.idleBusy = true;
    try {
      const s = await this.ref.get(); if (!s.exists) throw new Error('gone');
      const d = s.data(), n = (d.moves || []).length;
      if (d.status === 'over' || n > this.moves.length) { this.sync(d); return; }
      if (n < this.moves.length || this.pos.turn !== c || this.status.over) { this.idleRetry = Date.now() + 4000; return; }
      this.sync(d); if (this.idleLeft() > 0) { this.idleRetry = Date.now() + 4000; return; } // they came back
      this.endRemote(loser, 'inactivity');
    } catch (e) { this.idleRetry = Date.now() + 4000; }
    finally { this.idleBusy = false; }
  }
  flagCheck() {
    const was = this.status.over, r = super.flagCheck();
    if (r && !was) this.write({ status: 'over', result: this.status.res, why: 'timeout', clock: { w: Math.round(this.clock.w), b: Math.round(this.clock.b) } });
    return r;
  }
  offerDraw() { this.drawOffer = this.myColor; this.write({ drawOffer: this.myColor }); this.emit('draw'); }
  acceptDraw() { this.endRemote('1/2-1/2', 'agreement'); }
  declineDraw() { this.drawOffer = null; this.write({ drawOffer: null }); this.emit('draw'); }
  async rematch() {
    const code = newCode(), d = this.doc;
    const nd = {
      host: this.net.uid, hostCid: CID, hostName: P.name, hostColor: this.oppColor === 'w' ? 'b' : 'w', guest: this.players[this.oppColor].uid, guestCid: this.players[this.oppColor].cid || null, guestName: this.players[this.oppColor].name,
      tc: d.tc, rated: !!d.rated, hostCC: ccInfo(d.tc), lobby: false, status: 'playing', moves: [], clock: d.tc ? { w: d.tc.base * 1000, b: d.tc.base * 1000 } : null, drawOffer: null, created: Date.now(), next: null
    };
    nd.hostColor = this.oppColor;
    await this.net.db.doc('games/' + code).set(nd);
    await this.write({ next: code });
    return code;
  }
}
async function createFriendGame(tc, colorPref, lobby, rated) {
  const net = await getNet(); if (!net) throw new Error('offline');
  const code = newCode();
  const hostColor = colorPref === 'r' ? (Math.random() < .5 ? 'w' : 'b') : colorPref;
  const d = { host: net.uid, hostCid: CID, hostName: P.name, hostCC: ccInfo(tc), hostColor, guest: null, guestName: '', tc, rated: rated !== false, lobby: !!lobby, status: 'waiting', moves: [], clock: tc ? { w: tc.base * 1000, b: tc.base * 1000 } : null, drawOffer: null, created: Date.now(), next: null };
  await net.db.doc('games/' + code).set(d);
  return { code, d, net };
}
async function joinFriendGame(code) {
  const net = await getNet(); if (!net) throw new Error('offline');
  code = code.trim().toUpperCase();
  const ref = net.db.doc('games/' + code);
  const lease = await ref.acquire({ holder: net.uid, ttlMs: 4000 });
  if (!lease.acquired) throw new Error('Someone else is joining that game right now. Try again in a few seconds.');
  const s = await ref.get();
  if (!s.exists) throw new Error('No game found with that code.');
  let d = s.data();
  if (d.hostCid === CID || d.guestCid === CID) return { code, d, net };
  if (d.guest) throw new Error('That game already has two players.');
  await ref.update({ guest: net.uid, guestCid: CID, guestName: P.name, guestCC: ccInfo(d.tc), status: 'playing', started: Date.now() });
  d = Object.assign({}, d, { guest: net.uid, guestCid: CID, guestName: P.name, guestCC: ccInfo(d.tc), status: 'playing' });
  return { code, d, net };
}

/* ---------- watching: read-only view of a friend game, and a labelled bot-vs-bot arena ---------- */
class SpectateSession extends FriendSession {
  constructor(code, d, net) { super(code, d, net); this.kind = 'watch'; this.myColor = 'w'; this.rated = false; }
  open() { this.unsub = this.ref.onSnapshot(s => { if (s.exists) this.sync(s.data()); }, e => this.emit('neterr', e)); this.sync(this.doc); }
  write() { return Promise.resolve(); }
  userMove() { return false; }
  flagCheck() { return Session.prototype.flagCheck.call(this); }
}
class ArenaSession extends Session {
  constructor() {
    const a = makeBot(pick([800, 1100, 1400, 1700])), b = makeBot(pick([800, 1100, 1400, 1700]));
    super({ kind: 'arena', tc: null, myColor: 'w', players: { w: a, b: b }, rated: false });
    this.closed = false;
  }
  start() { this.loop(); }
  close() { this.closed = true; }
  async loop() {
    await sleep(700);
    while (!this.closed && !this.status.over) {
      const lv = this.players[this.pos.turn].level;
      const res = await EngPlay.best(toFEN(this.pos), { depth: Math.min(lv.depth, 3), ms: 400, noise: lv.noise });
      await sleep(rnd(500, 1300));
      if (this.closed || this.status.over) return;
      const m = legal(this.pos).find(x => uci(x) === res.uci); if (!m) return; this.applyMove(m);
    }
  }
}
