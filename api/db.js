'use strict';
/* playchess database endpoint. One POST route, tiny document store:
     documents live in a hash per collection:  pc:c:<collection path>  field=<doc id>  value=<json>          */
const { run, configured, names } = require('./_store');
const ROOTS = new Set(['users', 'ids', 'games', 'challenges', 'frs']);
const TTL = 3 * 86400;
const PATH = /^[A-Za-z0-9_-]{1,60}(\/[A-Za-z0-9_-]{1,60}){0,3}$/;
const split = p => { const i = p.lastIndexOf('/'); return { coll: i < 0 ? '' : p.slice(0, i), id: p.slice(i + 1) }; };
const ck = c => 'pc:c:' + c;
function bad(res, code, msg) { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ error: msg })); }
function ok(res, data) { res.statusCode = 200; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(Object.assign({ ok: true, store: configured ? 'kv' : 'memory' }, data))); }
/* A name that belongs to a playchess account can only be written by that account's logged-in session. */
async function guard(path, b) {
  if (!configured || !['set', 'update', 'delete'].includes(b.op)) return true;
  const seg = path.split('/'); if (seg[0] !== 'users' || seg.length < 2 || /^\d{8}$/.test(seg[1])) return true;
  let acc; try { acc = (await run([['GET', 'pa:u:' + seg[1].toLowerCase()]]))[0]; } catch (e) { return true; }
  if (!acc || acc === 'null') return true;
  const tok = String(b.tok || ''); if (!/^[a-f0-9]{48}$/.test(tok)) return false;
  const ss = (await run([['GET', 'pa:s:' + tok]]))[0]; const j = ss ? parse(ss) : null;
  if (!j || j.u !== seg[1].toLowerCase()) return false;
  const a = parse(acc); return !(a && a.banned); /* a suspended account cannot write its own documents */
}
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
function matches(d, filters) { return (filters || []).every(f => { const v = d[f[0]]; return f[1] === '==' ? v === f[2] : true; }); }

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    /* open /api/db in a browser to check the setup */
    let live = null; if (configured) { try { await run([['GET', 'pc:health']]); live = true; } catch (e) { live = String(e.message || e).slice(0, 160); } }
    res.statusCode = 200; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store');
    return res.end(JSON.stringify({ ok: true, store: configured ? 'kv' : 'memory', variables: names, database_reachable: live, hint: configured ? (live === true ? 'Everything is set up.' : 'A database is connected but did not answer. Check the Upstash database is active.') : 'No database variables found. In Vercel: Storage, create an Upstash Redis database, connect it to this project, then Redeploy.' }, null, 2));
  }
  if (req.method !== 'POST') return bad(res, 405, 'GET or POST only');
  let b = req.body;
  if (typeof b === 'string') b = parse(b);
  if (!b || typeof b !== 'object') return bad(res, 400, 'bad body');
  const op = b.op, path = String(b.path || '');
  try {
    if (op === 'ping') return ok(res, {});
    if (!PATH.test(path)) return bad(res, 400, 'bad path');
    if (!ROOTS.has(path.split('/')[0])) return bad(res, 403, 'unknown collection');
    if (!(await guard(path, b))) return bad(res, 403, 'That name belongs to an account. Log in to use it.');
    if (op === 'query') {
      const r = (await run([['HGETALL', ck(path)]]))[0] || [], docs = [];
      for (let i = 0; i < r.length; i += 2) { const d = parse(r[i + 1]); if (d && matches(d, b.filters)) docs.push({ id: r[i], data: d }); }
      if (b.order) docs.sort((x, y) => (x.data[b.order] > y.data[b.order]) - (x.data[b.order] < y.data[b.order]));
      return ok(res, { docs: b.limit ? docs.slice(0, Math.min(+b.limit || 0, 200)) : docs.slice(0, 200) });
    }
    const { coll, id } = split(path); if (!coll) return bad(res, 400, 'bad path');
    if (op === 'get') { const v = (await run([['HGET', ck(coll), id]]))[0]; return ok(res, { exists: v != null, data: v == null ? null : parse(v) }); }
    if (op === 'delete') { await run([['HDEL', ck(coll), id]]); return ok(res, {}); }
    if (op === 'acquire') {
      const k = 'pc:l:' + path, h = String(b.holder || '').slice(0, 80), ttl = Math.max(500, Math.min(+b.ttl || 3000, 15000));
      const [set, cur] = await run([['SET', k, h, 'NX', 'PX', ttl], ['GET', k]]);
      if (set === 'OK' || cur === h) { if (set !== 'OK') await run([['SET', k, h, 'PX', ttl]]); return ok(res, { acquired: true }); }
      return ok(res, { acquired: false });
    }
    if (op === 'set' || op === 'update') {
      const data = b.data; if (!data || typeof data !== 'object' || Array.isArray(data)) return bad(res, 400, 'bad data');
      let out = data;
      if (op === 'update') {
        const v = (await run([['HGET', ck(coll), id]]))[0]; if (v == null) return bad(res, 404, 'missing');
        out = Object.assign({}, parse(v) || {}, data);
      }
      const s = JSON.stringify(out); if (s.length > 30000) return bad(res, 413, 'too big');
      const cmds = [['HSET', ck(coll), id, s], ['EXPIRE', ck(coll), TTL]];
      await run(cmds);
      if (op === 'set' && (coll === 'challenges' || (coll === 'games' && Math.random() < .1))) {
        const all = (await run([['HGETALL', ck(coll)]]))[0] || [], old = coll === 'challenges' ? Date.now() - 600000 : Date.now() - TTL * 1000, dels = [];
        for (let i = 0; i < all.length; i += 2) { const d = parse(all[i + 1]) || {}, t = d.at || d.created || 0; if (t && t < old) dels.push(['HDEL', ck(coll), all[i]]); }
        if (dels.length) await run(dels);
      }
      return ok(res, {});
    }
    return bad(res, 400, 'bad op');
  } catch (e) { return bad(res, 500, 'store error: ' + String(e.message || e).slice(0, 160)); }
};
