'use strict';
/* Gambit Hall chess engine: rules, search, mate solver */
const FILES = 'abcdefgh';
function sqName(i) { return FILES[i & 7] + (8 - (i >> 3)); }
function nameSq(s) { return (8 - (+s[1])) * 8 + FILES.indexOf(s[0]); }
function isUpper(c) { return c >= 'A' && c <= 'Z'; }
function colorOf(pc) { return isUpper(pc) ? 'w' : 'b'; }

const KNIGHT_T = [], KING_T = [], BR = [], RR = [];
(function () {
  const kn = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const kg = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const bd = [[1, 1], [1, -1], [-1, 1], [-1, -1]], rd = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let s = 0; s < 64; s++) {
    const r = s >> 3, f = s & 7;
    KNIGHT_T[s] = []; KING_T[s] = [];
    for (const [dr, df] of kn) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) KNIGHT_T[s].push(rr * 8 + ff); }
    for (const [dr, df] of kg) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) KING_T[s].push(rr * 8 + ff); }
    const ray = dirs => dirs.map(([dr, df]) => { const a = []; let rr = r + dr, ff = f + df; while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { a.push(rr * 8 + ff); rr += dr; ff += df; } return a; });
    BR[s] = ray(bd); RR[s] = ray(rd);
  }
})();

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fromFEN(fen) {
  const parts = fen.trim().split(/\s+/);
  const b = new Array(64).fill(null);
  let i = 0;
  for (const ch of parts[0]) { if (ch === '/') continue; if (ch >= '1' && ch <= '8') i += +ch; else b[i++] = ch; }
  const c = parts[2] || '-';
  const p = {
    b, turn: parts[1] === 'b' ? 'b' : 'w',
    cr: (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0),
    ep: parts[3] && parts[3] !== '-' ? nameSq(parts[3]) : -1,
    half: +parts[4] || 0, full: +parts[5] || 1, k: { w: -1, b: -1 }
  };
  for (let s = 0; s < 64; s++) { if (b[s] === 'K') p.k.w = s; else if (b[s] === 'k') p.k.b = s; }
  return p;
}
function toFEN(p) {
  let out = '';
  for (let r = 0; r < 8; r++) {
    let e = 0;
    for (let f = 0; f < 8; f++) { const x = p.b[r * 8 + f]; if (!x) e++; else { if (e) { out += e; e = 0; } out += x; } }
    if (e) out += e;
    if (r < 7) out += '/';
  }
  const cr = (p.cr & 1 ? 'K' : '') + (p.cr & 2 ? 'Q' : '') + (p.cr & 4 ? 'k' : '') + (p.cr & 8 ? 'q' : '');
  return out + ' ' + p.turn + ' ' + (cr || '-') + ' ' + (p.ep >= 0 ? sqName(p.ep) : '-') + ' ' + p.half + ' ' + p.full;
}
function clonePos(p) { return { b: p.b.slice(), turn: p.turn, cr: p.cr, ep: p.ep, half: p.half, full: p.full, k: { w: p.k.w, b: p.k.b } }; }
function posKey(p) { return p.b.map(x => x || '.').join('') + p.turn + p.cr + p.ep; }

function attacked(p, sq, by) {
  if (sq < 0) return false; /* no king on the board (only after staff tools) */
  const b = p.b, r = sq >> 3, f = sq & 7;
  const w = by === 'w';
  const P = w ? 'P' : 'p', N = w ? 'N' : 'n', K = w ? 'K' : 'k', B = w ? 'B' : 'b', R = w ? 'R' : 'r', Q = w ? 'Q' : 'q';
  const pr = w ? r + 1 : r - 1;
  if (pr >= 0 && pr < 8) { if (f > 0 && b[pr * 8 + f - 1] === P) return true; if (f < 7 && b[pr * 8 + f + 1] === P) return true; }
  const kn = KNIGHT_T[sq]; for (let i = 0; i < kn.length; i++) if (b[kn[i]] === N) return true;
  const kg = KING_T[sq]; for (let i = 0; i < kg.length; i++) if (b[kg[i]] === K) return true;
  const br = BR[sq];
  for (let i = 0; i < br.length; i++) { const ray = br[i]; for (let j = 0; j < ray.length; j++) { const x = b[ray[j]]; if (x) { if (x === B || x === Q) return true; break; } } }
  const rr = RR[sq];
  for (let i = 0; i < rr.length; i++) { const ray = rr[i]; for (let j = 0; j < ray.length; j++) { const x = b[ray[j]]; if (x) { if (x === R || x === Q) return true; break; } } }
  return false;
}
function inCheck(p) { return attacked(p, p.k[p.turn], p.turn === 'w' ? 'b' : 'w'); }

