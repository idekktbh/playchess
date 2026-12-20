'use strict';
/* playchess chess.com lookup. GET /api/chesscom?u=<username>[&code=<playchess-xxxxxx>]
   Reads chess.com's public profile and ratings. With a code it also checks that the code is in the profile's Location field,
   which only the account owner can edit, so it proves the username belongs to the person asking. */
const BASE = process.env.CHESSCOM_API || 'https://api.chess.com';
const H = { 'User-Agent': 'playchess/1.0 (https://github.com/idekktbh/playchess)', Accept: 'application/json' };
function send(res, code, obj) { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(obj)); }
module.exports = async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const u = String(q.get('u') || '').trim().toLowerCase(), code = String(q.get('code') || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,25}$/.test(u)) return send(res, 400, { ok: false, error: 'Chess.com usernames are 3 to 25 letters, numbers, - or _.' });
  if (code && !/^playchess-[a-z0-9]{6,12}$/.test(code)) return send(res, 400, { ok: false, error: 'That code is not valid.' });
  try {
    const [pr, sr] = await Promise.all([fetch(BASE + '/pub/player/' + u, { headers: H }), fetch(BASE + '/pub/player/' + u + '/stats', { headers: H })]);
    if (pr.status === 404) return send(res, 404, { ok: false, error: 'No chess.com player has that username.' });
    if (!pr.ok) return send(res, 502, { ok: false, error: 'chess.com did not answer (status ' + pr.status + '). Try again in a minute.' });
    const p = await pr.json(), s = sr.ok ? await sr.json() : {};
    const r = k => (s[k] && s[k].last && Number.isFinite(s[k].last.rating)) ? s[k].last.rating : null;
    const out = { ok: true, username: p.username || u, avatar: typeof p.avatar === 'string' ? p.avatar : null, ratings: { bullet: r('chess_bullet'), blitz: r('chess_blitz'), rapid: r('chess_rapid'), daily: r('chess_daily') } };
    if (code) out.verified = typeof p.location === 'string' && p.location.toLowerCase().includes(code);
    return send(res, 200, out);
  } catch (e) { return send(res, 502, { ok: false, error: 'Could not reach chess.com. Try again in a minute.' }); }
};
