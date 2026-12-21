'use strict';
/* playchess accounts. One POST route: { a: <action>, ... }.
   An account is a chess.com username that its owner proved by putting a code in their chess.com Location, plus a password.
   Everything is stored in the same Redis/KV store as the games, under the "pa:" prefix (the game database cannot read it).
     pa:u:<name>      account  { u, salt, hash, name, img, cc, ep, created }
     pa:code:<p>:<n>  the verification code for this username (kept for a day, so trying again reuses the same code)
     pa:t:<ticket>    short-lived proof that the code was found  { u, p }
     pa:s:<token>     login session  { u, ep }
     pa:f:<name>      failed login counter */
const crypto = require('crypto');
const { run, configured } = require('./_store');
const { lookup } = require('./chesscom');
const DAY = 86400000;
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
const cleanUser = v => String(v || '').trim().toLowerCase().replace(/^.*chess\.com\/member\//, '').replace(/[\/?#].*$/, '');
const cleanName = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const mine = (a, cc) => ({ u: a.u, name: a.name, img: a.img || null, cc: cc || a.cc || null, created: a.created });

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
    /* ---- step 1 of sign up / forgot password: get the code to put in the chess.com Location ---- */
    if (a === 'begin') {
      const u = cleanUser(b.u), purpose = b.purpose === 'reset' ? 'reset' : 'signup';
      if (!NAME.test(u)) return err(res, 'Enter your chess.com username (3 to 25 letters, numbers, - or _).');
      if (/^\d{8}$/.test(u)) return err(res, 'Usernames of exactly 8 digits are reserved for guest IDs.');
      const cc = await lookup(u); if (!cc.body.ok) return out(res, cc.status, cc.body);
      const name = cc.body.username; // chess.com's own spelling of the username is the account name
      if (/^\d{8}$/.test(name)) return err(res, 'Usernames of exactly 8 digits are reserved for guest IDs.');
      const acc = await get('pa:u:' + name);
      if (purpose === 'signup' && acc) return out(res, 409, { ok: false, exists: true, error: 'That username already has a playchess account. Log in instead.' });
      if (purpose === 'reset' && !acc) return out(res, 404, { ok: false, error: 'There is no playchess account for that chess.com username.' });
      let code = await get('pa:code:' + purpose + ':' + name); if (!code) { code = newCode(); await put('pa:code:' + purpose + ':' + name, code, DAY); }
      return out(res, 200, { ok: true, username: name, code, purpose });
    }
    /* ---- step 2: look for the code in the chess.com profile ---- */
    if (a === 'verify') {
      const u = cleanUser(b.u), purpose = b.purpose === 'reset' ? 'reset' : 'signup';
      if (!NAME.test(u)) return err(res, 'Enter your chess.com username.');
      const code = await get('pa:code:' + purpose + ':' + u); if (!code) return err(res, 'That code has expired. Start again to get a new one.');
      const slow = (await run([['SET', 'pa:rl:' + u, '1', 'NX', 'PX', 2500]]))[0] !== 'OK'; if (slow) return err(res, 'One moment, then try again.', 429);
      const other = await get('pa:code:' + (purpose === 'reset' ? 'signup' : 'reset') + ':' + u);
      let r = await lookup(u, code); if (!r.body.ok) return out(res, r.status, r.body);
      if (!r.body.verified && other) { const r2 = await lookup(u, other); if (r2.body.ok && r2.body.verified) r = r2; }
      if (!r.body.verified) return out(res, 200, { ok: false, notFound: true, location: r.body.location, error: r.body.location ? 'chess.com still shows your Location as \u201c' + r.body.location + '\u201d, not ' + code + '. If you already saved the new code, chess.com may be serving an old copy of your profile. It can take a while to refresh (chess.com says up to 12 hours). Your code stays the same, so you can come back and press Verify later.' : 'chess.com shows an empty Location. Paste ' + code + ' into it and save. If you already did, chess.com may be serving an old copy of your profile for a while (up to 12 hours). Your code stays the same, so you can press Verify again later.' });
      const ticket = rand(24); await put('pa:t:' + ticket, { u, p: purpose, d: r.body.display, cc: { avatar: r.body.avatar, ratings: r.body.ratings } }, 20 * 60000);
      return out(res, 200, { ok: true, ticket, username: r.body.username });
    }
    /* ---- step 3: choose a password ---- */
    if (a === 'signup' || a === 'reset') {
      const t = await get('pa:t:' + String(b.ticket || '').replace(/[^a-f0-9]/g, '')); const purpose = a === 'reset' ? 'reset' : 'signup';
      if (!t || t.p !== purpose) return err(res, 'Your verification has expired. Start again.');
      const bad = checkPw(b.password, b.password2); if (bad) return err(res, bad);
      const old = await get('pa:u:' + t.u), salt = rand(16);
      if (purpose === 'signup' && old) return err(res, 'That username already has an account. Log in instead.', 409);
      if (purpose === 'reset' && !old) return err(res, 'There is no account for that username.', 404);
      const acc = purpose === 'signup'
        ? { u: t.u, salt, hash: hashPw(b.password, salt), name: cleanName(b.name) || cleanName(t.d) || t.u, img: null, cc: Object.assign({ at: Date.now() }, t.cc), ep: 1, created: Date.now() }
        : Object.assign({}, old, { salt, hash: hashPw(b.password, salt), ep: (old.ep || 1) + 1 });
      await put('pa:u:' + t.u, acc, 3650 * DAY);
      await put('pa:t:' + b.ticket, null, 1);          // the ticket works once
      await put('pa:f:' + t.u, null, 1);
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
      await put('pa:u:' + acc.u, acc, 3650 * DAY); return out(res, 200, { ok: true, me: mine(acc) });
    }
    if (a === 'refresh') {
      const r = await lookup(acc.u); if (!r.body.ok) return out(res, r.status, r.body);
      acc.cc = { avatar: r.body.avatar, ratings: r.body.ratings, at: Date.now() }; await put('pa:u:' + acc.u, acc, 3650 * DAY);
      return out(res, 200, { ok: true, me: mine(acc) });
    }
    return err(res, 'unknown action');
  } catch (e) { return err(res, 'Something went wrong: ' + String(e.message || e).slice(0, 120), 500); }
};
