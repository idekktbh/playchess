'use strict';
/* Shared helpers for the account, admin and config functions (the leading underscore keeps Vercel from exposing this file as a route).
   Keys in the store:
     pa:u:<name>    account    pa:s:<token> session    pa:cfg  site configuration     pa:idx  list of usernames
     pa:pset:<id>   a custom piece set (12 images)     pa:logo site logo (png data URL)    pa:log  admin audit log */
const crypto = require('crypto');
const { run, configured } = require('./_store');
const SET = require('./_settings');
const DAY = 86400000;
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const get = async k => parse((await run([['GET', k]]))[0]);
const put = (k, v, ms) => run([['SET', k, JSON.stringify(v), 'PX', ms]]);
const del = k => run([['SET', k, 'null', 'PX', 1]]);
const rand = n => crypto.randomBytes(n).toString('hex');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* Admin accounts. Set the ADMIN_USERS environment variable (comma separated usernames) to change who they are. Default: lol */
const admins = () => String(process.env.ADMIN_USERS || 'lol').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const isAdmin = u => !!u && admins().includes(String(u).toLowerCase());

async function session(token) {
  if (!/^[a-f0-9]{48}$/.test(String(token || ''))) return null;
  const s = await get('pa:s:' + token); if (!s) return null;
  const a = await get('pa:u:' + s.u); if (!a || a.ep !== s.ep) return null;
  return { a, token };
}

const DEFAULT_CFG = {
  rev: 0, presets: {}, boards: [], psets: [], logoVer: 0, defaultPreset: '',
  badges: { admin: { name: 'Admin', color: '#f5b73b', icon: 'crown', desc: 'Runs playchess' } },
  holders: {}, banner: { on: false, text: '', color: '#3b6df0', until: 0 },
  flags: { online: true, rated: true, friends: true, signup: true }, botOffset: 0, startRating: 100, set: {}
};
async function getCfg() {
  const c = (await get('pa:cfg')) || {};
  return Object.assign({}, DEFAULT_CFG, c, {
    flags: Object.assign({}, DEFAULT_CFG.flags, c.flags), banner: Object.assign({}, DEFAULT_CFG.banner, c.banner),
    badges: Object.assign({}, DEFAULT_CFG.badges, c.badges), set: Object.assign({}, c.set), holders: c.holders || {}, presets: c.presets || {}, boards: c.boards || [], psets: c.psets || []
  });
}
async function saveCfg(c) { c.rev = (c.rev || 0) + 1; await put('pa:cfg', c, 3650 * DAY); return c; }
/* what every visitor may see: no private data, and the admin badge is attached to the admin accounts */
function publicCfg(c) {
  const holders = {}; for (const u of Object.keys(c.holders)) holders[u] = c.holders[u].slice();
  for (const u of admins()) holders[u] = ['admin'].concat((holders[u] || []).filter(x => x !== 'admin'));
  const b = c.banner, live = b.on && b.text && (!b.until || b.until > Date.now());
  return { rev: c.rev, presets: c.presets, boards: c.boards, psets: c.psets, logoVer: c.logoVer, defaultPreset: c.defaultPreset, badges: c.badges, holders,
    banner: live ? { text: b.text, color: b.color } : null, flags: c.flags, botOffset: c.botOffset, startRating: c.startRating, set: SET.values(c.set) };
}
/* the list of usernames. Accounts made before the list existed are added the next time they log in or an admin adds them by name. */
async function idxAdd(u) { const l = (await get('pa:idx')) || []; if (!l.includes(u)) { l.push(u); await put('pa:idx', l, 3650 * DAY); } }
async function idxRemove(u) { const l = (await get('pa:idx')) || []; const i = l.indexOf(u); if (i >= 0) { l.splice(i, 1); await put('pa:idx', l, 3650 * DAY); } }
async function audit(by, action, target, detail) {
  const l = (await get('pa:log')) || [], keep = SET.values(((await get('pa:cfg')) || {}).set).auditKeep; l.unshift({ t: Date.now(), by, a: action, u: target || '', d: String(detail || '').slice(0, 160) });
  await put('pa:log', l.slice(0, keep), 3650 * DAY);
}
/* the effective site settings for a loaded config */
const eff = cfg => SET.values(cfg.set);
module.exports = { SET, eff, run, configured, DAY, parse, get, put, del, rand, hashPw, same, admins, isAdmin, session, DEFAULT_CFG, getCfg, saveCfg, publicCfg, idxAdd, idxRemove, audit };
