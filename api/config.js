'use strict';
/* Public site configuration, read by every visitor: GET /api/config  (settings), ?set=<id> (a piece set), ?logo=<version> (the logo image). */
const L = require('./_lib');
module.exports = async (req, res) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const json = (code, o, cache) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', cache || 'no-store'); res.end(JSON.stringify(o)); };
  if (req.method !== 'GET') return json(405, { ok: false });
  if (!L.configured) return json(200, { ok: true, cfg: null });
  try {
    if (q.get('logo')) {
      const d = await L.get('pa:logo'); if (typeof d !== 'string') { res.statusCode = 404; return res.end(); }
      res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=31536000, immutable'); return res.end(Buffer.from(d.split(',')[1], 'base64'));
    }
    if (q.get('set')) { const id = String(q.get('set')); if (!/^s_[a-z0-9_-]{1,20}$/.test(id)) return json(404, { ok: false }); const o = await L.get('pa:pset:' + id); return o ? json(200, { ok: true, imgs: o }, 'public, max-age=3600') : json(404, { ok: false }); }
    return json(200, { ok: true, cfg: L.publicCfg(await L.getCfg()) }, 'public, s-maxage=15, stale-while-revalidate=60');
  } catch (e) { return json(500, { ok: false }); }
};
