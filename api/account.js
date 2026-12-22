'use strict';
/* playchess accounts. One POST route: { a: <action>, ... }: signup, login, me, logout, update.
   Stored in the same Redis/KV store as the games, under the "pa:" prefix (the game database cannot read it).
     pa:u:<name>   account  { u, salt, hash, name, img, ep, created }
     pa:s:<token>  login session  { u, ep }
     pa:f:<name>   failed login counter */
const crypto = require('crypto');
const { run, configured } = require('./_store');
const DAY = 86400000;
const RESERVED = new Set(['admin', 'administrator', 'playchess', 'support', 'moderator', 'opponent', 'system', 'root', 'bot', 'guest']);
const NAME = /^[a-z0-9_-]{3,25}$/;
const out = (res, code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(o)); };
const err = (res, msg, code) => out(res, code || 400, { ok: false, error: msg });
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const get = async k => parse((await run([['GET', k]]))[0]);
const put = (k, v, ms) => run([['SET', k, JSON.stringify(v), 'PX', ms]]);
const rand = n => crypto.randomBytes(n).toString('hex');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const newCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = ''; for (const b of crypto.randomBytes(8)) c += a[b % a.length]; return 'playchess-' + c; };
const cleanUser = v => String(v || '').trim().toLowerCase();
const cleanName = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const mine = a => ({ u: a.u, name: a.name, img: a.img || null, created: a.created, ratings: a.ratings || null });
const CATS = ['bullet', 'blitz', 'rapid'];
/* ratings are computed in the browser, so the server can only bound them: legal ranges and a limit on how far one sync may move */
function cleanRatings(inp, old) {
  if (!inp || typeof inp !== 'object') return null; const out = Object.assign({}, old || {});
  for (const c of CATS) {
    const x = inp[c]; if (!x) continue; const r = +x.r, rd = +x.rd, n = Math.floor(+x.n), t = Math.floor(+x.t), o = out[c];
    if (![r, rd, n, t].every(Number.isFinite) || r < 100 || r > 3200 || rd < 30 || rd > 350 || n < 0 || t < 0 || t > Date.now() + 6e4) return null;
    if (o) { const dn = n - o.n; if (dn < 0) continue; if (dn > 5) return null; if (Math.abs(r - o.r) > 360 * Math.max(1, dn)) return null; }
    out[c] = { r: Math.round(r * 100) / 100, rd: Math.round(rd * 100) / 100, n, t };
  }
  return out;
}

async function session(token) {
  if (!/^[a-f0-9]{48}$/.test(String(token || ''))) return null;
  const s = await get('pa:s:' + token); if (!s) return null;
  const a = await get('pa:u:' + s.u); if (!a || a.ep !== s.ep) return null;
  return { a, token };
}
async function startSession(a) { const token = rand(24); await put('pa:s:' + token, { u: a.u, ep: a.ep }, 30 * DAY); return token; }
const checkPw = (pw, pw2) => {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use a password of at least 8 characters.';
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
      const typed = String(b.u || '').trim(), u = typed.toLowerCase();
      if (!NAME.test(u)) return err(res, 'Choose a username of 3 to 25 letters, numbers, - or _.');
      if (/^\d{8}$/.test(u)) return err(res, 'Usernames of exactly 8 digits are reserved for guest IDs.');
      if (RESERVED.has(u)) return err(res, 'That username is not available.');
      const bad = checkPw(b.password, b.password2); if (bad) return err(res, bad);
      const ip = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || 'x';
      if ((await run([['SET', 'pa:rl:' + ip, '1', 'NX', 'PX', 4000]]))[0] !== 'OK') return err(res, 'One moment, then try again.', 429);
      const salt = rand(16), acc = { u, salt, hash: hashPw(b.password, salt), name: cleanName(b.name) || cleanName(typed) || u, img: null, ep: 1, created: Date.now() };
      // NX makes the claim atomic: two people choosing the same name cannot both win
      if ((await run([['SET', 'pa:u:' + u, JSON.stringify(acc), 'NX', 'PX', 3650 * DAY]]))[0] !== 'OK') return err(res, 'That username is taken. Try another.', 409);
      return out(res, 200, { ok: true, token: await startSession(acc), me: mine(acc) });
    }
    if (a === 'login') {
      const u = cleanUser(b.u), f = (await get('pa:f:' + u)) || { n: 0 };
      if (f.n >= 8) return err(res, 'Too many wrong passwords. Wait 15 minutes, or use Forgot password.', 429);
      const acc = NAME.test(u) ? await get('pa:u:' + u) : null;
      const okpw = acc && typeof b.password === 'string' && same(hashPw(b.password, acc.salt), acc.hash);
      if (!okpw) { await put('pa:f:' + u, { n: f.n + 1 }, 15 * 60000); return err(res, 'Wrong username or password.', 401); }
      return out(res, 200, { ok: true, token: await startSession(acc), me: mine(acc) });
    }
    /* ---- everything below needs a login ---- */
    const s = await session(b.token); if (!s) return err(res, 'Please log in again.', 401);
    const acc = s.a;
    if (a === 'me') return out(res, 200, { ok: true, me: mine(acc) });
    if (a === 'logout') { await put('pa:s:' + s.token, null, 1); return out(res, 200, { ok: true }); }
    if (a === 'update') {
      if (b.name != null) { const n = cleanName(b.name); if (n.length < 1) return err(res, 'Enter a display name.'); acc.name = n; }
      if (b.img === null) acc.img = null;
      else if (b.img != null) { if (typeof b.img !== 'string' || !IMG.test(b.img) || b.img.length > 60000) return err(res, 'That picture is too large. Try a smaller one.'); acc.img = b.img; }
      if (b.ratings != null) { const rr = cleanRatings(b.ratings, acc.ratings); if (!rr) return err(res, 'Those ratings were not accepted.'); acc.ratings = rr; }
      await put('pa:u:' + acc.u, acc, 3650 * DAY); return out(res, 200, { ok: true, me: mine(acc) });
    }
    return err(res, 'unknown action');
  } catch (e) { return err(res, 'Something went wrong: ' + String(e.message || e).slice(0, 120), 500); }
};
