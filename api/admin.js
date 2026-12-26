'use strict';
/* playchess admin API. POST { a: <action>, token, ... }.
   Every request is checked on the server: the session token must belong to an admin account (see ADMIN_USERS in _lib.js).
   Anyone else, logged in or not, gets the same plain 404 as a route that does not exist. */
const L = require('./_lib');
const { run, configured, DAY, get, put, del, rand, hashPw } = L;
const out = (res, code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(o)); };
const notFound = res => out(res, 404, { ok: false, error: 'Not found' });
const bad = msg => { const e = new Error(msg); e.user = true; return e; };
const CATS = ['bullet', 'blitz', 'rapid'];
const ICONS = ['crown', 'star', 'bolt', 'shield', 'heart', 'flame', 'gem', 'trophy', 'rocket', 'check', 'eye', 'moon', 'sun', 'leaf', 'pawn'];
const HEX = /^#[0-9a-f]{6}$/i, SLUG = /^[a-z0-9_-]{1,24}$/, UNAME = /^[a-z0-9_-]{3,25}$/;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/, PKEYS = ['K', 'Q', 'R', 'B', 'N', 'P'].flatMap(t => ['w', 'b'].map(c => c + t));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18) || rand(3);
const user = async u => { u = String(u || '').toLowerCase(); if (!UNAME.test(u)) throw bad('Enter a valid username.'); const a = await get('pa:u:' + u); if (!a) throw bad('There is no account called ' + u + '.'); return a; };
const saveUser = a => put('pa:u:' + a.u, a, 3650 * DAY);
const row = a => ({ u: a.u, name: a.name, created: a.created, banned: a.banned || null, badges: a.badges || [], ratings: a.ratings || {}, admin: L.isAdmin(a.u), mod: !!a.mod && !L.isAdmin(a.u), note: a.note || '', hasImg: !!a.img, inbox: (a.inbox || []).length });
/* moderators may only do these. Everything else is for admins. */
/* moderators can use every console tool except these: handing out moderator (needs the admin's password), messaging the whole site, site settings, and backups */
const MOD_NO = new Set(['user.mod', 'msg.all', 'settings', 'settings.save', 'settings.reset', 'export', 'import']);
/* a moderator cannot act on staff */
const usr = async (b, ctx) => { const a = await user(b.u); shield(ctx, a); return a; };
const shield = (ctx, a) => { if (ctx.role === 'mod' && (L.isAdmin(a.u) || a.mod)) throw bad('Only an admin can do that to staff.'); };
async function mirrorBadges(cfg, a) { if (a.badges && a.badges.length) cfg.holders[a.u] = a.badges; else delete cfg.holders[a.u]; }