const PROMOS = { w: ['Q', 'R', 'B', 'N'], b: ['q', 'r', 'b', 'n'] };

function gen(p, caps) {
  const out = [], b = p.b, us = p.turn, them = us === 'w' ? 'b' : 'w';
  for (let s = 0; s < 64; s++) {
    const pc = b[s];
    if (!pc || colorOf(pc) !== us) continue;
    const t = pc.toUpperCase(), r = s >> 3, f = s & 7;
    if (t === 'P') {
      const dir = us === 'w' ? -8 : 8, startRow = us === 'w' ? 6 : 1, lastRow = us === 'w' ? 0 : 7;
      const one = s + dir;
      if (!b[one]) {
        if ((one >> 3) === lastRow) { for (const pr of PROMOS[us]) out.push({ f: s, t: one, p: pc, c: null, pr, fl: 0 }); }
        else if (!caps) {
          out.push({ f: s, t: one, p: pc, c: null, pr: null, fl: 0 });
          if (r === startRow && !b[one + dir]) out.push({ f: s, t: one + dir, p: pc, c: null, pr: null, fl: 1 });
        }
      }
      for (const df of [-1, 1]) {
        const ff = f + df; if (ff < 0 || ff > 7) continue;
        const to = one + df, tg = b[to];
        if (tg && colorOf(tg) === them) {
          if ((to >> 3) === lastRow) { for (const pr of PROMOS[us]) out.push({ f: s, t: to, p: pc, c: tg, pr, fl: 0 }); }
          else out.push({ f: s, t: to, p: pc, c: tg, pr: null, fl: 0 });
        } else if (!tg && to === p.ep) {
          out.push({ f: s, t: to, p: pc, c: us === 'w' ? 'p' : 'P', pr: null, fl: 2 });
        }
      }
    } else if (t === 'N' || t === 'K') {
      const tab = t === 'N' ? KNIGHT_T[s] : KING_T[s];
      for (let i = 0; i < tab.length; i++) {
        const to = tab[i], tg = b[to];
        if (!tg) { if (!caps) out.push({ f: s, t: to, p: pc, c: null, pr: null, fl: 0 }); }
        else if (colorOf(tg) !== us) out.push({ f: s, t: to, p: pc, c: tg, pr: null, fl: 0 });
      }
      if (t === 'K' && !caps) {
        if (us === 'w' && s === 60) {
          if ((p.cr & 1) && b[63] === 'R' && !b[61] && !b[62] && !attacked(p, 60, 'b') && !attacked(p, 61, 'b') && !attacked(p, 62, 'b'))
            out.push({ f: 60, t: 62, p: 'K', c: null, pr: null, fl: 3 });
          if ((p.cr & 2) && b[56] === 'R' && !b[57] && !b[58] && !b[59] && !attacked(p, 60, 'b') && !attacked(p, 59, 'b') && !attacked(p, 58, 'b'))
            out.push({ f: 60, t: 58, p: 'K', c: null, pr: null, fl: 4 });
        } else if (us === 'b' && s === 4) {
          if ((p.cr & 4) && b[7] === 'r' && !b[5] && !b[6] && !attacked(p, 4, 'w') && !attacked(p, 5, 'w') && !attacked(p, 6, 'w'))
            out.push({ f: 4, t: 6, p: 'k', c: null, pr: null, fl: 3 });
          if ((p.cr & 8) && b[0] === 'r' && !b[1] && !b[2] && !b[3] && !attacked(p, 4, 'w') && !attacked(p, 3, 'w') && !attacked(p, 2, 'w'))
            out.push({ f: 4, t: 2, p: 'k', c: null, pr: null, fl: 4 });
        }
      }
    } else {
      const rays = t === 'B' ? [BR[s]] : t === 'R' ? [RR[s]] : [BR[s], RR[s]];
      for (const set of rays) for (const ray of set) for (let j = 0; j < ray.length; j++) {
        const to = ray[j], tg = b[to];
        if (!tg) { if (!caps) out.push({ f: s, t: to, p: pc, c: null, pr: null, fl: 0 }); }
        else { if (colorOf(tg) !== us) out.push({ f: s, t: to, p: pc, c: tg, pr: null, fl: 0 }); break; }
      }
    }
  }
  return out;
}

