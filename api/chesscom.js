'use strict';
/* playchess chess.com lookup. GET /api/chesscom?u=<username>[&code=<playchess-xxxxxx>]
   Reads chess.com's public profile and ratings. With a code it also checks that the code is in the profile's Location field,
   which only the account owner can edit, so it proves the username belongs to the person asking. */
const BASE = process.env.CHESSCOM_API || 'https://api.chess.com';
const H = { 'User-Agent': 'playchess/1.0 (https://github.com/idekktbh/playchess)', Accept: 'application/json' };
function send(res, code, obj) { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(obj)); }
/* returns { status, body } so both this route and api/account.js can use it */
async function lookup(u, code) {
  try {
    const NC = Object.assign({ 'cache-control': 'no-cache', pragma: 'no-cache' }, H), cb = '?cb=' + Date.now().toString(36);
    /* chess.com caches profiles (up to 12 hours, by their own forum), so when checking a code also ask with a cache-busting query and accept the code from either answer */
    const [pr, sr, pr2] = await Promise.all([fetch(BASE + '/pub/player/' + u, { headers: NC, cache: 'no-store' }), fetch(BASE + '/pub/player/' + u + '/stats' + cb, { headers: NC, cache: 'no-store' }), code ? fetch(BASE + '/pub/player/' + u + cb, { headers: NC, cache: 'no-store' }).catch(() => null) : null]);
    if (pr.status === 404) return { status: 404, body: { ok: false, error: 'No chess.com player has that username.' } };
    if (!pr.ok) return { status: 502, body: { ok: false, error: 'chess.com did not answer (status ' + pr.status + '). Try again in a minute.' } };
    const p = await pr.json(), s = sr.ok ? await sr.json() : {};
    const r = k => (s[k] && s[k].last && Number.isFinite(s[k].last.rating)) ? s[k].last.rating : null;
    const out = { ok: true, username: String(p.username || u).toLowerCase(), display: String(p.username || u), avatar: typeof p.avatar === 'string' ? p.avatar : null, ratings: { bullet: r('chess_bullet'), blitz: r('chess_blitz'), rapid: r('chess_rapid'), daily: r('chess_daily') } };
    if (code) {
      const locs = [p.location]; if (pr2 && pr2.ok) { try { locs.push((await pr2.json()).location); } catch (e) { } }
      const has = l => typeof l === 'string' && l.toLowerCase().includes(code);
      out.verified = locs.some(has); const seen = locs.find(l => typeof l === 'string' && l) || ''; out.location = String(seen).slice(0, 60);
    }
    return { status: 200, body: out };
  } catch (e) { return { status: 502, body: { ok: false, error: 'Could not reach chess.com. Try again in a minute.' } }; }
}
const handler = async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const u = String(q.get('u') || '').trim().toLowerCase(), code = String(q.get('code') || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,25}$/.test(u)) return send(res, 400, { ok: false, error: 'Chess.com usernames are 3 to 25 letters, numbers, - or _.' });
  if (code && !/^playchess-[a-z0-9]{6,12}$/.test(code)) return send(res, 400, { ok: false, error: 'That code is not valid.' });
  const r = await lookup(u, code); return send(res, r.status, r.body);
};
handler.lookup = lookup;
module.exports = handler;