const ACTIONS = {
  async stats(b, ctx) {
    const idx = (await get('pa:idx')) || [], cfg = ctx.cfg;
    const docs = idx.length ? (await run(idx.map(u => ['GET', 'pa:u:' + u]))).map(L.parse).filter(Boolean) : [];
    const day = Date.now() - DAY, week = Date.now() - 7 * DAY;
    const top = {}; for (const c of CATS) top[c] = docs.filter(a => a.ratings && a.ratings[c] && a.ratings[c].n > 0).sort((x, y) => y.ratings[c].r - x.ratings[c].r).slice(0, ctx.set.statsTop).map(a => ({ u: a.u, r: Math.round(a.ratings[c].r), n: a.ratings[c].n }));
    return { accounts: docs.length, banned: docs.filter(a => a.banned).length, new24h: docs.filter(a => a.created > day).length, new7d: docs.filter(a => a.created > week).length,
      withPicture: docs.filter(a => a.img).length, rated: docs.filter(a => a.ratings && CATS.some(c => a.ratings[c] && a.ratings[c].n > 0)).length, badgeHolders: Object.keys(cfg.holders).length,
      presets: Object.keys(cfg.presets).length, boards: cfg.boards.length, psets: cfg.psets.length, badges: Object.keys(cfg.badges).length, hasLogo: !!cfg.logoVer, top, rev: cfg.rev, admins: L.admins(), configured: true };
  },
  async users(b, ctx) {
    const idx = (await get('pa:idx')) || [], q = txt(b.q, 30).toLowerCase();
    const docs = idx.length ? (await run(idx.map(u => ['GET', 'pa:u:' + u]))).map(L.parse).filter(Boolean) : [];
    let list = docs.filter(a => !q || a.u.includes(q) || String(a.name || '').toLowerCase().includes(q));
    if (b.only === 'banned') list = list.filter(a => a.banned); else if (b.only === 'badged') list = list.filter(a => a.badges && a.badges.length);
    const key = b.sort === 'name' ? (a, c) => a.u.localeCompare(c.u) : b.sort === 'rating' ? (a, c) => Math.max(0, ...CATS.map(k => (c.ratings && c.ratings[k] || { r: 0 }).r)) - Math.max(0, ...CATS.map(k => (a.ratings && a.ratings[k] || { r: 0 }).r)) : (a, c) => c.created - a.created;
    list.sort(key); return { total: docs.length, users: list.slice(0, ctx.set.usersPage).map(row) };
  },
  async user(b) { return { user: row(await user(b.u)) }; },
  /* accounts made before the username list existed are found by name and added to it */
  async 'user.add'(b, ctx) { const a = await user(b.u); await L.idxAdd(a.u); await L.audit(ctx.by, 'user.add', a.u); return { user: row(a) }; },
  async 'user.elo'(b, ctx) {
    const a = await usr(b, ctx), r = Math.round(+b.r), cats = b.cat === 'all' ? CATS : [b.cat];
    if (!Number.isFinite(r) || r < 100 || r > 3200) throw bad('Rating must be between 100 and 3200.');
    if (!cats.every(c => CATS.includes(c))) throw bad('Pick bullet, blitz, rapid or all.');
    const rd = b.rd === '' || b.rd == null ? null : clamp(Math.round(+b.rd), 30, 350); a.ratings = a.ratings || {};
    for (const c of cats) { const o = a.ratings[c] || { n: 0, rd: 80, adm: 0 }; a.ratings[c] = { r, rd: rd == null ? clamp(o.rd, 30, 350) : rd, n: o.n || 0, t: Date.now(), adm: (o.adm || 0) + 1 }; }
    await saveUser(a); await L.audit(ctx.by, 'elo.set', a.u, cats.join('+') + ' = ' + r); return { user: row(a) };
  },
  async 'user.elo.reset'(b, ctx) {
    const a = await usr(b, ctx), cats = b.cat === 'all' ? CATS : [b.cat]; if (!cats.every(c => CATS.includes(c))) throw bad('Pick bullet, blitz, rapid or all.'); a.ratings = a.ratings || {};
    for (const c of cats) { const o = a.ratings[c] || {}; a.ratings[c] = { r: ctx.cfg.startRating, rd: 350, n: 0, t: 0, adm: (o.adm || 0) + 1 }; }
    await saveUser(a); await L.audit(ctx.by, 'elo.reset', a.u, cats.join('+')); return { user: row(a) };
  },
  /* hours: 0 = permanent. The player logs in and sees a suspension screen (api/account.js: banInfo). */
  async 'user.ban'(b, ctx) {
    const a = await user(b.u); if (L.isAdmin(a.u)) throw bad('Admin accounts cannot be suspended.'); shield(ctx, a);
    const hours = Math.round(+b.hours || 0); if (!(hours >= 0 && hours <= 24 * 365)) throw bad('Pick a length from 1 hour to a year, or permanent.');
    a.banned = { at: Date.now(), reason: txt(b.reason, 80), by: ctx.by, until: hours ? Date.now() + hours * 3600000 : null }; delete a.mod; await saveUser(a);
    await L.audit(ctx.by, 'ban', a.u, (hours ? hours + ' h' : 'permanent') + (a.banned.reason ? ': ' + a.banned.reason : '')); return { user: row(a) };
  },
  async 'user.unban'(b, ctx) { const a = await user(b.u); shield(ctx, a); delete a.banned; await saveUser(a); await L.audit(ctx.by, 'unban', a.u); return { user: row(a) }; },
  /* a private message the player must read (and press OK on) the next time they are on the site */
  async 'user.msg'(b, ctx) {
    const a = await user(b.u); shield(ctx, a); const text = txt(b.text, 500); if (text.length < 1) throw bad('Write a message first.');
    a.inbox = (a.inbox || []).concat({ id: rand(6), t: Date.now(), from: ctx.by, text }).slice(-10); await saveUser(a); await L.audit(ctx.by, 'msg', a.u, text.slice(0, 80)); return { user: row(a) };
  },
  async 'msg.all'(b, ctx) {
    if (ctx.role !== 'admin') throw bad('Admins only.'); const text = txt(b.text, 500); if (text.length < 1) throw bad('Write a message first.');
    const idx = ((await get('pa:idx')) || []).slice(0, 2000); let n = 0;
    for (const u of idx) { const a = await get('pa:u:' + u); if (!a || a.banned) continue; a.inbox = (a.inbox || []).concat({ id: rand(6), t: Date.now(), from: ctx.by, text }).slice(-10); await saveUser(a); n++; }
    await L.audit(ctx.by, 'msg.all', '', n + ' players: ' + text.slice(0, 80)); return { sent: n };
  },
  /* giving or taking moderator rights needs the admin's own password again */
  async 'user.mod'(b, ctx) {
    if (ctx.role !== 'admin') throw bad('Admins only.'); const me = ctx.admin, f = (await get('pa:f:' + me.u)) || { n: 0 };
    if (f.n >= ctx.set.maxFails) throw bad('Too many wrong passwords. Wait a while and try again.');
    if (typeof b.password !== 'string' || !L.same(hashPw(b.password, me.salt), me.hash)) { await put('pa:f:' + me.u, { n: f.n + 1 }, ctx.set.lockMins * 60000); throw bad('That is not your password.'); }
    const a = await user(b.u); if (L.isAdmin(a.u)) throw bad('Admin accounts already have every right.'); if (a.banned && b.on) throw bad('Lift the suspension first.');
    if (b.on) a.mod = { at: Date.now(), by: ctx.by }; else delete a.mod; await saveUser(a); await L.audit(ctx.by, b.on ? 'mod.give' : 'mod.take', a.u); return { user: row(a) };
  },
  async 'user.kick'(b, ctx) { const a = await user(b.u); shield(ctx, a); a.ep = (a.ep || 1) + 1; await saveUser(a); await L.audit(ctx.by, 'kick', a.u, 'sessions ended'); return { user: row(a) }; },
  async 'user.password'(b, ctx) {
    const a = await usr(b, ctx); if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 128) throw bad('Use a password of 8 to 128 characters.');
    a.salt = rand(16); a.hash = hashPw(b.password, a.salt); a.ep = (a.ep || 1) + 1; await run([['SET', 'pa:f:' + a.u, 'null', 'PX', 1]]); await saveUser(a); await L.audit(ctx.by, 'password', a.u, 'reset by admin'); return { user: row(a) };
  },
  async 'user.rename'(b, ctx) { const a = await usr(b, ctx), n = txt(b.name, 24); if (!n) throw bad('Enter a display name.'); const old = a.name; a.name = n; await saveUser(a); await L.audit(ctx.by, 'rename', a.u, old + ' -> ' + n); return { user: row(a) }; },
  async 'user.clearpic'(b, ctx) { const a = await user(b.u); shield(ctx, a); a.img = null; await saveUser(a); await L.audit(ctx.by, 'clearpic', a.u); return { user: row(a) }; },
  async 'user.note'(b, ctx) { const a = await user(b.u); shield(ctx, a); a.note = txt(b.note, 300); await saveUser(a); await L.audit(ctx.by, 'note', a.u); return { user: row(a) }; },
  async 'user.delete'(b, ctx) {
    const a = await usr(b, ctx); if (L.isAdmin(a.u)) throw bad('Admin accounts cannot be deleted.'); if (String(b.confirm || '').toLowerCase() !== a.u) throw bad('Type the username to confirm.');
    await L.del('pa:u:' + a.u); await L.idxRemove(a.u); if (ctx.cfg.holders[a.u]) { delete ctx.cfg.holders[a.u]; await L.saveCfg(ctx.cfg); } await L.audit(ctx.by, 'delete', a.u); return {};
  },
  /* ---- badges ---- */
  async 'badge.save'(b, ctx) {
    const cfg = ctx.cfg, id = b.id ? String(b.id) : slug(b.name), name = txt(b.name, 20); if (!SLUG.test(id)) throw bad('Bad badge id.'); if (!name) throw bad('Give the badge a name.');
    if (!HEX.test(b.color || '')) throw bad('Pick a colour.'); if (!ICONS.includes(b.icon)) throw bad('Pick an icon.');
    if (!cfg.badges[id] && Object.keys(cfg.badges).length >= 40) throw bad('That is the most badges you can have (40).');
    cfg.badges[id] = { name, color: b.color.toLowerCase(), icon: b.icon, desc: txt(b.desc, 60) }; await L.saveCfg(cfg); await L.audit(ctx.by, 'badge.save', '', id + ' ' + name); return { id };
  },
  async 'badge.delete'(b, ctx) {
    const cfg = ctx.cfg, id = String(b.id || ''); if (id === 'admin') throw bad('The Admin badge cannot be deleted.'); if (!cfg.badges[id]) throw bad('No such badge.');
    delete cfg.badges[id]; const hit = Object.keys(cfg.holders).filter(u => cfg.holders[u].includes(id));
    for (const u of hit) { const a = await get('pa:u:' + u); if (a) { a.badges = (a.badges || []).filter(x => x !== id); await saveUser(a); await mirrorBadges(cfg, a); } else delete cfg.holders[u]; }
    await L.saveCfg(cfg); await L.audit(ctx.by, 'badge.delete', '', id); return {};
  },
  async 'badge.give'(b, ctx) {
    const a = await usr(b, ctx), id = String(b.id || ''); if (id === 'admin' || !ctx.cfg.badges[id]) throw bad('Pick a badge.'); a.badges = a.badges || [];
    if (a.badges.includes(id)) throw bad(a.u + ' already has that badge.'); if (a.badges.length >= ctx.set.maxBadges) throw bad(ctx.set.maxBadges + ' badges is the most one account can hold.');
    a.badges.push(id); await saveUser(a); await mirrorBadges(ctx.cfg, a); await L.saveCfg(ctx.cfg); await L.idxAdd(a.u); await L.audit(ctx.by, 'badge.give', a.u, id); return { user: row(a) };
  },
  async 'badge.take'(b, ctx) {
    const a = await usr(b, ctx), id = String(b.id || ''); a.badges = (a.badges || []).filter(x => x !== id); await saveUser(a); await mirrorBadges(ctx.cfg, a); await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'badge.take', a.u, id); return { user: row(a) };
  },
  /* ---- themes: presets, boards, piece sets, logo ---- */
  async 'preset.save'(b, ctx) {
    const cfg = ctx.cfg, name = txt(b.name, 22); if (!name) throw bad('Give the preset a name.');
    for (const k of ['bg', 'c1', 'c2', 'c3']) if (!HEX.test(b[k] || '')) throw bad('Every colour must look like #1a2b3c.');
    const logo = b.logo ? String(b.logo) : ''; if (logo && !HEX.test(logo)) throw bad('The logo colour must look like #1a2b3c.');
    const board = String(b.board || ''); if (!SLUG.test(board)) throw bad('Pick a board.');
    const id = b.id ? String(b.id) : 'x_' + slug(name); if (!/^x_[a-z0-9_-]{1,20}$/.test(id)) throw bad('Bad preset id.');
    if (!cfg.presets[id] && Object.keys(cfg.presets).length >= 40) throw bad('That is the most presets you can have (40).');
    cfg.presets[id] = { name, bg: b.bg.toLowerCase(), c1: b.c1.toLowerCase(), c2: b.c2.toLowerCase(), c3: b.c3.toLowerCase(), board, logo: logo.toLowerCase() };
    await L.saveCfg(cfg); await L.audit(ctx.by, 'preset.save', '', id); return { id };
  },
  async 'preset.delete'(b, ctx) { const cfg = ctx.cfg, id = String(b.id || ''); if (!cfg.presets[id]) throw bad('No such preset.'); delete cfg.presets[id]; if (cfg.defaultPreset === id) cfg.defaultPreset = ''; await L.saveCfg(cfg); await L.audit(ctx.by, 'preset.delete', '', id); return {}; },
  async 'preset.default'(b, ctx) { const cfg = ctx.cfg, id = String(b.id || ''); if (id && !cfg.presets[id]) throw bad('Only presets you made can be the default.'); cfg.defaultPreset = id; await L.saveCfg(cfg); await L.audit(ctx.by, 'preset.default', '', id || 'none'); return {}; },
  async 'board.save'(b, ctx) {
    const cfg = ctx.cfg, name = txt(b.name, 16); if (!name) throw bad('Give the board a name.'); if (!HEX.test(b.light || '') || !HEX.test(b.dark || '')) throw bad('Both square colours must look like #1a2b3c.');
    const id = b.id ? String(b.id) : 'xb_' + slug(name); if (!/^xb_[a-z0-9_-]{1,16}$/.test(id)) throw bad('Bad board id.');
    const i = cfg.boards.findIndex(x => x[0] === id), v = [id, name, b.light.toLowerCase(), b.dark.toLowerCase()];
    if (i >= 0) cfg.boards[i] = v; else { if (cfg.boards.length >= 20) throw bad('That is the most boards you can have (20).'); cfg.boards.push(v); }
    await L.saveCfg(cfg); await L.audit(ctx.by, 'board.save', '', id); return { id };
  },
  async 'board.delete'(b, ctx) {
    const cfg = ctx.cfg, id = String(b.id || ''); const used = Object.keys(cfg.presets).find(k => cfg.presets[k].board === id); if (used) throw bad('The preset "' + cfg.presets[used].name + '" uses that board.');
    cfg.boards = cfg.boards.filter(x => x[0] !== id); await L.saveCfg(cfg); await L.audit(ctx.by, 'board.delete', '', id); return {};
  },
  async 'pset.save'(b, ctx) {
    const cfg = ctx.cfg, name = txt(b.name, 20); if (!name) throw bad('Give the piece set a name.'); const imgs = b.imgs || {}; let total = 0;
    for (const k of PKEYS) { const v = imgs[k]; if (typeof v !== 'string' || !PNG.test(v) || v.length > 60000) throw bad('Every piece needs a PNG image (' + k + ' is missing or too large).'); total += v.length; }
    if (total > 600000) throw bad('That set is too large.'); if (typeof b.prev !== 'string' || !PNG.test(b.prev) || b.prev.length > 9000) throw bad('The preview image is missing.');
    const id = b.id ? String(b.id) : 's_' + slug(name); if (!/^s_[a-z0-9_-]{1,20}$/.test(id)) throw bad('Bad set id.');
    const i = cfg.psets.findIndex(x => x.id === id), meta = { id, name, prev: b.prev, v: Date.now() };
    if (i >= 0) cfg.psets[i] = meta; else { if (cfg.psets.length >= 12) throw bad('That is the most piece sets you can have (12).'); cfg.psets.push(meta); }
    const o = {}; for (const k of PKEYS) o[k] = imgs[k]; await put('pa:pset:' + id, o, 3650 * DAY); await L.saveCfg(cfg); await L.audit(ctx.by, 'pset.save', '', id + ' ' + name); return { id };
  },
  async 'pset.delete'(b, ctx) { const cfg = ctx.cfg, id = String(b.id || ''); cfg.psets = cfg.psets.filter(x => x.id !== id); await L.del('pa:pset:' + id); await L.saveCfg(cfg); await L.audit(ctx.by, 'pset.delete', '', id); return {}; },
  async 'logo.set'(b, ctx) {
    if (typeof b.data !== 'string' || !PNG.test(b.data) || b.data.length > 400000) throw bad('The logo must be a PNG under about 300 KB.');
    await put('pa:logo', b.data, 3650 * DAY); ctx.cfg.logoVer = Date.now(); await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'logo.set', '', Math.round(b.data.length / 1024) + ' KB'); return { ver: ctx.cfg.logoVer };
  },
  async 'logo.reset'(b, ctx) { await L.del('pa:logo'); ctx.cfg.logoVer = 0; await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'logo.reset'); return {}; },
  /* ---- site controls ---- */
  async 'banner.set'(b, ctx) {
    const col = HEX.test(b.color || '') ? b.color.toLowerCase() : '#3b6df0', hours = clamp(Math.round(+b.hours || 0), 0, 24 * 60);
    ctx.cfg.banner = { on: !!b.on, text: txt(b.text, 160), color: col, until: hours ? Date.now() + hours * 3600000 : 0 }; await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'banner', '', b.on ? ctx.cfg.banner.text : 'off'); return {};
  },
  async 'flags.set'(b, ctx) { for (const k of ['online', 'rated', 'friends', 'signup']) if (typeof b[k] === 'boolean') ctx.cfg.flags[k] = b[k]; await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'flags', '', JSON.stringify(ctx.cfg.flags)); return {}; },
  async 'tuning.set'(b, ctx) {
    const off = Math.round(+b.botOffset), st = Math.round(+b.startRating); if (!Number.isFinite(off) || !Number.isFinite(st)) throw bad('Enter numbers.');
    ctx.cfg.botOffset = clamp(off, -800, 800); ctx.cfg.startRating = clamp(st, 100, 3000); await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'tuning', '', 'bots ' + ctx.cfg.botOffset + ', start ' + ctx.cfg.startRating); return {};
  },
  /* ---- settings (schema in _settings.js) ---- */
  async settings(b, ctx) { return { schema: L.SET.schemaPublic(), groups: L.SET.GROUPS, values: ctx.set, saved: Object.keys(ctx.cfg.set || {}) }; },
  async 'settings.save'(b, ctx) {
    const ch = b.changes; if (!ch || typeof ch !== 'object' || Array.isArray(ch)) throw bad('Nothing to save.'); const keys = Object.keys(ch); if (!keys.length || keys.length > 80) throw bad('Nothing to save.');
    const next = Object.assign({}, ctx.cfg.set), clean = {};
    for (const k of keys) { try { clean[k] = L.SET.check(k, ch[k]); } catch (e) { throw bad(e.message); } }
    Object.assign(next, clean); const eff = L.SET.values(next), raw = k => (k in next ? next[k] : L.SET.BY[k].def);
    if (raw('botMin') > raw('botMax')) throw bad('The weakest bot cannot be stronger than the strongest bot.'); if (raw('ratingFloor') > raw('ratingCeil')) throw bad('The rating floor cannot be above the ceiling.');
    ctx.cfg.set = next; await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'settings', '', keys.map(k => k + '=' + String(clean[k]).slice(0, 24)).join(', ')); return { values: eff, saved: Object.keys(next) };
  },
  async 'settings.reset'(b, ctx) {
    const keys = Array.isArray(b.keys) ? b.keys.map(String) : null; if (keys) { for (const k of keys) delete ctx.cfg.set[k]; } else ctx.cfg.set = {};
    await L.saveCfg(ctx.cfg); await L.audit(ctx.by, 'settings.reset', '', keys ? keys.join(', ') : 'all'); return { values: L.SET.values(ctx.cfg.set), saved: Object.keys(ctx.cfg.set) };
  },
  /* the console and staff tools code. It is only ever sent from here, to a verified admin. */
  async ui() { const u = require('./_adminui'); return { js: u.js, css: u.css }; },
  async log() { return { log: (await get('pa:log')) || [] }; },
  async export(b, ctx) { const c = Object.assign({}, ctx.cfg); delete c.holders; delete c.rev; return { config: c }; },
  async import(b, ctx) {
    const c = b.config; if (!c || typeof c !== 'object') throw bad('That is not a playchess config.'); const cfg = ctx.cfg;
    const ok = (v, re) => typeof v === 'string' && re.test(v);
    if (c.presets && typeof c.presets === 'object') for (const id of Object.keys(c.presets).slice(0, 40)) { const p = c.presets[id]; if (/^x_[a-z0-9_-]{1,20}$/.test(id) && p && ['bg', 'c1', 'c2', 'c3'].every(k => ok(p[k], HEX)) && ok(p.board, SLUG)) cfg.presets[id] = { name: txt(p.name, 22) || id, bg: p.bg, c1: p.c1, c2: p.c2, c3: p.c3, board: p.board, logo: ok(p.logo, HEX) ? p.logo : '' }; }
    if (Array.isArray(c.boards)) for (const x of c.boards.slice(0, 20)) if (Array.isArray(x) && /^xb_[a-z0-9_-]{1,16}$/.test(x[0]) && ok(x[2], HEX) && ok(x[3], HEX)) { const i = cfg.boards.findIndex(y => y[0] === x[0]), v = [x[0], txt(x[1], 16) || x[0], x[2], x[3]]; if (i >= 0) cfg.boards[i] = v; else cfg.boards.push(v); }
    if (c.badges && typeof c.badges === 'object') for (const id of Object.keys(c.badges).slice(0, 40)) { const x = c.badges[id]; if (SLUG.test(id) && x && ok(x.color, HEX) && ICONS.includes(x.icon)) cfg.badges[id] = { name: txt(x.name, 20) || id, color: x.color, icon: x.icon, desc: txt(x.desc, 60) }; }
    if (c.flags && typeof c.flags === 'object') for (const k of ['online', 'rated', 'friends', 'signup']) if (typeof c.flags[k] === 'boolean') cfg.flags[k] = c.flags[k];
    if (Number.isFinite(+c.botOffset)) cfg.botOffset = clamp(Math.round(+c.botOffset), -800, 800); if (Number.isFinite(+c.startRating)) cfg.startRating = clamp(Math.round(+c.startRating), 100, 3000);
    if (typeof c.defaultPreset === 'string' && (!c.defaultPreset || cfg.presets[c.defaultPreset])) cfg.defaultPreset = c.defaultPreset;
    if (c.set && typeof c.set === 'object') for (const k of Object.keys(c.set)) { try { cfg.set[k] = L.SET.check(k, c.set[k]); } catch (e) { } }
    await L.saveCfg(cfg); await L.audit(ctx.by, 'import', '', 'config'); return {};
  }
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return notFound(res);
  let b = req.body; if (typeof b === 'string') b = L.parse(b); if (!b || typeof b !== 'object') return notFound(res);
  if (!configured) return out(res, 503, { ok: false, error: 'The site database is not connected.' });
  try {
    const s = await L.session(b.token);
    const role = s && !s.a.banned ? (L.isAdmin(s.a.u) ? 'admin' : s.a.mod ? 'mod' : null) : null;
    if (!role) return notFound(res);   /* same answer for everyone who is not staff */
    const f = ACTIONS[String(b.a || '')]; if (!f) return out(res, 400, { ok: false, error: 'Unknown action.' });
    if (role === 'mod' && MOD_NO.has(String(b.a))) return out(res, 403, { ok: false, error: 'Admins only.' });
    const cfg = await L.getCfg(), ctx = { by: s.a.u, role, admin: s.a, cfg, set: L.eff(cfg) };
    return out(res, 200, Object.assign({ ok: true }, await f(b, ctx)));
  } catch (e) { return e.user ? out(res, 400, { ok: false, error: e.message }) : out(res, 500, { ok: false, error: 'Something went wrong.' }); }
};
