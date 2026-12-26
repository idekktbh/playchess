'use strict';
/* playchess accounts. One POST route: { a: <action>, ... }: signup, login, me, logout, update.
   Stored in the same Redis/KV store as the games, under the "pa:" prefix (the game database cannot read it).
     pa:u:<name>   account  { u, salt, hash, name, img, ep, created }
     pa:s:<token>  login session  { u, ep }
     pa:f:<name>   failed login counter */
const crypto = require('crypto');
const { run, configured } = require('./_store');
const L = require('./_lib');
const { DAY, parse, get, put, rand, hashPw, same, session } = L;
const RESERVED = new Set(['admin', 'administrator', 'playchess', 'support', 'moderator', 'opponent', 'system', 'root', 'bot', 'guest']);
const NAME = /^[a-z0-9_-]{3,25}$/;
const out = (res, code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(o)); };
const err = (res, msg, code) => out(res, code || 400, { ok: false, error: msg });
const newCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = ''; for (const b of crypto.randomBytes(8)) c += a[b % a.length]; return 'playchess-' + c; };
const cleanUser = v => String(v || '').trim().toLowerCase();
const cleanName = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n || 24);
const hasWord = (text, list) => list.some(w => String(text).toLowerCase().includes(w));
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
/* what a suspended player is told: why, and until when (until = null means permanent) */
const banInfo = a => a.banned ? { reason: a.banned.reason || '', at: a.banned.at || 0, until: a.banned.until || null, perm: !a.banned.until, now: Date.now() } : null;
const mine = a => ({ u: a.u, name: a.name, img: a.img || null, created: a.created, ratings: a.ratings || null, admin: L.isAdmin(a.u), mod: !!a.mod && !L.isAdmin(a.u), ban: banInfo(a), inbox: (a.inbox || []).slice(0, 10) });
const CATS = ['bullet', 'blitz', 'rapid'];
/* ratings are computed in the browser, so the server can only bound them: legal ranges and a limit on how far one sync may move */
function cleanRatings(inp, old, cap) {
  if (!inp || typeof inp !== 'object') return null; const out = Object.assign({}, old || {});
  for (const c of CATS) {
    const x = inp[c]; if (!x) continue; const r = +x.r, rd = +x.rd, n = Math.floor(+x.n), t = Math.floor(+x.t), o = out[c];
    if (![r, rd, n, t].every(Number.isFinite) || r < 100 || r > 3200 || rd < 30 || rd > 350 || n < 0 || t < 0 || t > Date.now() + 6e4) return null;
    if (o) { const dn = n - o.n; if (dn < 0) continue; if (dn > 5) return null; if (Math.abs(r - o.r) > (cap || 360) * Math.max(1, dn)) return null; }
    out[c] = { r: Math.round(r * 100) / 100, rd: Math.round(rd * 100) / 100, n, t, adm: o ? o.adm || 0 : 0 };
  }
  return out;
}

async function startSession(a, days) { const token = rand(24); await put('pa:s:' + token, { u: a.u, ep: a.ep }, (days || 30) * DAY); return token; }
const checkPw = (pw, pw2, min) => {
  min = min || 8; if (typeof pw !== 'string' || pw.length < min) return 'Use a password of at least ' + min + ' characters.';
  if (pw.length > 128) return 'That password is too long (128 characters at most).';
  if (pw !== pw2) return 'The two passwords do not match.';
  return null;
};