const CRM = new Array(64).fill(0);
CRM[60] = 3; CRM[56] = 2; CRM[63] = 1; CRM[4] = 12; CRM[0] = 8; CRM[7] = 4;

function make(p, m) {
  const u = { cr: p.cr, ep: p.ep, half: p.half, full: p.full };
  const b = p.b, us = p.turn;
  b[m.f] = null;
  if (m.fl === 2) b[m.t + (us === 'w' ? 8 : -8)] = null;
  b[m.t] = m.pr || m.p;
  if (m.fl === 3) { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = null; }
  else if (m.fl === 4) { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = null; }
  if (m.p === 'K') p.k.w = m.t; else if (m.p === 'k') p.k.b = m.t;
  p.cr &= ~(CRM[m.f] | CRM[m.t]);
  p.ep = m.fl === 1 ? (m.f + m.t) >> 1 : -1;
  p.half = (m.p === 'P' || m.p === 'p' || m.c) ? 0 : p.half + 1;
  if (us === 'b') p.full++;
  p.turn = us === 'w' ? 'b' : 'w';
  return u;
}
function unmake(p, m, u) {
  const b = p.b, us = p.turn === 'w' ? 'b' : 'w';
  p.turn = us;
  b[m.f] = m.p;
  if (m.fl === 2) { b[m.t] = null; b[m.t + (us === 'w' ? 8 : -8)] = m.c; }
  else b[m.t] = m.c || null;
  if (m.fl === 3) { b[m.t + 1] = b[m.t - 1]; b[m.t - 1] = null; }
  else if (m.fl === 4) { b[m.t - 2] = b[m.t + 1]; b[m.t + 1] = null; }
  if (m.p === 'K') p.k.w = m.f; else if (m.p === 'k') p.k.b = m.f;
  p.cr = u.cr; p.ep = u.ep; p.half = u.half; p.full = u.full;
}
function legal(p) {
  const ms = gen(p, false), out = [], us = p.turn, them = us === 'w' ? 'b' : 'w';
  for (const m of ms) {
    const u = make(p, m);
    const ok = !attacked(p, p.k[us], them);
    unmake(p, m, u);
    if (ok) out.push(m);
  }
  return out;
}
function uci(m) { return sqName(m.f) + sqName(m.t) + (m.pr ? m.pr.toLowerCase() : ''); }
function findUci(p, s) { return legal(p).find(m => uci(m) === s) || null; }

