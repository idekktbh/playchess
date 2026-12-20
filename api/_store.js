'use strict';
/* Tiny command layer: talks to Upstash/Vercel KV (Redis over REST) when configured, otherwise keeps data in memory
   inside the running function (fine for a quick test, resets when the function goes cold). */
/* Vercel's Upstash/KV integration can add a custom prefix to the variable names, so look for any of them */
const envKey = re => Object.keys(process.env).filter(k => re.test(k) && process.env[k]).sort((a, b) => a.length - b.length)[0];
const URL_KEY = envKey(/(^|_)(KV_REST_API_URL|UPSTASH_REDIS_REST_URL)$/) || envKey(/REST_API_URL$|REDIS_REST_URL$/), TOKEN_KEY = envKey(/(^|_)(KV_REST_API_TOKEN|UPSTASH_REDIS_REST_TOKEN)$/) || envKey(/REST_API_TOKEN$|REDIS_REST_TOKEN$/);
const URL_ = URL_KEY ? process.env[URL_KEY] : '', TOKEN = TOKEN_KEY ? process.env[TOKEN_KEY] : '';
const mem = global.__pcmem || (global.__pcmem = { h: new Map(), s: new Map(), exp: new Map() });
function alive(k) { const e = mem.exp.get(k); if (e && e < Date.now()) { mem.h.delete(k); mem.s.delete(k); mem.exp.delete(k); return false; } return true; }
function local(c) {
  const [op, k, ...a] = c; alive(k);
  switch (op.toUpperCase()) {
    case 'HGET': { const h = mem.h.get(k); return h && h.has(a[0]) ? h.get(a[0]) : null; }
    case 'HSET': { let h = mem.h.get(k); if (!h) mem.h.set(k, h = new Map()); const had = h.has(a[0]); h.set(a[0], a[1]); return had ? 0 : 1; }
    case 'HDEL': { const h = mem.h.get(k); return h && h.delete(a[0]) ? 1 : 0; }
    case 'HGETALL': { const h = mem.h.get(k), o = []; if (h) for (const [f, v] of h) o.push(f, v); return o; }
    case 'EXPIRE': mem.exp.set(k, Date.now() + a[0] * 1000); return 1;
    case 'GET': return mem.s.has(k) ? mem.s.get(k) : null;
    case 'SET': {
      const nx = a.slice(1).some(x => String(x).toUpperCase() === 'NX'), i = a.findIndex(x => String(x).toUpperCase() === 'PX');
      if (nx && mem.s.has(k)) return null; mem.s.set(k, a[0]); if (i >= 0) mem.exp.set(k, Date.now() + Number(a[i + 1])); return 'OK';
    }
    default: throw new Error('bad command ' + op);
  }
}
async function run(cmds) {
  if (!URL_ || !TOKEN) return cmds.map(local);
  const r = await fetch(URL_.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds.map(c => c.map(String))) });
  if (!r.ok) throw new Error('store ' + r.status + ' ' + (await r.text()).slice(0, 120));
  const j = await r.json(); return j.map(x => { if (x.error) throw new Error(x.error); const v = x.result; return v && typeof v === 'object' && !Array.isArray(v) ? [].concat(...Object.entries(v)) : v; });
}
module.exports = { run, configured: !!(URL_ && TOKEN), names: { url: URL_KEY || null, token: TOKEN_KEY || null } };