module.exports = async (req, res) => {
  if (req.method === 'GET') return out(res, 200, { ok: true, accounts: configured ? 'ready' : 'needs-database' });
  if (req.method !== 'POST') return err(res, 'POST only', 405);
  let b = req.body; if (typeof b === 'string') b = parse(b);
  if (!b || typeof b !== 'object') return err(res, 'bad request');
  if (!configured) return err(res, 'Accounts need the site\u2019s database (Vercel KV / Upstash) to be connected first.', 503);
  try {
    const a = String(b.a || '');
    /* ---- create an account: a username, a password, repeated ---- */
    if (a === 'signup') {
      const cfg = await L.getCfg(), st = L.eff(cfg), typed = String(b.u || '').trim(), u = typed.toLowerCase();
      if (!NAME.test(u) || u.length < st.minUser) return err(res, 'Choose a username of ' + st.minUser + ' to 25 letters, numbers, - or _.');
      if (/^\d{8}$/.test(u)) return err(res, 'Usernames of exactly 8 digits are reserved for guest IDs.');
      if (RESERVED.has(u) || L.SET.words(st.extraReserved).includes(u) || (await get('pa:gone:' + u))) return err(res, 'That username is not available.');
      const blocked = L.SET.words(st.blockedWords); if (hasWord(u, blocked) || hasWord(b.name, blocked)) return err(res, 'That name is not allowed. Try another.');
      const bad = checkPw(b.password, b.password2, st.minPass); if (bad) return err(res, bad);
      const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'x';
      if (cfg.flags.signup === false) return err(res, 'New accounts are closed for now.', 403);
      if (st.maintenance) return err(res, 'playchess is being updated. New accounts are closed for now.', 503);
      if (st.signupCooldown > 0 && (await run([['SET', 'pa:rl:' + ip, '1', 'NX', 'PX', st.signupCooldown * 1000]]))[0] !== 'OK') return err(res, 'One moment, then try again.', 429);
      const salt = rand(16), acc = { u, salt, hash: hashPw(b.password, salt), name: cleanName(b.name, st.nameMax) || cleanName(typed, st.nameMax) || u, img: null, ep: 1, created: Date.now() };
      // NX makes the claim atomic: two people choosing the same name cannot both win
      if ((await run([['SET', 'pa:u:' + u, JSON.stringify(acc), 'NX', 'PX', 3650 * DAY]]))[0] !== 'OK') return err(res, 'That username is taken. Try another.', 409);
      await L.idxAdd(u);
      return out(res, 200, { ok: true, token: await startSession(acc, st.sessionDays), me: mine(acc) });
    }
    if (a === 'login') {
      const st = L.eff(await L.getCfg()), u = cleanUser(b.u), f = (await get('pa:f:' + u)) || { n: 0 };
      if (f.n >= st.maxFails) return err(res, 'Too many wrong passwords. Wait ' + st.lockMins + ' minutes and try again.', 429);
      const acc = NAME.test(u) ? await get('pa:u:' + u) : null;
      const okpw = acc && typeof b.password === 'string' && same(hashPw(b.password, acc.salt), acc.hash);
      if (!okpw) { await put('pa:f:' + u, { n: f.n + 1 }, st.lockMins * 60000); return err(res, 'Wrong username or password.', 401); }
      L.idxAdd(u).catch(() => { }); /* a suspended player can still log in: they see the suspension screen and nothing else */
      return out(res, 200, { ok: true, token: await startSession(acc, st.sessionDays), me: mine(acc) });
    }
    /* ---- everything below needs a login ---- */
    const s = await session(b.token); if (!s) return err(res, 'Please log in again.', 401);
    const acc = s.a;
    if (acc.banned && !['me', 'logout', 'accept', 'delete'].includes(a)) return out(res, 403, { ok: false, banned: true, error: 'This account is suspended.', me: mine(acc) });
    if (a === 'me') return out(res, 200, { ok: true, me: mine(acc) });
    if (a === 'logout') { await put('pa:s:' + s.token, null, 1); return out(res, 200, { ok: true }); }
    /* a timed suspension is over and the player has agreed to the rules: the account goes back to normal */
    if (a === 'accept') {
      if (!acc.banned) return out(res, 200, { ok: true, me: mine(acc) });
      if (!acc.banned.until) return err(res, 'This suspension is permanent.', 403);
      if (Date.now() < acc.banned.until) return err(res, 'The suspension is not over yet.', 403);
      if (b.agree !== true) return err(res, 'Tick the box to agree first.');
      delete acc.banned; acc.agreed = (acc.agreed || []).concat(Date.now()).slice(-5); await put('pa:u:' + acc.u, acc, 3650 * DAY); await L.audit(acc.u, 'ban.over', acc.u, 'agreed to the rules'); return out(res, 200, { ok: true, me: mine(acc) });
    }
    /* a permanently suspended player may delete their own account. The name stays reserved so it cannot be used to dodge the ban. */
    if (a === 'delete') {
      if (!acc.banned || acc.banned.until) return err(res, 'Only a permanent suspension allows this.', 403);
      if (b.confirm !== acc.u) return err(res, 'Type your username to confirm.');
      await put('pa:gone:' + acc.u, 1, 3650 * DAY); await put('pa:u:' + acc.u, null, 1); await put('pa:s:' + s.token, null, 1); await L.idxRemove(acc.u); await L.audit(acc.u, 'account.deleted', acc.u, 'by the player after a permanent suspension'); return out(res, 200, { ok: true });
    }
    /* "OK" on a private message from staff */
    if (a === 'ack') {
      const ids = Array.isArray(b.ids) ? b.ids.map(String) : []; acc.inbox = (acc.inbox || []).filter(m => !ids.includes(m.id)); await put('pa:u:' + acc.u, acc, 3650 * DAY); return out(res, 200, { ok: true, me: mine(acc) });
    }
    if (a === 'update') {
      const st = L.eff(await L.getCfg());
      if (b.name != null && b.name !== acc.name) {
        if (!st.allowRename) return err(res, 'Display names cannot be changed right now.', 403);
        const n = cleanName(b.name, st.nameMax); if (n.length < 1) return err(res, 'Enter a display name.'); if (hasWord(n, L.SET.words(st.blockedWords))) return err(res, 'That name is not allowed. Try another.'); acc.name = n;
      }
      if (b.img === null) acc.img = null;
      else if (b.img != null) { if (!st.allowPics && b.img !== acc.img) return err(res, 'Profile pictures are turned off right now.', 403); if (typeof b.img !== 'string' || !IMG.test(b.img) || b.img.length > 60000) return err(res, 'That picture is too large. Try a smaller one.'); acc.img = b.img; }
      if (b.ratings != null) { const rr = cleanRatings(b.ratings, acc.ratings, st.ratingSyncCap); if (!rr) return err(res, 'Those ratings were not accepted.'); acc.ratings = rr; }
      await put('pa:u:' + acc.u, acc, 3650 * DAY); return out(res, 200, { ok: true, me: mine(acc) });
    }
    return err(res, 'unknown action');
  } catch (e) { return err(res, 'Something went wrong: ' + String(e.message || e).slice(0, 120), 500); }
};