function sanOf(p, m, lm) {
  lm = lm || legal(p);
  let s = '';
  if (m.fl === 3) s = 'O-O';
  else if (m.fl === 4) s = 'O-O-O';
  else {
    const t = m.p.toUpperCase();
    if (t === 'P') {
      if (m.c) s += FILES[m.f & 7] + 'x';
      s += sqName(m.t);
      if (m.pr) s += '=' + m.pr.toUpperCase();
    } else {
      s += t;
      const others = lm.filter(o => !(o.f === m.f && o.t === m.t && o.pr === m.pr) && o.p === m.p && o.t === m.t);
      if (others.length) {
        const sameFile = others.some(o => (o.f & 7) === (m.f & 7)), sameRank = others.some(o => (o.f >> 3) === (m.f >> 3));
        if (!sameFile) s += FILES[m.f & 7]; else if (!sameRank) s += (8 - (m.f >> 3)); else s += sqName(m.f);
      }
      if (m.c) s += 'x';
      s += sqName(m.t);
    }
  }
  const u = make(p, m);
  if (inCheck(p)) s += legal(p).length ? '+' : '#';
  unmake(p, m, u);
  return s;
}
function moveFromSAN(p, tok) {
  const clean = tok.replace(/[+#!?]/g, '').replace(/0/g, 'O');
  const lm = legal(p);
  for (const m of lm) if (sanOf(p, m, lm).replace(/[+#]/g, '') === clean) return m;
  return null;
}

function insufficient(p) {
  const rest = [];
  for (let s = 0; s < 64; s++) { const x = p.b[s]; if (x && x.toUpperCase() !== 'K') rest.push([x.toUpperCase(), s]); }
  if (!rest.length) return true;
  if (rest.length === 1 && (rest[0][0] === 'B' || rest[0][0] === 'N')) return true;
  if (rest.every(x => x[0] === 'B')) {
    const col = x => (((x[1] >> 3) + (x[1] & 7)) & 1);
    return rest.every(x => col(x) === col(rest[0]));
  }
  return false;
}
function gameStatus(p, keys) {
  if (p.k.w < 0) return { over: true, res: '0-1', why: 'king captured' }; if (p.k.b < 0) return { over: true, res: '1-0', why: 'king captured' };
  const lm = legal(p);
  if (!lm.length) return inCheck(p) ? { over: true, res: p.turn === 'w' ? '0-1' : '1-0', why: 'checkmate' } : { over: true, res: '1/2-1/2', why: 'stalemate' };
  if (insufficient(p)) return { over: true, res: '1/2-1/2', why: 'insufficient material' };
  if (p.half >= 100) return { over: true, res: '1/2-1/2', why: 'the 50-move rule' };
  if (keys) { const k = posKey(p); let n = 0; for (const x of keys) if (x === k) n++; if (n >= 3) return { over: true, res: '1/2-1/2', why: 'threefold repetition' }; }
  return { over: false };
}

/* ---------- evaluation ---------- */
const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const PST = {
  P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  K2: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]
};
function evaluate(p) {
  const b = p.b; let mat = 0;
  for (let s = 0; s < 64; s++) { const x = b[s]; if (x) { const t = x.toUpperCase(); if (t !== 'P' && t !== 'K') mat += VAL[t]; } }
  const eg = mat < 2600;
  let score = 0, wb = 0, bb = 0;
  for (let s = 0; s < 64; s++) {
    const x = b[s]; if (!x) continue;
    const w = isUpper(x), t = x.toUpperCase(), idx = w ? s : s ^ 56;
    const v = VAL[t] + (t === 'K' ? (eg ? PST.K2[idx] : PST.K[idx]) : PST[t][idx]);
    score += w ? v : -v;
    if (t === 'B') { if (w) wb++; else bb++; }
  }
  if (wb >= 2) score += 30;
  if (bb >= 2) score -= 30;
  return p.turn === 'w' ? score : -score;
}

/* ---------- search ---------- */
const INF = 1000000, MATE = 30000, ABORT = { abort: true };
let nodes = 0, deadline = 0;
function orderMoves(ms, pv) {
  for (const m of ms) {
    let sc = 0;
    if (pv && m.f === pv.f && m.t === pv.t && m.pr === pv.pr) sc = 1e7;
    else if (m.c) sc = 10000 + 10 * VAL[m.c.toUpperCase()] - VAL[m.p.toUpperCase()] / 10;
    if (m.pr) sc += 8000;
    m.sc = sc;
  }
  ms.sort((a, b) => b.sc - a.sc);
  return ms;
}
function qs(p, alpha, beta) {
  if ((++nodes & 2047) === 0 && Date.now() > deadline) throw ABORT;
  const stand = evaluate(p);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const us = p.turn, them = us === 'w' ? 'b' : 'w';
  const ms = orderMoves(gen(p, true));
  for (const m of ms) {
    const u = make(p, m);
    if (attacked(p, p.k[us], them)) { unmake(p, m, u); continue; }
    const sc = -qs(p, -beta, -alpha);
    unmake(p, m, u);
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}
function search(p, depth, alpha, beta, ply) {
  if ((++nodes & 2047) === 0 && Date.now() > deadline) throw ABORT;
  if (p.half >= 100) return 0;
  const us = p.turn, them = us === 'w' ? 'b' : 'w';
  const chk = attacked(p, p.k[us], them);
  if (chk && ply < 12) depth++;
  if (depth <= 0) return qs(p, alpha, beta);
  const ms = orderMoves(gen(p, false));
  let best = -INF, any = false;
  for (const m of ms) {
    const u = make(p, m);
    if (attacked(p, p.k[us], them)) { unmake(p, m, u); continue; }
    any = true;
    const sc = -search(p, depth - 1, -beta, -alpha, ply + 1);
    unmake(p, m, u);
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  if (!any) return chk ? -MATE + ply : 0;
  return best;
}
function bestMove(p0, o) {
  o = o || {};
  const p = clonePos(p0), ms = legal(p);
  if (!ms.length) return null;
  const depth = o.depth || 2;
  if (ms.length === 1 && !o.full) return { move: ms[0], score: 0, depth: 0 };
  deadline = Date.now() + (o.ms || 1500); nodes = 0;
  let best = ms[0], bestScore = 0, reached = 0;
  if (o.noise) {
    let scores = null;
    try { scores = ms.map(m => { const u = make(p, m); const sc = -search(p, depth - 1, -INF, INF, 1); unmake(p, m, u); return { m, sc }; }); } catch (e) { if (e !== ABORT) throw e; }
    if (!scores) return { move: ms[Math.floor(Math.random() * ms.length)], score: 0, depth: 0 };
    let top = -INF;
    for (const s of scores) { const v = s.sc + (Math.random() - 0.5) * 2 * o.noise; if (v > top) { top = v; best = s.m; bestScore = s.sc; } }
    return { move: best, score: bestScore, depth };
  }
  for (let d = 1; d <= depth; d++) {
    try {
      orderMoves(ms, best);
      let alpha = -INF, loc = null, locScore = -INF;
      for (const m of ms) {
        const u = make(p, m);
        const sc = -search(p, d - 1, -INF, -alpha, 1);
        unmake(p, m, u);
        if (sc > locScore) { locScore = sc; loc = m; }
        if (sc > alpha) alpha = sc;
      }
      best = loc; bestScore = locScore; reached = d;
      if (Math.abs(bestScore) > MATE - 100) break;
    } catch (e) { if (e !== ABORT) throw e; break; }
  }
  let all = null;
  if (o.all && reached) {
    deadline = Date.now() + (o.ms || 1500) * 1.6;
    try { all = ms.map(m => { const u = make(p, m); const sc = -search(p, Math.max(0, reached - 1), -INF, INF, 1); unmake(p, m, u); return { u: uci(m), sc }; }); } catch (e) { if (e !== ABORT) throw e; all = null; }
  }
  return { move: best, score: bestScore, depth: reached, all };
}

/* ---------- mate solver for puzzles ---------- */
function isMated(p) { return inCheck(p) && legal(p).length === 0; }
function canMate(p, n) {
  if (n <= 0) return false;
  for (const m of legal(p)) {
    const u = make(p, m);
    if (isMated(p)) { unmake(p, m, u); return true; }
    let good = false;
    if (n > 1) {
      const rep = legal(p);
      if (rep.length) {
        good = true;
        for (const r of rep) { const u2 = make(p, r); const ok = canMate(p, n - 1); unmake(p, r, u2); if (!ok) { good = false; break; } }
      }
    }
    unmake(p, m, u);
    if (good) return true;
  }
  return false;
}
function winningFirstMoves(p, n) {
  const out = [];
  for (const m of legal(p)) {
    const u = make(p, m);
    let good = isMated(p);
    if (!good && n > 1) {
      const rep = legal(p);
      if (rep.length) { good = true; for (const r of rep) { const u2 = make(p, r); const ok = canMate(p, n - 1); unmake(p, r, u2); if (!ok) { good = false; break; } } }
    }
    unmake(p, m, u);
    if (good) out.push(m);
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { fromFEN, toFEN, legal, gen, make, unmake, sqName, nameSq, uci, findUci, sanOf, moveFromSAN, gameStatus, bestMove, canMate, winningFirstMoves, isMated, inCheck, clonePos, posKey, evaluate, START_FEN, insufficient };
