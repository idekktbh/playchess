'use strict';
/* ===== Board widget: render, click/drag input, arrows, promotion ===== */
const QSYM = { brilliant: '!!', great: '!', tricky: '!?', best: '\u2605', good: '\u2713', inacc: '?!', mistake: '?', miss: '\u2715', blunder: '??' };
const GLYPH = { K: '\u265A', Q: '\u265B', R: '\u265C', B: '\u265D', N: '\u265E', P: '\u265F' };
function pieceHTML(pc) {
  const t = pc.toUpperCase(), w = pc === t;
  return '<span class="pc ' + (w ? 'w' : 'b') + '" data-t="' + t + '" data-k="' + (w ? 'w' : 'b') + t + '">' + GLYPH[t] + '\uFE0E</span>';
}
class Board {
  constructor(host, opts) {
    this.host = host; this.o = opts || {};
    this.pos = fromFEN(START_FEN); this.flip = false; this.last = null; this.sel = -1; this.targets = [];
    this.arrows = []; this.marks = new Set(); this.interactive = null; this.lm = []; this.hint = null; this.pre = null;
    this.onMove = this.o.onMove || (() => { });
    host.innerHTML = '<div class="board"><div class="grid"></div><svg class="arrows" viewBox="0 0 8 8" preserveAspectRatio="none"></svg><div class="promo" hidden></div></div>';
    this.el = $('.board', host); this.grid = $('.grid', host); this.svg = $('.arrows', host); this.promoEl = $('.promo', host);
    this.bind(); this.render();
  }
  set(o) {
    if ('premove' in o) this.premove = !!o.premove;
    if ('pos' in o) { this.pos = o.pos; this.lm = this.interactive ? this.legalFor(o.pos) : []; }
    if ('last' in o) this.last = o.last;
    if ('flip' in o) this.flip = o.flip;
    if ('free' in o) this.free = !!o.free; /* staff tools: illegal moves */
    if ('interactive' in o) { this.interactive = o.interactive; this.lm = this.interactive ? this.legalFor(this.pos) : []; }
    if ('hint' in o) this.hint = o.hint;
    if ('badge' in o) this.badge = o.badge;
    this.sel = -1; this.targets = []; this.promoEl.hidden = true;
    if (o.clearArrows !== false) { this.arrows = []; this.marks.clear(); }
    this.render(o.anim);
  }
  /* pre-moves: while it is the other side's turn, my moves are worked out as if it were mine (no en passant) */
  legalFor(pos) { const p = clonePos(pos); if (this.premove && this.interactive !== 'both' && p.turn !== this.interactive) { p.turn = this.interactive; p.ep = -1; } return legal(p); }
  canPick(i) {
    const pc = this.pos.b[i]; if (!pc || !this.interactive) return false;
    const c = colorOf(pc);
    if (this.premove) return c === this.interactive;
    if (this.free) return this.interactive === 'both' || c === this.interactive;
    if (c !== this.pos.turn) return false;
    return this.interactive === 'both' || this.interactive === c;
  }
  vis(s) { return this.flip ? 63 - s : s; }
  render(anim) {
    const g = this.grid, p = this.pos; let h = '';
    let chk = -1; if (inCheck(clonePos(p))) chk = p.k[p.turn];
    for (let v = 0; v < 64; v++) {
      const s = this.flip ? 63 - v : v, r = s >> 3, f = s & 7, light = (r + f) % 2 === 0;
      let c = 'sq ' + (light ? 'l' : 'd');
      if (this.last && (s === this.last.f || s === this.last.t)) c += ' last';
      if (s === this.sel) c += ' sel';
      if (this.targets.includes(s)) c += p.b[s] || (this.sel >= 0 && p.b[this.sel] && p.b[this.sel].toUpperCase() === 'P' && (this.sel & 7) !== (s & 7)) ? ' tgt cap' : ' tgt';
      if (s === chk) c += ' incheck';
      if (this.hint === s) c += ' hint';
      if (this.marks.has(s)) c += ' mark';
      if (this.pre && (s === this.pre.f || s === this.pre.t)) c += ' pre';
      h += '<div class="' + c + '" data-i="' + s + '">';
      if ((v & 7) === 0) h += '<i class="co r">' + (8 - (s >> 3)) + '</i>';
      if (v >= 56) h += '<i class="co f">' + FILES[s & 7] + '</i>';
      if (p.b[s]) h += pieceHTML(p.b[s]);
      if (this.badge && this.badge.sq === s) h += '<i class="qb q-' + this.badge.q + '">' + (QSYM[this.badge.q] || '') + '</i>';
      h += '</div>';
    }
    g.innerHTML = h;
    this.slide(anim);
    this.drawArrows();
  }
  /* chess.com style move animation: the moved piece glides in a straight line, over the others, in about 0.12 s while it slows down.
     Found by comparing the board with what was drawn last time, so it covers clicks, the opponent's moves, castling, en passant,
     promotion and stepping through a game. Dragged moves snap into place (the piece is already under the finger). */
  slide(hint) {
    const nb = this.pos.b, ob = this._ob; this._ob = nb.slice();
    const skip = performance.now() < (this.noAnimUntil || 0);
    if (!ob || !S.anim || (hint === false)) return;
    const arrived = [], vacated = [];
    for (let i = 0; i < 64; i++) { if (nb[i] !== ob[i]) { if (nb[i]) arrived.push(i); if (ob[i]) vacated.push(i); } }
    if (!arrived.length || arrived.length > 2 || vacated.length > 3) return;
    if (skip) { this.noAnimUntil = 0; return; }   // a dragged move: the piece is already where it was dropped
    const used = new Set(), moves = [];
    const sameSide = (a, b) => (a === a.toUpperCase()) === (b === b.toUpperCase());
    for (const t of arrived) {
      const pc = nb[t]; let f = -1;
      if (this.last && this.last.t === t && vacated.includes(this.last.f) && !used.has(this.last.f)) f = this.last.f;
      if (f < 0) f = vacated.find(v => !used.has(v) && ob[v] === pc);
      if (f < 0) f = vacated.find(v => !used.has(v) && ob[v].toUpperCase() === 'P' && sameSide(ob[v], pc));   // promotion
      if (f < 0) continue; used.add(f); moves.push([f, t]);
    }
    const g = this.grid, dur = 120, ease = 'cubic-bezier(.2,.75,.3,1)';
    for (const [f, t] of moves) {
      const el = $('.sq[data-i="' + t + '"] .pc', g); if (!el || !el.animate) continue;
      const a = this.vis(f), b = this.vis(t), dx = (a & 7) - (b & 7), dy = (a >> 3) - (b >> 3);
      el.style.zIndex = 6; el.style.willChange = 'transform';
      const an = el.animate([{ transform: 'translate(' + dx * 100 + '%,' + dy * 100 + '%)' }, { transform: 'translate(0,0)' }], { duration: dur, easing: ease });
      an.onfinish = an.oncancel = () => { el.style.zIndex = ''; el.style.willChange = ''; };
      if (ob[t] && !sameSide(ob[t], nb[t])) {     // a captured piece fades out underneath instead of vanishing
        const sq = $('.sq[data-i="' + t + '"]', g), gh = document.createElement('div'); gh.innerHTML = pieceHTML(ob[t]); const n = gh.firstElementChild;
        if (sq && n) { n.style.zIndex = 1; n.style.pointerEvents = 'none'; sq.appendChild(n); const fa = n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: 'ease-in', fill: 'forwards' }); fa.onfinish = () => n.remove(); }
      }
    }
  }
  drawArrows() {
    let h = '<defs><marker id="ah" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="var(--arrow)"/></marker></defs>';
    for (const a of this.arrows) {
      const A = this.vis(a.f), B = this.vis(a.t);
      const x1 = (A & 7) + .5, y1 = (A >> 3) + .5, x2 = (B & 7) + .5, y2 = (B >> 3) + .5;
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, sh = .22;
      h += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + (x2 - dx / L * sh) + '" y2="' + (y2 - dy / L * sh) + '" stroke="var(--arrow)" stroke-width=".16" stroke-linecap="round" marker-end="url(#ah)" opacity=".85"/>';
    }
    this.svg.innerHTML = h;
  }
  setArrows(list) { this.arrows = list; this.drawArrows(); }
  sqFromEvent(e) {
    const t = document.elementFromPoint(e.clientX, e.clientY); const q = t && t.closest ? t.closest('.sq') : null;
    return q && this.grid.contains(q) ? +q.dataset.i : -1;
  }
  select(i) {
    this.sel = i; this.targets = this.free ? this.freeTargets(i) : this.lm.filter(m => m.f === i).map(m => m.t); this.render();
  }
  /* staff tools: any square that does not hold a piece of the same colour */
  freeTargets(i) { const pc = this.pos.b[i], col = colorOf(pc), out = []; for (let j = 0; j < 64; j++) { const x = this.pos.b[j]; if (j !== i && !(x && colorOf(x) === col)) out.push(j); } return out; }
  freeMove(from, to) {
    const p = this.pos.b[from], d = this.pos.b[to]; if (!p || from === to || (d && colorOf(d) === colorOf(p))) return null;
    return { f: from, t: to, p, c: d || null, pr: p === 'P' && to >> 3 === 0 ? 'Q' : p === 'p' && to >> 3 === 7 ? 'q' : null, fl: 0, ill: true };
  }
  tryMove(from, to) {
    const who = this.premove ? this.interactive : this.pos.turn;
    const c = this.lm.filter(m => m.f === from && m.t === to && colorOf(m.p) === who);
    if (this.premove && c.length) { this.sel = -1; this.targets = []; const q = c.find(m => m.pr && m.pr.toUpperCase() === 'Q') || c[0]; this.pre = { f: from, t: to, pr: q.pr || null }; this.render(); return true; }
    if (!c.length && this.free) { const m = this.freeMove(from, to); if (!m) return false; this.sel = -1; this.targets = []; this.onMove(m); return true; }
    if (!c.length) return false;
    if (c.length === 1) { this.sel = -1; this.targets = []; this.onMove(c[0]); return true; }
    if (S.autoQueen) { this.sel = -1; this.targets = []; this.onMove(c.find(m => m.pr && m.pr.toUpperCase() === 'Q')); return true; }
    this.askPromo(c); return true;
  }
  askPromo(cands) {
    const to = cands[0].t, white = cands[0].p === 'P';
    const col = this.vis(to) & 7, down = (this.vis(to) >> 3) > 3;
    const order = ['Q', 'N', 'R', 'B'];
    const p = this.promoEl; p.hidden = false; p.className = 'promo' + (down ? ' up' : '');
    p.style.left = col * 12.5 + '%';
    p.innerHTML = order.map(t => '<button class="pbtn" data-pr="' + t + '">' + pieceHTML(white ? t : t.toLowerCase()) + '</button>').join('') + '<button class="pbtn x" data-pr="">\u2715</button>';
    p.onclick = e => {
      const b = e.target.closest('.pbtn'); if (!b) return; e.stopPropagation();
      p.hidden = true;
      if (!b.dataset.pr) { this.sel = -1; this.targets = []; this.render(); return; }
      const want = white ? b.dataset.pr : b.dataset.pr.toLowerCase();
      this.sel = -1; this.targets = []; this.onMove(cands.find(m => m.pr === want));
    };
  }
  bind() {
    const el = this.el; let drag = null, rc = null, lp = null, lpT = 0;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.promo')) return;
      const i = this.sqFromEvent(e); if (i < 0) return;
      if (e.button === 2) { rc = i; return; }
      if (e.button !== 0) return;
      if (this.arrows.length || this.marks.size) { this.arrows = []; this.marks.clear(); }
      if (this.pre && !(this.premove && this.canPick(i))) { this.pre = null; this.render(); }
      lp = null; clearTimeout(lpT);
      if (!this.interactive) { this.render(); return; }
      if (this.sel >= 0 && this.targets.includes(i)) { if (this.tryMove(this.sel, i)) return; }
      if (this.canPick(i)) {
        this.select(i);
        const sqEl = $('.sq[data-i="' + i + '"] .pc', this.grid);
        if (sqEl) {
          const r = sqEl.getBoundingClientRect(); const ghost = sqEl.cloneNode(true);
          ghost.className += ' dragghost'; ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
          ghost.style.setProperty('--gs', r.width + 'px');
          document.body.appendChild(ghost);
          drag = { from: i, ghost, orig: sqEl, w: r.width, h: r.height, sx: e.clientX, sy: e.clientY, moved: false };
          sqEl.style.opacity = '.25';
          ghost.style.left = e.clientX - r.width / 2 + 'px'; ghost.style.top = e.clientY - r.height / 2 + 'px';
          try { el.setPointerCapture(e.pointerId); } catch (x) { }
        }
      } else { this.sel = -1; this.targets = []; this.render(); }
      /* touch: hold a square for half a second to draw arrows and marks (the touch version of right-click) */
      if (e.pointerType === 'touch') { const px = e.clientX, py = e.clientY; lpT = setTimeout(() => { if (drag && drag.moved) return; if (drag) { drag.ghost.remove(); drag.orig.style.opacity = ''; drag = null; this.sel = -1; this.targets = []; this.render(); } lp = i; try { navigator.vibrate && navigator.vibrate(12); } catch (x) { } this.el.classList.add('marking'); }, 480); }
    });
    el.addEventListener('pointermove', e => {
      if (lp !== null && !drag) { const i = this.sqFromEvent(e); this.hoverMark = i; return; }
      if (!drag) return;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) { drag.moved = true; clearTimeout(lpT); }
      drag.ghost.style.left = e.clientX - drag.w / 2 + 'px'; drag.ghost.style.top = e.clientY - drag.h / 2 + 'px';
    });
    const up = e => {
      clearTimeout(lpT);
      if (lp !== null) {
        const i = this.sqFromEvent(e), from = lp; lp = null; this.el.classList.remove('marking');
        if (i >= 0) { if (i === from) { if (this.marks.has(i)) this.marks.delete(i); else this.marks.add(i); } else { const k = this.arrows.findIndex(a => a.f === from && a.t === i); if (k >= 0) this.arrows.splice(k, 1); else this.arrows.push({ f: from, t: i }); } this.render(); }
        return;
      }
      if (rc !== null && e.button === 2) {
        const i = this.sqFromEvent(e);
        if (i >= 0) {
          if (i === rc) { if (this.marks.has(i)) this.marks.delete(i); else this.marks.add(i); }
          else { const k = this.arrows.findIndex(a => a.f === rc && a.t === i); if (k >= 0) this.arrows.splice(k, 1); else this.arrows.push({ f: rc, t: i }); }
          this.render();
        }
        rc = null; return;
      }
      if (!drag) return;
      const d = drag; drag = null; const i = this.sqFromEvent(e);
      const back = () => { const sq = $('.sq[data-i="' + d.from + '"]', this.grid); if (!d.moved || !sq || S.anim === false) { d.ghost.remove(); d.orig.style.opacity = ''; return; } const r = sq.getBoundingClientRect(); d.ghost.style.transition = 'left .14s ease-out, top .14s ease-out, transform .14s ease-out'; d.ghost.style.left = r.left + (r.width - d.w) / 2 + 'px'; d.ghost.style.top = r.top + (r.height - d.h) / 2 + 'px'; d.ghost.style.transform = 'scale(1)'; setTimeout(() => { d.ghost.remove(); d.orig.style.opacity = ''; }, 150); };
      if (d.moved && i >= 0 && i !== d.from) { d.ghost.remove(); d.orig.style.opacity = ''; this.noAnimUntil = performance.now() + 400; if (!this.tryMove(d.from, i)) { this.noAnimUntil = 0; this.sel = -1; this.targets = []; this.render(); } } else back();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', () => { if (drag) { drag.ghost.remove(); drag.orig.style.opacity = ''; drag = null; } });
  }
}
