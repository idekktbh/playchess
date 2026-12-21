'use strict';
/* Remote database for the hosted site (Vercel). Same surface as the artifact's db, backed by POST /api/db and polling. */
const RemoteDB = (() => {
  const POLL = 1400;
  async function call(body) {
    const r = await fetch('/api/db', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ tok: (() => { try { return localStorage.getItem('pc.tok') || undefined; } catch (e) { return undefined; } })() }, body)) });
    if (!r.ok) { let t = ''; try { t = (await r.json()).error || ''; } catch (x) { } RemoteDB.err = r.status + (t ? ' ' + t : ''); const e = new Error('db ' + r.status + ' ' + t); e.code = r.status === 404 ? 'not_found' : 'http_' + r.status; throw e; }
    return r.json();
  }
  const snapOf = (id, d) => ({ id, exists: !!d, data: () => d ? JSON.parse(JSON.stringify(d)) : undefined, metadata: { fromCache: false } });
  function poll(fetcher, next, err) {
    let last = null, dead = false, busy = false;
    const tick = async () => {
      if (dead || busy) return; busy = true;
      try { const v = await fetcher(), j = JSON.stringify(v.key); if (!dead && j !== last) { last = j; next(v.snap); } }
      catch (e) { if (!dead && err) err(e); }
      busy = false;
    };
    tick(); const t = setInterval(() => { if (!document.hidden) tick(); }, POLL);
    const vis = () => { if (!document.hidden) tick(); }; document.addEventListener('visibilitychange', vis);
    return () => { dead = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }
  const rid = () => Math.random().toString(36).slice(2, 12);
  function query(path, filters, order, limit) {
    const run = async () => {
      const r = await call({ op: 'query', path, filters, order, limit });
      return { key: r.docs, snap: { docs: r.docs.map(d => snapOf(d.id, d.data)), size: r.docs.length } };
    };
    return {
      where(f, o, v) { return query(path, filters.concat([[f, o, v]]), order, limit); },
      orderBy(f) { return query(path, filters, f, limit); },
      limit(n) { return query(path, filters, order, n); },
      async get() { return (await run()).snap; },
      onSnapshot(next, err) { return poll(run, next, err); }
    };
  }
  function coll(path) {
    return Object.assign(query(path, [], null, 0), {
      doc: id => doc(path + '/' + (id || rid())),
      async add(d) { const r = doc(path + '/' + rid()); await r.set(d); return r; }
    });
  }
  function doc(path) {
    const id = path.split('/').pop();
    const run = async () => { const r = await call({ op: 'get', path }); return { key: r.data, snap: snapOf(id, r.data) }; };
    return {
      path,
      async get() { return (await run()).snap; },
      async set(d) { await call({ op: 'set', path, data: d }); },
      async update(d) { await call({ op: 'update', path, data: d }); },
      async delete() { await call({ op: 'delete', path }); },
      async acquire(o) { return call({ op: 'acquire', path, holder: o.holder, ttl: o.ttlMs }); },
      onSnapshot(next, err) { return poll(run, next, err); },
      collection: p => coll(path + '/' + p)
    };
  }
  function uid() { try { let u = localStorage.getItem('pc.uid'); if (!u) { u = 'w' + rid() + rid(); localStorage.setItem('pc.uid', u); } return u; } catch (e) { return window.__uid || (window.__uid = 'w' + rid()); } }
  async function open() {
    if (!/^https?:$/.test(location.protocol)) return null;
    let r; try { r = await call({ op: 'ping' }); if (!r || !r.ok) return null; } catch (e) { if (!RemoteDB.err) RemoteDB.err = String(e.message || e); return null; }
    return { db: { doc, collection: coll }, uid: uid(), remote: true, store: r.store };
  }
  return { open, err: '' };
})();
