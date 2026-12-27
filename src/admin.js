'use strict';
/* ===== Staff console. This file is NOT part of the public site: the server sends it only to admin accounts (admin action 'ui'), and every call is checked again on the server. ===== */
const CATN = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' };
const ADM_TABS = [['overview', 'Overview'], ['users', 'Players'], ['badges', 'Badges'], ['themes', 'Themes'], ['brand', 'Logo'], ['site', 'Site'], ['settings', 'Settings'], ['cheats', 'Cheats'], ['log', 'Log and backup']];
const AV = id => (($('#' + id) || {}).value || '').trim();
function imgToPng(file, maxW, maxH) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const r = Math.min(1, maxW / img.width, maxH / img.height), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/png')); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); }; img.src = url;
  });
}
function shrinkPng(data, size) { return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(img, 0, 0, size, size); res(c.toDataURL('image/png')); }; img.onerror = rej; img.src = data; }); }
const PKEYS = ['K', 'Q', 'R', 'B', 'N', 'P'].flatMap(t => ['w', 'b'].map(c => c + t));
const PWORD = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };

const ADM = () => !!(Acc.me && Acc.me.admin);
const Adm = {
  tab: 'overview', sub: 'presets', sch: [], grp: {}, sv: {}, saved: new Set(), dirty: {}, sq: '', stats: null, users: [], total: 0, q: '', sort: 'new', only: '', sel: null, log: null, exp: '',
  pr: { id: '', name: '', bg: '#0f1b2d', c1: '#16243b', c2: '#1d2f4d', c3: '#4f8cff', board: 'slate', logo: '' },
  bo: { id: '', name: '', light: '#eeeed2', dark: '#769656' },
  bd: { id: '', name: '', color: '#f5b73b', icon: 'star', desc: '' },
  ps: { id: '', name: '', imgs: {} }, logoData: null,
  async api(a, body) {
    let j; try { const r = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ a, token: Acc.tok }, body)) }); j = await r.json(); j.status = r.status; }
    catch (e) { j = { ok: false, error: 'Could not reach the server.' }; }
    if (j.status === 404) this.deny(); return j;
  },
  /* anyone who is not an admin ends up exactly where an unknown address would send them */
  deny() { if (curRoute === ADMIN_ROUTE) location.replace('#home'); },
  async render() {
    const m = $('#main'); m.innerHTML = '<div class="page adm"><p class="mut">One moment\u2026</p></div>';
    await Acc.ready; if (!Acc.site || !Acc.tok) return this.deny();
    const j = await this.api('stats'); if (!j.ok) return this.deny(); if (curRoute !== ADMIN_ROUTE) return;
    this.stats = j; this.sel = null; this.paint();
  },
  paint() {
    $('#main').innerHTML = '<div class="page adm"><div class="admhead"><div><h1>Staff console</h1><p class="mut">Signed in as @' + esc(Acc.me.u) + (ADM() ? '' : ' (moderator)') + ' ' + badgesHTML(Acc.me.u, 8) + '</p></div><a class="btn sm" href="#me">Exit</a></div>' +
      '<div class="admtabs" role="tablist">' + ADM_TABS.filter(t => ADM() || (t[0] !== 'settings' && t[0] !== 'cheats')).map(t => '<button role="tab" class="' + (this.tab === t[0] ? 'on' : '') + '" data-act="adm" data-do="tab" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div id="admbody"></div></div>';
    this.body();
  },
  async body() {
    const b = $('#admbody'); if (!b) return; const t = this.tab;
    if (t === 'overview') { const j = await this.api('stats'); if (j.ok) this.stats = j; b.innerHTML = this.overviewHTML(); }
    else if (t === 'users') { b.innerHTML = this.usersShell(); await this.loadUsers(); }
    else if (t === 'badges') b.innerHTML = this.badgesHTML();
    else if (t === 'themes') b.innerHTML = this.themesHTML();
    else if (t === 'brand') b.innerHTML = this.brandHTML();
    else if (t === 'site') b.innerHTML = this.siteHTML();
    else if (t === 'cheats') b.innerHTML = ADM() ? this.cheatsHTML() : '<p class="mut">Only admins have the cheats.</p>';
    else if (t === 'settings') { b.innerHTML = '<p class="mut">Loading\u2026</p>'; if (!(await this.loadSettings())) { b.innerHTML = '<p class="mut">Could not load the settings.</p>'; return; } b.innerHTML = this.settingsHTML(); this.barPaint(); }
    else if (t === 'log') { b.innerHTML = '<p class="mut">Loading\u2026</p>'; const [l, e] = await Promise.all([this.api('log'), ADM() ? this.api('export') : { ok: false }]); this.log = l.ok ? l.log : []; this.exp = e.ok ? JSON.stringify(e.config, null, 2) : ''; b.innerHTML = this.logHTML(); }
  },
  /* ---------- overview ---------- */
  overviewHTML() {
    const s = this.stats, tile = (n, l) => '<div class="atile"><b>' + n + '</b><span>' + l + '</span></div>';
    const top = c => '<div class="card"><h3>Top ' + CATN[c] + '</h3>' + (s.top[c].length ? s.top[c].map((x, i) => '<div class="trow"><span class="rk">' + (i + 1) + '</span><a href="#" data-act="adm" data-do="goto" data-u="' + esc(x.u) + '">@' + esc(x.u) + '</a><b>' + x.r + '</b><i>' + x.n + ' games</i></div>').join('') : '<p class="mut">Nobody rated yet.</p>') + '</div>';
    return '<div class="atiles">' + tile(s.accounts, 'Accounts') + tile(s.new24h, 'New today') + tile(s.new7d, 'New this week') + tile(s.rated, 'With a rating') + tile(s.banned, 'Suspended') + tile(s.withPicture, 'With a picture') +
      tile(s.badgeHolders, 'Have badges') + tile(s.badges, 'Badge types') + tile(s.presets, 'Custom presets') + tile(s.boards, 'Custom boards') + tile(s.psets, 'Piece sets') + tile(s.hasLogo ? 'Custom' : 'Original', 'Logo') + '</div>' +
      '<div class="agrid3">' + top('bullet') + top('blitz') + top('rapid') + '</div>' +
      (ADM() ? '<div class="card"><h3>Game switches</h3><p class="mut">Illegal moves, moving for both sides, best move every turn, evaluation, frozen clock and the rest are not on this page. Start a game against a bot, the computer or a local 1v1 game and tap the <b>Staff</b> button at the bottom of the game screen. They only work in those games.</p></div>' : '') +
      '<div class="card"><h3>Quick actions</h3><div class="gacts">' + [['users', 'Find a player'], ['badges', 'Make a badge'], ['themes', 'New preset'], ['brand', 'Change the logo'], ['site', 'Post a banner']].filter(x => ADM() || x[0] !== 'settings').map(x => '<button class="btn" data-act="adm" data-do="tab" data-v="' + x[0] + '">' + x[1] + '</button>').join('') +
      '<button class="btn primary" data-act="adm" data-do="goto" data-u="' + esc(Acc.me.u) + '">Edit my own rating</button>' + '</div></div>' +
      (ADM() ? '<div class="card"><h3>Message everyone</h3><p class="mut">Every active player sees this on a blocking screen the next time they open the site.</p><textarea id="mall" class="inp" rows="3" maxlength="500" placeholder="Your message"></textarea><div class="gacts"><button class="btn" data-act="adm" data-do="msgall">Message everyone</button></div></div>' : '') +
      '<div class="card"><h3>Who is an admin</h3><p class="mut">' + s.admins.map(u => '@' + esc(u)).join(', ') + '. Change this with the ADMIN_USERS setting on Vercel (comma separated usernames). Accounts made before this console existed appear in Players after they next log in, or when you add them by username.</p><p class="note">Settings revision ' + s.rev + '.</p></div>';
  },
  /* ---------- players ---------- */
  usersShell() {
    return '<div class="utool"><input id="uq" class="inp" placeholder="Search username or name" value="' + esc(this.q) + '" autocomplete="off" data-live="uq"><select id="usort" class="inp" data-live="usort"><option value="new"' + (this.sort === 'new' ? ' selected' : '') + '>Newest</option><option value="name"' + (this.sort === 'name' ? ' selected' : '') + '>Name</option><option value="rating"' + (this.sort === 'rating' ? ' selected' : '') + '>Highest rating</option></select>' +
      '<select id="uonly" class="inp" data-live="uonly"><option value="">Everyone</option><option value="badged"' + (this.only === 'badged' ? ' selected' : '') + '>Has badges</option><option value="banned"' + (this.only === 'banned' ? ' selected' : '') + '>Suspended</option></select></div>' +
      '<div class="utool"><input id="uadd" class="inp" placeholder="Add an existing account by username" autocomplete="off" autocapitalize="none"><button class="btn" data-act="adm" data-do="uadd">Add</button></div>' +
      '<div class="usplit"><div class="ulist card" id="ulist"></div><div id="udet"></div></div>';
  },
  async loadUsers() {
    const j = await this.api('users', { q: this.q, sort: this.sort, only: this.only }); if (!j.ok) { toast(j.error || 'Could not load players.'); return; }
    this.users = j.users; this.total = j.total; this.paintList(); if (this.sel) this.showUser(this.sel); else { const d = $('#udet'); if (d) d.innerHTML = '<div class="card"><p class="mut">Pick a player to edit their rating, badges and account.</p></div>'; }
  },
  paintList() {
    const l = $('#ulist'); if (!l) return; const best = u => Math.max(0, ...['bullet', 'blitz', 'rapid'].map(c => (u.ratings[c] || { r: 0 }).r));
    l.innerHTML = '<p class="note">' + this.users.length + ' of ' + this.total + ' accounts</p>' + (this.users.map(u => '<button class="urow' + (this.sel === u.u ? ' on' : '') + '" data-act="adm" data-do="pick" data-u="' + esc(u.u) + '"><span class="un"><b>' + esc(u.name) + '</b><i>@' + esc(u.u) + '</i></span>' + badgesHTML(u.u, 4) + (u.banned ? '<em class="pill loss">Suspended</em>' : '') + '<span class="rt">' + (best(u) ? Math.round(best(u)) : '') + '</span></button>').join('') || '<p class="mut">No accounts match.</p>');
  },
  async showUser(u) {
    this.sel = u; this.paintList(); const d = $('#udet'); if (!d) return; let x = this.users.find(r => r.u === u);
    if (!x) { const j = await this.api('user', { u }); if (!j.ok) { toast(j.error); return; } x = j.user; }
    d.innerHTML = this.userHTML(x); d.scrollIntoView && window.innerWidth < 800 && d.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  userHTML(x) {
    const CAN = ADM() || !(x.admin || x.mod); /* a moderator cannot edit an admin or another moderator */
    const held = x.badges.map(id => { const b = CFG.badges[id]; return b ? '<span class="bchip">' + badgeChip(b) + '<button data-act="adm" data-do="take" data-u="' + esc(x.u) + '" data-id="' + esc(id) + '" aria-label="Remove badge">\u2715</button></span>' : ''; }).join('');
    const give = Object.keys(CFG.badges).filter(id => id !== 'admin' && !x.badges.includes(id)).map(id => '<option value="' + esc(id) + '">' + esc(CFG.badges[id].name) + '</option>').join('');
    const rows = ['bullet', 'blitz', 'rapid'].map(c => { const r = x.ratings[c]; return '<div class="erow"><b>' + CATN[c] + '</b><span class="mut">' + (r ? Math.round(r.r) + ' \u00b7 RD ' + Math.round(r.rd) + ' \u00b7 ' + r.n + ' games' : 'not rated yet') + '</span><input class="inp sm" id="ur-' + c + '" inputmode="numeric" placeholder="rating" value="' + (r ? Math.round(r.r) : '') + '"><input class="inp sm" id="ud-' + c + '" inputmode="numeric" placeholder="RD"><button class="btn sm primary" data-act="adm" data-do="elo" data-u="' + esc(x.u) + '" data-c="' + c + '">Set</button><button class="btn sm ghost" data-act="adm" data-do="elor" data-u="' + esc(x.u) + '" data-c="' + c + '">Reset</button></div>'; }).join('');
    return '<div class="card udet"><div class="rowb"><div><h2>' + esc(x.name) + badgesHTML(x.u, 8) + '</h2><p class="mut">@' + esc(x.u) + ' \u00b7 joined ' + new Date(x.created).toLocaleDateString() + (x.admin ? ' \u00b7 admin' : x.mod ? ' \u00b7 moderator' : '') + '</p></div>' + (x.banned ? '<span class="pill loss">Suspended</span>' : '') + '</div>' +
      (x.banned ? '<p class="note">Suspended' + (x.banned.reason ? ': ' + esc(x.banned.reason) : '') + ' by @' + esc(x.banned.by || '') + ' on ' + new Date(x.banned.at).toLocaleDateString() + ' \u00b7 ' + (x.banned.until ? 'until ' + new Date(x.banned.until).toLocaleString() : 'permanent') + '</p>' : '') +
      (CAN ? '<h4>Ratings</h4>' + rows + '<div class="erow"><b>All</b><span class="mut">Same rating in all three</span><input class="inp sm" id="ur-all" inputmode="numeric" placeholder="rating"><input class="inp sm" id="ud-all" inputmode="numeric" placeholder="RD"><button class="btn sm primary" data-act="adm" data-do="elo" data-u="' + esc(x.u) + '" data-c="all">Set all</button><button class="btn sm ghost" data-act="adm" data-do="elor" data-u="' + esc(x.u) + '" data-c="all">Reset all</button></div>' +
      '<p class="note">Ratings are 100 to 3200. RD (how unsure the rating is) is optional, 30 to 350; leave it empty to keep it. Guests have no server rating to edit.</p>' : '') +
      (CAN ? '<h4>Badges</h4><div class="bchips">' + (held || '<span class="mut">None yet.</span>') + '</div>' + (give ? '<div class="cform"><select id="ubg" class="inp">' + give + '</select><button class="btn primary" data-act="adm" data-do="give" data-u="' + esc(x.u) + '">Give badge</button></div>' : '<p class="note">Make more badges in the Badges tab.</p>') : '') +
      '<h4>Account</h4>' + (CAN ? '<div class="cform"><input id="urn" class="inp" maxlength="24" value="' + esc(x.name) + '" aria-label="Display name"><button class="btn" data-act="adm" data-do="rename" data-u="' + esc(x.u) + '">Rename</button>' + (x.hasImg ? '<button class="btn ghost" data-act="adm" data-do="clearpic" data-u="' + esc(x.u) + '">Remove picture</button>' : '') + '</div>' : (x.hasImg ? '<div class="gacts"><button class="btn ghost" data-act="adm" data-do="clearpic" data-u="' + esc(x.u) + '">Remove picture</button></div>' : '')) +
      '<label class="lbl" for="unote">Private note</label><textarea id="unote" class="inp" rows="2" maxlength="300">' + esc(x.note) + '</textarea><div class="gacts"><button class="btn sm" data-act="adm" data-do="note" data-u="' + esc(x.u) + '">Save note</button></div>' +
      '<h4>Access</h4>' + (x.admin ? '<p class="note">Admin accounts cannot be suspended or deleted.</p>' : x.mod && !ADM() ? '<p class="note">Only an admin can act on a moderator.</p>' :
        '<div class="cform"><input id="ubr" class="inp" maxlength="80" placeholder="Reason (shown to them)" value="">' + (x.banned ? '<button class="btn" data-act="adm" data-do="unban" data-u="' + esc(x.u) + '">Lift suspension</button>' :
        '<select id="ubh" class="inp sm" aria-label="How long"><option value="0">Permanent</option><option value="1">1 hour</option><option value="24" selected>1 day</option><option value="72">3 days</option><option value="168">7 days</option><option value="720">30 days</option></select><button class="btn danger" data-act="adm" data-do="ban" data-u="' + esc(x.u) + '">Suspend</button>') + '</div>') +
      (x.admin || x.banned ? '' : '<h4>Private message</h4><textarea id="umsg" class="inp" rows="3" maxlength="500" placeholder="They see this on a blocking screen the next time they open the site. They must tap OK."></textarea><div class="gacts"><button class="btn primary" data-act="adm" data-do="msg" data-u="' + esc(x.u) + '">Send message</button></div>') +
      (ADM() && !x.admin && !x.banned ? '<h4>Moderator</h4><p class="note">' + (x.mod ? 'This player is a moderator. They can use the whole console except Settings, backups, messaging everyone and giving moderator. They cannot touch admins or other moderators.' : 'Moderators can use the whole console except Settings, backups, messaging everyone and giving moderator. They cannot touch admins or other moderators.') + ' Your password is needed to change this.</p><div class="cform"><input id="umpw" class="inp" type="password" placeholder="Your admin password" autocomplete="current-password"><button class="btn' + (x.mod ? ' danger' : ' primary') + '" data-act="adm" data-do="mod" data-u="' + esc(x.u) + '" data-on="' + (x.mod ? '' : '1') + '">' + (x.mod ? 'Remove moderator' : 'Make moderator') + '</button></div>' : '') +
      (CAN ? '<div class="cform"><input id="upw" class="inp" type="password" placeholder="New password (8+ characters)" autocomplete="new-password"><button class="btn" data-act="adm" data-do="pw" data-u="' + esc(x.u) + '">Set password</button></div>' : '') +
      '<div class="gacts"><button class="btn" data-act="adm" data-do="kick" data-u="' + esc(x.u) + '">Log them out everywhere</button></div>' +
      (x.admin || !CAN ? '' : '<div class="cform"><input id="udel" class="inp" placeholder="Type @' + esc(x.u) + ' to delete" autocomplete="off"><button class="btn danger" data-act="adm" data-do="del" data-u="' + esc(x.u) + '">Delete account</button></div>') + '</div>';
  },
  /* ---------- badges ---------- */
  badgesHTML() {
    const f = this.bd, ids = Object.keys(CFG.badges), count = id => Object.keys(CFG.holders).filter(u => CFG.holders[u].includes(id)).length;
    return '<div class="usplit"><div class="card"><h3>' + (f.id ? 'Edit badge' : 'New badge') + '</h3><div id="bdprev" class="bdprev">' + this.bdPrev() + '</div>' +
      '<label class="lbl" for="bd-name">Name</label><input id="bd-name" class="inp" maxlength="20" value="' + esc(f.name) + '" data-live="bd" autocomplete="off">' +
      '<label class="lbl" for="bd-desc">What it means</label><input id="bd-desc" class="inp" maxlength="60" value="' + esc(f.desc) + '" data-live="bd" autocomplete="off">' +
      '<label class="lbl">Colour</label>' + this.colorPair('bd-color', f.color) + '<label class="lbl">Icon</label><div class="icons">' + Object.keys(BADGE_ICONS).map(k => '<button class="ico' + (f.icon === k ? ' on' : '') + '" data-act="adm" data-do="bicon" data-v="' + k + '" aria-label="' + k + '"><svg viewBox="0 0 24 24"><path d="' + BADGE_ICONS[k] + '"/></svg></button>').join('') + '</div>' +
      '<div class="gacts"><button class="btn primary" data-act="adm" data-do="bsave">Save badge</button>' + (f.id ? '<button class="btn ghost" data-act="adm" data-do="bnew">New badge</button>' : '') + '</div></div>' +
      '<div class="card"><h3>All badges</h3>' + ids.map(id => { const b = CFG.badges[id]; return '<div class="blist">' + badgeChip(b) + '<span class="mut">' + esc(b.desc || '') + '</span><i>' + (id === 'admin' ? 'every admin' : count(id) + ' held') + '</i><button class="btn sm" data-act="adm" data-do="bedit" data-id="' + esc(id) + '">Edit</button>' + (id === 'admin' ? '' : '<button class="btn sm ghost" data-act="adm" data-do="bdel" data-id="' + esc(id) + '">Delete</button>') + '</div>'; }).join('') +
      '<p class="note">Give badges to a player from the Players tab. The Admin badge goes to admin accounts automatically.</p></div></div>';
  },
  bdPrev() { const f = this.bd; return BADGE_ICONS[f.icon] ? badgeChip({ name: f.name || 'Badge name', color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#888888', icon: f.icon, desc: f.desc }) + ' <span class="mut">as shown next to a name:</span> ' + badgeChip({ name: f.name, color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#888888', icon: f.icon, desc: f.desc }, true) : ''; },
  colorPair(id, val) { return '<div class="cpair"><input type="color" class="admc" data-for="' + id + '" value="' + esc(val) + '" aria-label="Pick colour"><input id="' + id + '" class="inp admx" maxlength="7" value="' + esc(val) + '" data-live="' + id.split('-')[0] + '" autocomplete="off" spellcheck="false"></div>'; },
  /* ---------- themes ---------- */
  themesHTML() {
    const subs = [['presets', 'Presets'], ['boards', 'Boards'], ['pieces', 'Piece sets']];
    return '<div class="seg wrap">' + subs.map(s => '<button class="' + (this.sub === s[0] ? 'on' : '') + '" data-act="adm" data-do="sub" data-v="' + s[0] + '">' + s[1] + '</button>').join('') + '</div>' + this['sub_' + this.sub]();
  },
  prevHTML() {
    const p = this.pr, bd = BOARDS.find(b => b[0] === p.board) || BOARDS[0], ok = h => /^#[0-9a-f]{6}$/i.test(h) ? h : '#888888';
    return '<div class="ppv" style="background:' + ok(p.bg) + '"><div class="ppbar" style="background:' + ok(p.c1) + '"></div><div class="ppcard" style="background:' + ok(p.c2) + '"><span style="background:' + ok(p.c3) + '"></span></div><div class="ppbd"><i style="background:' + bd[2] + '"></i><i style="background:' + bd[3] + '"></i><i style="background:' + bd[3] + '"></i><i style="background:' + bd[2] + '"></i></div></div>';
  },
  sub_presets() {
    const p = this.pr, d = CFG.d ? CFG.d.defaultPreset : '', mine = Object.keys(PRESETS).filter(k => /^x_/.test(k));
    return '<div class="usplit"><div class="card"><h3>' + (p.id ? 'Edit preset' : 'New preset') + '</h3><div id="prprev">' + this.prevHTML() + '</div><label class="lbl" for="pr-name">Name</label><input id="pr-name" class="inp" maxlength="22" value="' + esc(p.name) + '" data-live="pr" autocomplete="off">' +
      [['bg', 'Background'], ['c1', 'Bars and inputs'], ['c2', 'Panels'], ['c3', 'Buttons and accent']].map(c => '<label class="lbl">' + c[1] + '</label>' + this.colorPair('pr-' + c[0], p[c[0]])).join('') + '<label class="lbl">Logo colour (optional)</label>' + this.colorPair('pr-logo', p.logo || '#4f8cff') +
      '<label class="lbl" for="pr-board">Board</label><select id="pr-board" class="inp" data-live="pr">' + BOARDS.map(b => '<option value="' + esc(b[0]) + '"' + (p.board === b[0] ? ' selected' : '') + '>' + esc(b[1]) + '</option>').join('') + '</select>' +
      '<label class="chk"><input type="checkbox" id="pr-nologo"' + (p.logo ? '' : ' checked') + ' data-live="pr"> Keep the original logo colour</label><div class="gacts"><button class="btn primary" data-act="adm" data-do="prsave">Save preset</button>' + (p.id ? '<button class="btn ghost" data-act="adm" data-do="prnew">New preset</button>' : '') + '</div></div>' +
      '<div class="card"><h3>Your presets</h3>' + (mine.map(k => { const q = PRESETS[k]; return '<div class="blist"><span class="chipbar"><i style="background:' + q.bg + '"></i><i style="background:' + q.c2 + '"></i><i style="background:' + q.c3 + '"></i></span><b>' + esc(q.name) + '</b>' + (d === k ? '<em class="pill win">Default</em>' : '') + '<button class="btn sm" data-act="adm" data-do="predit" data-id="' + esc(k) + '">Edit</button><button class="btn sm" data-act="adm" data-do="prdef" data-id="' + (d === k ? '' : esc(k)) + '">' + (d === k ? 'Clear default' : 'Make default') + '</button><button class="btn sm ghost" data-act="adm" data-do="prdel" data-id="' + esc(k) + '">Delete</button></div>'; }).join('') || '<p class="mut">No custom presets yet.</p>') +
      '<p class="note">Presets appear in every player\u2019s Theme page. The default preset is what brand-new visitors start with.</p></div></div>';
  },
  sub_boards() {
    const b = this.bo, ok = h => /^#[0-9a-f]{6}$/i.test(h) ? h : '#888888', mine = BOARDS.filter(x => /^xb_/.test(x[0]));
    return '<div class="usplit"><div class="card"><h3>' + (b.id ? 'Edit board' : 'New board') + '</h3><div class="bopv" id="boprev"><i style="background:' + ok(b.light) + '"></i><i style="background:' + ok(b.dark) + '"></i><i style="background:' + ok(b.dark) + '"></i><i style="background:' + ok(b.light) + '"></i></div>' +
      '<label class="lbl" for="bo-name">Name</label><input id="bo-name" class="inp" maxlength="16" value="' + esc(b.name) + '" data-live="bo" autocomplete="off"><label class="lbl">Light squares</label>' + this.colorPair('bo-light', b.light) + '<label class="lbl">Dark squares</label>' + this.colorPair('bo-dark', b.dark) +
      '<div class="gacts"><button class="btn primary" data-act="adm" data-do="bosave">Save board</button>' + (b.id ? '<button class="btn ghost" data-act="adm" data-do="bonew">New board</button>' : '') + '</div></div>' +
      '<div class="card"><h3>Your boards</h3>' + (mine.map(x => '<div class="blist"><span class="mini"><i style="background:' + x[2] + '"></i><i style="background:' + x[3] + '"></i><i style="background:' + x[3] + '"></i><i style="background:' + x[2] + '"></i></span><b>' + esc(x[1]) + '</b><button class="btn sm" data-act="adm" data-do="boedit" data-id="' + esc(x[0]) + '">Edit</button><button class="btn sm ghost" data-act="adm" data-do="bodel" data-id="' + esc(x[0]) + '">Delete</button></div>').join('') || '<p class="mut">No custom boards yet.</p>') + '<p class="note">New boards show up in Theme, Board for everyone and can be picked in presets.</p></div></div>';
  },
  sub_pieces() {
    const s = this.ps, have = PKEYS.filter(k => s.imgs[k]).length;
    const slots = PKEYS.map(k => '<div class="slot"><div class="thumb' + (k[0] === 'b' ? ' dk' : '') + '"' + (s.imgs[k] ? ' style="background-image:url(' + s.imgs[k] + ')"' : '') + '></div><span class="sn">' + (k[0] === 'w' ? 'White ' : 'Black ') + PIECE_NAMES[k[1]] + '</span><label class="btn sm">Upload<input type="file" accept="image/*" data-pk="' + k + '" hidden></label></div>').join('');
    return '<div class="card"><h3>' + (s.id ? 'Edit piece set' : 'New piece set') + '</h3><label class="lbl" for="ps-name">Name</label><input id="ps-name" class="inp" maxlength="20" value="' + esc(s.name) + '" data-live="ps" autocomplete="off">' +
      '<p class="mut">Upload all 12 pieces, one by one or all together. For the bulk option name the files wK.png, wQ.png \u2026 bP.png (w or b, then K Q R B N P) or white-king.png, black-pawn.png and so on. ' + have + ' of 12 ready.</p>' +
      '<div class="gacts"><label class="btn">Choose 12 files<input type="file" accept="image/*" multiple data-bulk="1" hidden></label></div><div class="slots">' + slots + '</div>' +
      '<div class="gacts"><button class="btn primary" data-act="adm" data-do="pssave"' + (have === 12 ? '' : ' disabled') + '>Save piece set</button>' + (s.id || have ? '<button class="btn ghost" data-act="adm" data-do="psnew">Start over</button>' : '') + '</div></div>' +
      '<div class="card"><h3>Your piece sets</h3>' + (CFG.psets.map(p => '<div class="blist"><img class="spv big" alt="" src="' + esc(p.prev) + '"><b>' + esc(p.name) + '</b><button class="btn sm ghost" data-act="adm" data-do="psdel" data-id="' + esc(p.id) + '">Delete</button></div>').join('') || '<p class="mut">No piece sets yet.</p>') + '<p class="note">Players pick them in Theme, Pieces. Large pictures are shrunk to 128 pixels.</p></div>';
  },
  /* ---------- logo ---------- */
  brandHTML() {
    const cur = CFG.logoVer ? '/api/config?logo=1&v=' + CFG.logoVer : (CFG._origLogo || ASSET.logoLong);
    return '<div class="card"><h3>Site logo</h3><div class="logoprev lp2"><img src="' + esc(this.logoData || cur) + '" alt="Logo preview"></div><p class="mut">' + (this.logoData ? 'New logo ready. Save it to show it to everyone.' : CFG.logoVer ? 'A custom logo is live.' : 'The original logo is live.') + '</p>' +
      '<div class="gacts"><label class="btn">Choose a logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-logo-file="1" hidden></label><button class="btn primary" data-act="adm" data-do="logosave"' + (this.logoData ? '' : ' disabled') + '>Save logo</button>' + (CFG.logoVer ? '<button class="btn ghost" data-act="adm" data-do="logoreset">Back to original</button>' : '') + '</div>' +
      '<p class="note">Use a wide image with a transparent background, like the current one. Colour presets recolour only the original logo; a custom logo keeps its own colours. The app icon and browser tab icon stay as they are.</p></div>';
  },
  /* ---------- site ---------- */
  siteHTML() {
    const b = (CFG.d && CFG.d.banner) || {}, f = CFG.flags, sw = (k, l, d) => '<label class="swrow"><span><b>' + l + '</b><i>' + d + '</i></span><input type="checkbox" id="fl-' + k + '"' + (f[k] !== false ? ' checked' : '') + ' data-act="adm" data-do="flag" data-v="' + k + '"></label>';
    return '<div class="card"><h3>Banner</h3><p class="mut">A message across the top of the Home page.</p><label class="lbl" for="bn-text">Message</label><input id="bn-text" class="inp" maxlength="160" value="' + esc(b.text || '') + '" autocomplete="off"><label class="lbl">Colour</label>' + this.colorPair('bn-color', b.color || '#3b6df0') +
      '<label class="lbl" for="bn-hours">Hide it automatically after (hours, 0 = never)</label><input id="bn-hours" class="inp sm" inputmode="numeric" value="0"><div class="gacts"><button class="btn primary" data-act="adm" data-do="bnon">Show banner</button><button class="btn ghost" data-act="adm" data-do="bnoff">Take it down</button></div></div>' +
      '<div class="card"><h3>Switches</h3>' + sw('online', 'Online games', 'Quick matches against the computer opponents') + sw('rated', 'Rated games', 'When off, every game is unrated and ratings freeze') + sw('friends', 'Friends and challenges', 'Friend requests and challenges') + sw('signup', 'New accounts', 'When off, nobody new can sign up') + '</div>' +
      '<div class="card"><h3>Tuning</h3><label class="lbl" for="tn-bot">Bot strength offset (\u2212800 to 800)</label><input id="tn-bot" class="inp sm" inputmode="numeric" value="' + (CFG.botOffset || 0) + '"><p class="note">Added to the rating the online bots are matched at. Use a negative number for easier bots.</p>' +
      '<label class="lbl" for="tn-start">Starting rating for new players (100 to 3000)</label><input id="tn-start" class="inp sm" inputmode="numeric" value="' + (CFG.d ? CFG.d.startRating : 100) + '"><div class="gacts"><button class="btn primary" data-act="adm" data-do="tune">Save tuning</button></div></div>';
  },
  /* ---------- settings: the form is drawn from the schema the server sends (api/_settings.js) ---------- */
  cheatsHTML() {
    const on = Object.keys(Staff.t).filter(k => Staff.t[k]).length;
    return '<div class="card"><h3>Cheats</h3><p class="mut">Switch these on here and they apply to your next game. They only work in games against a bot, the computer or on one device. Any game where one is on is unrated, and is not saved or reviewed. Nobody else sees anything: the highlights and arrows are drawn on your screen only. Inside a game you can also flip them from the <b>Staff</b> button.</p>' +
      '<p><b><span id="cheatcount">' + on + '</span></b> on <button class="btn sm" data-act="adm" data-do="cheatsoff">Turn all off</button></p>' + Staff.swHTML('ch-') + '</div>' +
      '<div class="card"><h3>Total chaos</h3><p class="mut">Control the bot and play illegal moves, whatever it does to the game. Move any piece to any square for either side. Capture a king and play on. The game never ends and can end up unplayable. The bot waits if the position is too broken for it to think.</p></div>';
  },
  async loadSettings() { const j = await this.api('settings'); if (!j.ok) return false; this.sch = j.schema; this.grp = j.groups; this.sv = j.values; this.saved = new Set(j.saved); this.dirty = {}; return true; },
  ctl(s) {
    const k = s.key, v = k in this.dirty ? this.dirty[k] : this.sv[k], id = 'sk-' + k, a = ' id="' + id + '" data-sk="' + esc(k) + '" aria-label="' + esc(s.label) + '"';
    if (s.type === 'bool') return '<input type="checkbox"' + a + (v ? ' checked' : '') + '>';
    if (s.type === 'int') return '<span class="nctl"><input class="inp sm" inputmode="numeric"' + a + ' value="' + esc(v) + '"><i class="mut">' + esc(s.unit || '') + ' ' + s.min + '\u2013' + s.max + '</i></span>';
    if (s.type === 'select') return '<select class="inp sm"' + a + '>' + s.options.map(o => '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(tcLabel({ base: +o.split('+')[0], inc: +o.split('+')[1] })) + '</option>').join('') + '</select>';
    return '<input class="inp"' + a + ' maxlength="' + s.len + '" value="' + esc(v) + '" autocomplete="off">';
  },
  settingsHTML() {
    const q = this.sq.toLowerCase(), by = {}; let n = 0;
    for (const s of this.sch) { if (q && !(s.label + ' ' + s.desc + ' ' + s.key + ' ' + this.grp[s.group]).toLowerCase().includes(q)) continue; (by[s.group] = by[s.group] || []).push(s); n++; }
    const groups = Object.keys(this.grp).filter(g => by[g]).map(g => '<div class="card"><h3>' + esc(this.grp[g]) + '</h3>' + by[g].map(s =>
      '<div class="srow' + (this.saved.has(s.key) ? ' mod' : '') + '" data-row="' + esc(s.key) + '"><span class="sl"><b>' + esc(s.label) + (this.saved.has(s.key) ? ' <em>changed</em>' : '') + '</b><i>' + esc(s.desc) + '</i></span><span class="sc">' + this.ctl(s) +
      (this.saved.has(s.key) ? '<button class="lnk" data-act="adm" data-do="sreset" data-k="' + esc(s.key) + '">Reset</button>' : '') + '</span></div>').join('') + '</div>').join('');
    return '<div class="card"><div class="utool"><input id="sq" class="inp" placeholder="Search ' + this.sch.length + ' settings" value="' + esc(this.sq) + '" data-live="sq" autocomplete="off"><button class="btn sm ghost" data-act="adm" data-do="sresetall">Reset everything</button></div>' +
      '<p class="note">' + n + ' shown. Changes apply to everyone after you press Save. Admin accounts are never held back by the page and mode switches.</p></div>' + (groups || '<div class="card"><p class="mut">No setting matches that search.</p></div>') + '<div class="sbar" id="sbar" hidden></div>';
  },
  barPaint() {
    const b = $('#sbar'); if (!b) return; const n = Object.keys(this.dirty).length; b.hidden = !n;
    b.innerHTML = n ? '<span><b>' + n + '</b> unsaved change' + (n === 1 ? '' : 's') + '</span><span class="gacts"><button class="btn ghost sm" data-act="adm" data-do="sdiscard">Discard</button><button class="btn primary sm" data-act="adm" data-do="ssave">Save</button></span>' : '';
  },
  setDirty(t) {
    const k = t.dataset.sk, s = this.sch.find(x => x.key === k); if (!s) return; let v = s.type === 'bool' ? t.checked : t.value;
    const cur = this.sv[k], same = s.type === 'int' ? String(v).trim() !== '' && Math.round(+v) === cur : v === cur;
    if (same) delete this.dirty[k]; else this.dirty[k] = v; this.barPaint();
  },
  /* ---------- log and backup ---------- */
  logHTML() {
    return (!ADM() ? '' : '<div class="card"><h3>Backup</h3><p class="mut">Presets, boards, badge types, switches and tuning as text. Piece set images, the logo and who holds which badge are not included.</p><textarea id="exp" class="inp mono" rows="6" readonly>' + esc(this.exp) + '</textarea><div class="gacts"><button class="btn" data-act="adm" data-do="expcopy">Copy</button></div>' +
      '<label class="lbl" for="imp">Restore from a backup</label><textarea id="imp" class="inp mono" rows="4" placeholder="Paste a backup here"></textarea><div class="gacts"><button class="btn primary" data-act="adm" data-do="import">Restore</button></div></div>') +
      '<div class="card"><h3>What staff did</h3>' + (this.log.length ? this.log.slice(0, 120).map(x => '<div class="lrow2"><time>' + new Date(x.t).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) + '</time><b>@' + esc(x.by) + '</b><span>' + esc(x.a) + (x.u ? ' \u00b7 @' + esc(x.u) : '') + '</span><i>' + esc(x.d) + '</i></div>').join('') : '<p class="mut">Nothing yet.</p>') + '</div>';
  },
  /* ---------- actions ---------- */
  async call(a, body, okMsg) { const j = await this.api(a, body); if (!j.ok) { toast(j.error || 'That did not work.'); return j; } if (okMsg) toast(okMsg); return j; },
  async cfgRefresh() { try { const j = await (await fetch('/api/config', { cache: 'no-store' })).json(); if (j.ok && j.cfg) { CFG.apply(j.cfg); store.set('cfg', j.cfg); } } catch (e) { } },
  async act(el) {
    const d = el.dataset, u = d.u, k = d.do, up = j => { if (j.ok && j.user) { const i = this.users.findIndex(r => r.u === j.user.u); if (i >= 0) this.users[i] = j.user; else this.users.unshift(j.user); this.showUser(j.user.u); } return j; };
    switch (k) {
      case 'tab': this.tab = d.v; this.paint(); break;
      case 'cheatsoff': for (const k of Object.keys(Staff.t)) Staff.t[k] = false; Staff.save(); Staff.abKey = ''; Staff.bm = Staff.pm = null; this.paint(); break;
      case 'ssave': { const j = await this.call('settings.save', { changes: this.dirty }, 'Settings saved'); if (j.ok) { this.sv = j.values; this.saved = new Set(j.saved); this.dirty = {}; await this.cfgRefresh(); $('#admbody').innerHTML = this.settingsHTML(); this.barPaint(); } break; }
      case 'sdiscard': this.dirty = {}; $('#admbody').innerHTML = this.settingsHTML(); this.barPaint(); break;
      case 'sreset': { const j = await this.call('settings.reset', { keys: [d.k] }, 'Back to the default'); if (j.ok) { this.sv = j.values; this.saved = new Set(j.saved); delete this.dirty[d.k]; await this.cfgRefresh(); $('#admbody').innerHTML = this.settingsHTML(); this.barPaint(); } break; }
      case 'sresetall': { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Tap again to reset all'; setTimeout(() => { if (el.isConnected) { el.textContent = 'Reset everything'; delete el.dataset.sure; } }, 3000); return; } const j = await this.call('settings.reset', {}, 'Every setting is back to its default'); if (j.ok) { this.sv = j.values; this.saved = new Set(j.saved); this.dirty = {}; await this.cfgRefresh(); $('#admbody').innerHTML = this.settingsHTML(); this.barPaint(); } break; }
      case 'sub': this.sub = d.v; this.body(); break;
      case 'goto': this.tab = 'users'; this.q = ''; this.only = ''; this.sel = u; this.paint(); break;
      case 'pick': this.showUser(u); break;
      case 'uadd': { const n = AV('uadd').replace(/^@/, '').toLowerCase(); if (!n) return; const j = await this.call('user.add', { u: n }, 'Added @' + n); if (j.ok) { this.sel = n; await this.loadUsers(); } break; }
      case 'elo': { const c = d.c, r = AV('ur-' + c); if (!r) { toast('Enter a rating.'); return; } up(await this.call('user.elo', { u, cat: c, r, rd: AV('ud-' + c) }, 'Rating set')); break; }
      case 'elor': up(await this.call('user.elo.reset', { u, cat: d.c }, 'Rating reset')); break;
      case 'give': up(await this.call('badge.give', { u, id: AV('ubg') }, 'Badge given')); await this.cfgRefresh(); this.paintList(); break;
      case 'take': up(await this.call('badge.take', { u, id: d.id }, 'Badge removed')); await this.cfgRefresh(); break;
      case 'rename': up(await this.call('user.rename', { u, name: AV('urn') }, 'Renamed')); break;
      case 'clearpic': up(await this.call('user.clearpic', { u }, 'Picture removed')); break;
      case 'note': up(await this.call('user.note', { u, note: ($('#unote') || {}).value }, 'Note saved')); break;
      case 'ban': up(await this.call('user.ban', { u, reason: AV('ubr'), hours: Number(AV('ubh') || 0) }, 'Suspended')); this.paintList(); break;
      case 'msg': { const t = AV('umsg'); if (!t) { toast('Write a message first.'); return; } const j = await this.call('user.msg', { u, text: t }, 'Message sent'); if (j.ok) { const e = $('#umsg'); if (e) e.value = ''; } break; }
      case 'mod': { const pw = AV('umpw'); if (!pw) { toast('Type your admin password.'); return; } const j = await this.call('user.mod', { u, on: !!d.on, password: pw }, d.on ? 'Moderator added' : 'Moderator removed'); if (j.ok) { up(j); this.paintList(); } else { const e = $('#umpw'); if (e) e.value = ''; } break; }
      case 'msgall': { const t = AV('mall'); if (!t) { toast('Write a message first.'); return; } if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Tap again to send to everyone'; setTimeout(() => { if (el.isConnected) { el.textContent = 'Message everyone'; delete el.dataset.sure; } }, 3000); return; } const j = await this.call('msg.all', { text: t }, 'Sent'); if (j.ok) { toast('Sent to ' + (j.sent != null ? j.sent : 'everyone') + ' players'); const e = $('#mall'); if (e) e.value = ''; } break; }
      case 'unban': up(await this.call('user.unban', { u }, 'Suspension lifted')); this.paintList(); break;
      case 'kick': up(await this.call('user.kick', { u }, 'Logged out everywhere')); break;
      case 'pw': { const j = await this.call('user.password', { u, password: ($('#upw') || {}).value }, 'Password changed. They are logged out.'); if (j.ok) $('#upw').value = ''; break; }
      case 'del': { const j = await this.call('user.delete', { u, confirm: AV('udel').replace(/^@/, '') }, 'Account deleted'); if (j.ok) { this.sel = null; await this.loadUsers(); } break; }
      case 'bicon': this.bd.icon = d.v; this.syncBd(); this.body(); break;
      case 'bsave': { this.syncBd(); const f = this.bd, j = await this.call('badge.save', { id: f.id, name: f.name, color: f.color, icon: f.icon, desc: f.desc }, 'Badge saved'); if (j.ok) { this.bd = { id: '', name: '', color: '#f5b73b', icon: 'star', desc: '' }; await this.cfgRefresh(); this.body(); } break; }
      case 'bnew': this.bd = { id: '', name: '', color: '#f5b73b', icon: 'star', desc: '' }; this.body(); break;
      case 'bedit': { const b = CFG.badges[d.id]; this.bd = { id: d.id, name: b.name, color: b.color, icon: b.icon, desc: b.desc || '' }; this.body(); break; }
      case 'bdel': { if (!el.dataset.sure) { el.dataset.sure = 1; el.textContent = 'Sure?'; setTimeout(() => { if (el.isConnected) { el.textContent = 'Delete'; delete el.dataset.sure; } }, 3000); return; } const j = await this.call('badge.delete', { id: d.id }, 'Badge deleted'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
      case 'prsave': { this.syncPr(); const p = this.pr, j = await this.call('preset.save', { id: p.id, name: p.name, bg: p.bg, c1: p.c1, c2: p.c2, c3: p.c3, board: p.board, logo: p.logo }, 'Preset saved'); if (j.ok) { await this.cfgRefresh(); this.pr = Object.assign({}, this.pr, { id: j.id }); this.body(); } break; }
      case 'prnew': this.pr = { id: '', name: '', bg: '#0f1b2d', c1: '#16243b', c2: '#1d2f4d', c3: '#4f8cff', board: 'slate', logo: '' }; this.body(); break;
      case 'predit': { const q = PRESETS[d.id]; this.pr = { id: d.id, name: q.name, bg: q.bg, c1: q.c1, c2: q.c2, c3: q.c3, board: q.board, logo: q.logo || '' }; this.body(); break; }
      case 'prdel': { const j = await this.call('preset.delete', { id: d.id }, 'Preset deleted'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
      case 'prdef': { const j = await this.call('preset.default', { id: d.id }, d.id ? 'New visitors will start with it' : 'Default cleared'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
      case 'bosave': { this.syncBo(); const b = this.bo, j = await this.call('board.save', { id: b.id, name: b.name, light: b.light, dark: b.dark }, 'Board saved'); if (j.ok) { await this.cfgRefresh(); this.bo = { id: j.id, name: b.name, light: b.light, dark: b.dark }; this.body(); } break; }
      case 'bonew': this.bo = { id: '', name: '', light: '#eeeed2', dark: '#769656' }; this.body(); break;
      case 'boedit': { const x = BOARDS.find(y => y[0] === d.id); this.bo = { id: x[0], name: x[1], light: x[2], dark: x[3] }; this.body(); break; }
      case 'bodel': { const j = await this.call('board.delete', { id: d.id }, 'Board deleted'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
      case 'pssave': { this.ps.name = AV('ps-name'); const s = this.ps, prev = await shrinkPng(s.imgs.wN, 40), j = await this.call('pset.save', { id: s.id, name: s.name, imgs: s.imgs, prev }, 'Piece set saved'); if (j.ok) { this.ps = { id: '', name: '', imgs: {} }; await this.cfgRefresh(); this.body(); } break; }
      case 'psnew': this.ps = { id: '', name: '', imgs: {} }; this.body(); break;
      case 'psdel': { const j = await this.call('pset.delete', { id: d.id }, 'Piece set deleted'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
      case 'logosave': { const j = await this.call('logo.set', { data: this.logoData }, 'Logo updated'); if (j.ok) { this.logoData = null; await this.cfgRefresh(); this.body(); } break; }
      case 'logoreset': { const j = await this.call('logo.reset', {}, 'Original logo restored'); if (j.ok) { this.logoData = null; await this.cfgRefresh(); this.body(); } break; }
      case 'bnon': { const j = await this.call('banner.set', { on: true, text: AV('bn-text'), color: AV('bn-color'), hours: AV('bn-hours') }, 'Banner is live'); if (j.ok) await this.cfgRefresh(); break; }
      case 'bnoff': { const j = await this.call('banner.set', { on: false, text: AV('bn-text'), color: AV('bn-color') }, 'Banner taken down'); if (j.ok) await this.cfgRefresh(); break; }
      case 'flag': { const j = await this.call('flags.set', { [d.v]: el.checked }, 'Saved'); if (j.ok) await this.cfgRefresh(); else el.checked = !el.checked; break; }
      case 'tune': { const j = await this.call('tuning.set', { botOffset: AV('tn-bot'), startRating: AV('tn-start') }, 'Saved'); if (j.ok) await this.cfgRefresh(); break; }
      case 'expcopy': { try { await navigator.clipboard.writeText(this.exp); toast('Copied'); } catch (e) { const t = $('#exp'); if (t) { t.select(); toast('Press copy on your keyboard'); } } break; }
      case 'import': { let c; try { c = JSON.parse(($('#imp') || {}).value); } catch (e) { toast('That is not valid backup text.'); return; } const j = await this.call('import', { config: c }, 'Restored'); if (j.ok) { await this.cfgRefresh(); this.body(); } break; }
    }
  },
  /* read the form fields back into the working copies */
  syncBd() { const g = id => $('#' + id); if (g('bd-name')) { this.bd.name = AV('bd-name'); this.bd.desc = AV('bd-desc'); this.bd.color = AV('bd-color'); } },
  syncPr() { const g = id => $('#' + id); if (!g('pr-name')) return; const p = this.pr; p.name = AV('pr-name'); p.bg = AV('pr-bg'); p.c1 = AV('pr-c1'); p.c2 = AV('pr-c2'); p.c3 = AV('pr-c3'); p.board = AV('pr-board'); p.logo = g('pr-nologo').checked ? '' : AV('pr-logo'); },
  syncBo() { if ($('#bo-name')) { this.bo.name = AV('bo-name'); this.bo.light = AV('bo-light'); this.bo.dark = AV('bo-dark'); } },
  live(kind) {
    if (kind === 'bd') { this.syncBd(); const p = $('#bdprev'); if (p) p.innerHTML = this.bdPrev(); }
    else if (kind === 'pr') { this.syncPr(); const p = $('#prprev'); if (p) p.innerHTML = this.prevHTML(); }
    else if (kind === 'bo') { this.syncBo(); const p = $('#boprev'); if (p) { const ok = h => /^#[0-9a-f]{6}$/i.test(h) ? h : '#888888'; p.innerHTML = '<i style="background:' + ok(this.bo.light) + '"></i><i style="background:' + ok(this.bo.dark) + '"></i><i style="background:' + ok(this.bo.dark) + '"></i><i style="background:' + ok(this.bo.light) + '"></i>'; } }
  }
};
Acts.adm = (el, e) => { if (el.tagName === 'A' && e) e.preventDefault(); if (curRoute === ADMIN_ROUTE) Adm.act(el); };
document.addEventListener('input', e => {
  const t = e.target; if (curRoute !== ADMIN_ROUTE || !t.classList) return;
  if (t.classList.contains('admc')) { const x = $('#' + t.dataset.for); if (x) { x.value = t.value; x.dispatchEvent(new Event('input', { bubbles: true })); } return; }
  if (t.classList.contains('admx')) { const c = $('.admc[data-for="' + t.id + '"]'); if (c && /^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; }
  if (t.dataset && t.dataset.sk) { Adm.setDirty(t); return; }
  const l = t.dataset && t.dataset.live; if (!l) return;
  if (l === 'sq') { Adm.sq = t.value; clearTimeout(Adm._t); Adm._t = setTimeout(() => { const b = $('#admbody'); if (b) { b.innerHTML = Adm.settingsHTML(); Adm.barPaint(); const i = $('#sq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } }, 200); return; }
  if (l === 'uq' || l === 'usort' || l === 'uonly') { Adm.q = AV('uq'); Adm.sort = $('#usort').value; Adm.only = $('#uonly').value; clearTimeout(Adm._t); Adm._t = setTimeout(() => Adm.loadUsers(), 220); return; }
  Adm.live(l);
});
document.addEventListener('change', async e => {
  const t = e.target; if (curRoute !== ADMIN_ROUTE || t.type !== 'file' || !t.files || !t.files[0]) return;
  if (t.dataset.logoFile) { try { let d = await imgToPng(t.files[0], 1040, 260); if (d.length > 380000) d = await imgToPng(t.files[0], 700, 180); if (d.length > 380000) { toast('That logo is too detailed. Try a simpler or smaller image.'); return; } Adm.logoData = d; Adm.body(); } catch (x) { toast('That file could not be read as an image.'); } return; }
  if (t.dataset.pk) { try { Adm.ps.name = AV('ps-name') || Adm.ps.name; Adm.ps.imgs[t.dataset.pk] = await fileToPng(t.files[0], 128); Adm.body(); } catch (x) { toast('That file could not be read as an image.'); } return; }
  if (t.dataset.bulk) {
    Adm.ps.name = AV('ps-name') || Adm.ps.name; let hit = 0;
    for (const f of t.files) {
      const stem = f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[\s_-]+/g, ''); let k = null, m;
      if ((m = /^([wb])([kqrbnp])$/.exec(stem))) k = m[1] + m[2].toUpperCase(); else if ((m = /^(white|black)(king|queen|rook|bishop|knight|pawn)$/.exec(stem))) k = m[1][0] + PWORD[m[2]];
      if (!k) continue; try { Adm.ps.imgs[k] = await fileToPng(f, 128); hit++; } catch (x) { }
    }
    toast(hit ? hit + ' of ' + t.files.length + ' files matched' : 'No file names matched. Use wK.png, bP.png \u2026'); Adm.body();
  }
});
