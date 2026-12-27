'use strict';
/* ===== More menu and its pages: Local 1v1, Watch, Profile, Theme, Options ===== */
const back = '<a class="back" href="#more">\u2039 More</a>';
const ICON = {
  local: '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M3 20c0-2.5 2-4 5-4M21 4c0 2.5-2 4-5 4"/></svg>',
  watch: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  analysis: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
  me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s-.5-2 1-2H17a4 4 0 004-4c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>',
  options: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>'
};
const More = {
  render() {
    const sec = (title, items) => '<section class="msec"><h2>' + title + '</h2><div class="mlist">' + items.map(i => '<a class="mitem" href="#' + i[0] + '">' + ICON[i[0]] + '<div><b>' + i[1] + '</b><span>' + i[2] + '</span></div><i aria-hidden="true">\u203a</i></a>').join('') + '</div></section>';
    $('#main').innerHTML = '<div class="page narrow"><h1>More</h1>' +
      sec('Play', [['local', 'Local 1v1', 'Two players, one device']]) +
      sec('Watch', [['watch', 'Watch a game', 'Follow a player live, watch bots, or replay your games']]) +
      sec('Tools', [['analysis', 'Analysis board', 'Explore moves, import a PGN, run a game review']]) +
      sec('You', [['me', 'Profile', 'Your ID, results and previous games'], ['theme', 'Theme', 'Colours, board and piece images'], ['options', 'Options', 'Sound and move hints']]) + '</div>';
  }
};

const Local = {
  render() {
    const sel = [['0', 'No clock'], ['1', '3 min'], ['2', '5 min'], ['3', '10 min'], ['4', '15 | 10']];
    $('#main').innerHTML = '<div class="page narrow">' + subHead('Local 1v1', 'play') + '<div class="card"><p class="mut">Play against someone next to you, on this device. White moves first.</p>' +
      '<label class="lbl" for="ltc">Clock</label><select id="ltc" class="inp">' + sel.map(s => '<option value="' + s[0] + '"' + (+s[0] === Play.local.tc ? ' selected' : '') + '>' + s[1] + '</option>').join('') + '</select>' +
      '<label class="chk"><input type="checkbox" id="lflip" ' + (Play.local.flip ? 'checked' : '') + '> Turn the board after every move</label>' +
      '<button class="btn primary big" data-act="startLocal">Start game</button></div></div>';
  }
};
Acts.startLocal = () => { Play.local.tc = +$('#ltc').value; Play.local.flip = $('#lflip').checked; Play.startLocal(); };

const Watch = {
  found: null, gid: '',
  foundHTML() {
    const f = this.found; if (!f) return '';
    if (!f.list.length) return '<p class="mut" style="margin-top:10px">ID ' + esc(f.id) + ' has no finished games yet.</p>';
    return '<div class="glist" style="margin-top:10px">' + f.list.map((g, i) => '<div class="grow"><div><b>' + esc(g.w) + '</b> vs <b>' + esc(g.b) + '</b><span class="mut"> \u00b7 ' + esc(g.res === '*' ? 'unfinished' : g.res) + ' \u00b7 ' + esc(g.why || '') + ' \u00b7 ' + new Date(g.at).toLocaleDateString() + '</span></div><button class="btn sm primary" data-act="replayFound" data-i="' + i + '">Watch</button></div>').join('') + '</div>';
  },
  render() {
    Social.init();
    const rows = HISTORY.filter(g => g.why !== 'aborted').slice(0, 6).map(g => Profile.row(g, true)).join('');
    $('#main').innerHTML = '<div class="page narrow">' + subHead('Watch', 'home') + '' +
      '<div class="card"><h3>Watch a player live</h3><p class="mut">Enter a username or player ID. If they are in a game right now, you can follow it move by move.</p><div class="cform"><input id="wid" class="inp idin" maxlength="26" placeholder="username" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"><button class="btn primary" data-act="watchId">Watch</button></div></div>' +
      '<div class="card"><h3>Find a player\u2019s games</h3><p class="mut">Enter a username or player ID to see their finished games and watch them back.</p><div class="cform"><input id="gid" class="inp idin" maxlength="26" placeholder="username" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" value="' + esc(Watch.gid || '') + '"><button class="btn primary" data-act="findGames">Search</button></div>' + Watch.foundHTML() + '</div>' +
      '<div class="card"><h3>Bot arena</h3><p class="mut">Two computer players play each other. Both are marked .</p><button class="btn" data-act="arena">Watch a bot game</button></div>' +
      '<div class="card"><div class="rowb"><h3>Replay your games</h3><a class="lnk" href="#me">All games</a></div>' + (rows || '<p class="mut">Finished games show up here so you can watch them back.</p>') + '</div></div>';
  }
};
Acts.findGames = async () => {
  Watch.gid = $('#gid').value; if (!Social.ready) { toast(window.claude ? 'Needs the page opened from its own link while signed in.' : 'Not connected to the game server yet.'); return; }
  const r = await Social.playerGames(Watch.gid); if (!r) return; Watch.found = r; if (curRoute === 'watch') Watch.render();
};
Acts.replayFound = el => { const g = Watch.found.list[+el.dataset.i]; Analysis.loadRecord(g); Analysis.autostart = true; location.hash = 'analysis'; };
Acts.watchId = () => Social.watchPlayer($('#wid').value);
Acts.arena = () => Play.startArena();
Acts.replay = el => { Analysis.loadRecord(HISTORY[+el.dataset.i]); Analysis.autostart = true; location.hash = 'analysis'; };
Acts.greview = el => { Analysis.loadRecord(HISTORY[+el.dataset.i]); Analysis.openSheetOnLoad = true; location.hash = 'analysis'; };
Acts.gdel = el => { HISTORY.splice(+el.dataset.i, 1); saveHistory(); Profile.renderList(); };

const Profile = {
  q: '', f: 'all', k: 'all',
  info(g) {
    const me = g.my === 'w' ? 'w' : 'b', solo = g.kind === 'free';
    const res = solo ? (g.res === '1/2-1/2' ? 'draw' : g.res === '1-0' ? 'white' : 'black') : (g.res === '1/2-1/2' ? 'draw' : (g.res === '1-0') === (me === 'w') ? 'win' : 'loss');
    return { res, opp: solo ? 'White vs Black' : (me === 'w' ? g.b : g.w), bot: !solo && (me === 'w' ? g.bbot : g.wbot) };
  },
  row(g, compact) {
    const i = HISTORY.indexOf(g), x = this.info(g), kind = ({ bot: 'Online', friend: 'Friend', computer: 'Computer', free: 'Local' })[g.kind] || 'Game';
    const label = ({ win: 'Win', loss: 'Loss', draw: 'Draw', white: '1-0', black: '0-1' })[x.res];
    return '<div class="lrow"><span class="pill ' + (x.res === 'white' || x.res === 'black' ? 'draw' : x.res) + '">' + label + '</span><div class="gi"><b>' + esc(x.opp) + '</b>' + (x.bot ? ' ' : '') + '<span class="mut">' + kind + ' \u00b7 ' + esc(tcLabel(g.tc)) + ' \u00b7 ' + g.moves.length + ' moves \u00b7 ' + ago(g.at) + '</span></div>' +
      '<div class="gacts"><button class="btn sm primary" data-act="replay" data-i="' + i + '">Watch</button>' + (compact ? '' : '<button class="btn sm" data-act="greview" data-i="' + i + '">Review</button><button class="btn sm ghost" data-act="gdel" data-i="' + i + '" aria-label="Delete game">\u2715</button>') + '</div></div>';
  },
  filtered() {
    const q = this.q.trim().toLowerCase();
    return HISTORY.filter(g => {
      if (g.why === 'aborted') return false; const x = this.info(g);
      if (this.f !== 'all' && x.res !== this.f) return false;
      if (this.k !== 'all' && g.kind !== this.k) return false;
      if (q && !(x.opp.toLowerCase().includes(q) || (g.w + ' ' + g.b).toLowerCase().includes(q))) return false;
      return true;
    });
  },
  renderList() {
    const l = $('#glist'); if (!l) return; const rows = this.filtered();
    l.innerHTML = rows.length ? rows.map(g => this.row(g)).join('') : '<p class="mut pad">' + (HISTORY.length ? 'No games match those filters.' : 'No finished games yet. Play one and it will be saved here.') + '</p>';
    const c = $('#gcount'); if (c) c.textContent = rows.length;
  },
  render() {
    const st = P.stats, tot = st.w + st.l + st.d, chip = (grp, v, l, cur) => '<button class="fchip' + (cur === v ? ' on' : '') + '" data-act="gfilter" data-g="' + grp + '" data-v="' + v + '">' + l + '</button>';
    const m = Acc.me, joined = new Date(m ? m.created : P.joined).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    const accountCards = m
      ? '<div class="card"><div class="rowb"><h3>Your username</h3><span class="mut">Account</span></div><div class="myid un" id="myid">' + esc(m.u) + '</div><div class="gacts"><button class="btn" data-act="accopy">Copy</button></div><p class="note">Friends can search, watch or send a game request to you with this username.</p></div>' +
        '<div class="card"><h3>Edit profile</h3><label class="lbl" for="acname">Display name</label><div class="cform"><input id="acname" class="inp" maxlength="' + CFG.v('nameMax', 24) + '" value="' + esc(m.name) + '" autocomplete="off"><button class="btn primary" data-act="acsave">Save</button></div>' +
        '<label class="lbl">Profile picture</label><div class="gacts"><button class="btn" data-act="acpic">' + (m.img ? 'Change picture' : 'Upload picture') + '</button>' + (m.img ? '<button class="btn ghost" data-act="acpicrm">Remove</button>' : '') + '</div><input id="acfile" type="file" accept="image/*" hidden></div>' +
        '<div class="card"><div class="gacts"><button class="btn danger" data-act="aulogout">Log out</button></div></div>'
      : '<div class="card"><div class="rowb"><h3>Your player ID</h3><span class="mut">' + (Social.ready ? 'Registered' : 'Not connected') + '</span></div><div class="myid" id="myid">' + esc(P.id) + '</div>' +
        '<div class="gacts"><button class="btn" data-act="copyId2">Copy</button><button class="btn" data-act="newId">Generate a new ID</button></div><p class="note">A new ID replaces the old one straight away. Anyone who had your old number can no longer challenge you with it.</p></div>' +
        '<div class="card"><h3>Account</h3><p class="mut">Create an account to get a username that friends can search, watch or challenge, plus your own display name and picture.</p>' + (Acc.site ? '<div class="gacts"><a class="btn primary" href="#login" data-act="aulink" data-m="signup">Create account</a><a class="btn" href="#login" data-act="aulink" data-m="login">Log in</a></div>' : '<p class="note">Accounts work on the playchess website, not inside the Claude preview.</p>') + '</div>';
    $('#main').innerHTML = '<div class="page narrow">' + subHead('Profile', 'more') + '<div class="phead">' + Acc.avatarHTML('xl') + '<div><h1>' + esc(P.name) + (Acc.me ? badgesHTML(Acc.me.u, 8) : '') + '</h1><p class="mut">' + (m ? '@' + esc(m.u) + ' \u00b7 ' : '') + 'Joined ' + joined + '</p></div></div>' +
      accountCards + (m && (m.admin || m.mod) ? '<div class="card"><div class="rowb"><h3>Staff</h3><span class="mut">' + (m.admin ? 'Admin' : 'Moderator') + '</span></div><a class="btn primary" href="#' + ADMIN_ROUTE + '">Open staff console</a></div>' : '') + (ratingsOn() ? '<div class="card"><h3>Ratings</h3>' + ratingTiles() + '<p class="note">Only rated games change these. Games against the computer, local games and unrated games never do.</p></div>' : '<div class="card"><h3>Ratings</h3><p class="mut">Guests have no rating. Create an account and you start at 100 in Bullet, Blitz and Rapid.</p></div>') +
      '<div class="rec"><div class="w"><b>' + st.w + '</b><span>Wins</span></div><div class="d"><b>' + st.d + '</b><span>Draws</span></div><div class="l"><b>' + st.l + '</b><span>Losses</span></div><div><b>' + tot + '</b><span>Games</span></div></div>' +
      '<div class="card"><div class="rowb"><h3>Previous games</h3><span class="chip" id="gcount">0</span></div>' +
      '<input id="gsearch" class="inp" placeholder="Search by name or ID" value="' + esc(this.q) + '" autocomplete="off">' +
      '<div class="chips">' + [['all', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['draw', 'Draws']].map(x => chip('f', x[0], x[1], this.f)).join('') + '</div>' +
      '<div class="chips">' + [['all', 'Any type'], ['bot', 'Online'], ['friend', 'Friend'], ['computer', 'Computer'], ['free', 'Local']].map(x => chip('k', x[0], x[1], this.k)).join('') + '</div>' +
      '<div id="glist"></div></div></div>';
    this.renderList();
  }
};
Acts.gfilter = el => { Profile[el.dataset.g] = el.dataset.v; $$('.fchip[data-g="' + el.dataset.g + '"]').forEach(b => b.classList.toggle('on', b === el)); Profile.renderList(); };
document.addEventListener('input', e => { if (e.target.id === 'gsearch') { Profile.q = e.target.value; Profile.renderList(); } });
Acts.copyId2 = () => { try { navigator.clipboard.writeText(P.id).then(() => toast('ID copied'), () => toast('Select the number and copy it')); } catch (e) { toast('Select the number and copy it'); } };
Acts.newId = () => openModal({
  title: 'Generate a new ID?', body: '<p>Your current ID (' + esc(P.id) + ') stops working. Your games and settings stay on this device.</p>', actions: [{ label: 'Cancel' }, {
    label: 'Generate', cls: 'primary', fn: () => { Social.regenerate().then(id => { toast('Your new ID is ' + id); if (curRoute === 'me') Profile.render(); }).catch(() => toast('Could not generate a new ID. Try again.')); }
  }]
});

/* ----- theme ----- */
const PIECE_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
function fileToPng(file, size) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
      const r = Math.min(size / img.width, size / img.height), w = img.width * r, h = img.height * r;
      x.drawImage(img, (size - w) / 2, (size - h) / 2, w, h); URL.revokeObjectURL(url); res(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); }; img.src = url;
  });
}
const BOARDS = [['violet', 'Violet', '#e5daef', '#9a6dbf'], ['green', 'Green', '#eeeed2', '#769656'], ['walnut', 'Walnut', '#ecd8b5', '#a87a51'], ['slate', 'Slate', '#dde3e8', '#7b92a5'], ['moss', 'Moss', '#e4ead0', '#6b8f58'], ['rose', 'Rose', '#f2dfe2', '#b97383'], ['ink', 'Ink', '#c9cfd8', '#424e61'], ['ice', 'Ice', '#eef2f8', '#9db2cf']];
const TTABS = [['presets', 'Presets'], ['board', 'Board'], ['pieces', 'Pieces'], ['background', 'Background'], ['logo', 'Logo'], ['buttons', 'Buttons']];
function activePreset() {
  const C = S.colors;
  for (const k of Object.keys(PRESETS)) { const p = PRESETS[k]; if (p.bg === C.bg && p.c1 === C.c1 && p.c2 === C.c2 && p.c3 === C.c3 && p.board === S.board && (p.logo || '') === (S.logo || '')) return k; }
  return 'custom';
}
const Theme = {
  tab: 'presets',
  colorRow(k, label, val, ph) {
    return '<div class="hexrow"><label for="hx_' + k + '">' + label + '</label><input type="color" class="colin" data-k="' + k + '" value="' + esc(val || '#9b4fc8') + '" aria-label="' + label + ' colour"><input id="hx_' + k + '" class="inp hexin" data-k="' + k + '" value="' + esc(val || '') + '" placeholder="' + (ph || '') + '" maxlength="7" autocomplete="off" spellcheck="false"></div>';
  },
  chips(key, list, cur) { return '<div class="chips">' + list.map(c => '<button class="cchip' + (cur && c.toLowerCase() === cur.toLowerCase() ? ' on' : '') + '" style="background:' + c + '" data-act="setcol" data-k="' + key + '" data-v="' + c + '" aria-label="' + c + '"></button>').join('') + '</div>'; },
  body() {
    const T = S.colors, tab = this.tab, ap = activePreset();
    if (tab === 'presets') return '<div class="swatches">' + Object.keys(PRESETS).map(k => { const p = PRESETS[k], bd = BOARDS.find(x => x[0] === p.board) || BOARDS[0]; return '<button class="sw' + (ap === k ? ' on' : '') + '" data-act="preset" data-k="' + k + '"><span class="chipbar"><i style="background:' + p.bg + '"></i><i style="background:' + p.c2 + '"></i><i style="background:' + p.c3 + '"></i><i style="background:' + bd[2] + '"></i><i style="background:' + bd[3] + '"></i></span><b>' + p.name + '</b></button>'; }).join('') + '</div>' + (S.preset === 'glass' ? '<div class="card"><div class="rowb"><div><b>Liquid glass effect (experimental)</b><p class="mut" style="margin:2px 0 0">' + (GlassFX.failed ? 'Could not load here, so the simple glass look is used.' : GlassFX.active ? 'On. Panels bend the light behind them. If the page looks wrong, turn it off.' : 'Off. The glass look already works without it. This adds real light bending with a WebGL library, which can be slow or fail on some phones, iPhone Safari especially.') + '</p></div><button class="btn ' + (P.glassfx === true ? 'primary' : '') + '" data-act="glassfx">' + (P.glassfx === true ? 'On' : 'Off') + '</button></div></div>' : '') + '<p class="note">A preset sets the app colours, the board and the logo colour together. Change any of them afterwards in the other tabs.</p>';
    if (tab === 'board') return '<div class="bsw">' + BOARDS.map(b => '<button class="bs' + (S.board === b[0] ? ' on' : '') + '" data-act="board" data-v="' + b[0] + '" aria-label="' + b[1] + ' board"><span class="mini"><i style="background:' + b[2] + '"></i><i style="background:' + b[3] + '"></i><i style="background:' + b[3] + '"></i><i style="background:' + b[2] + '"></i></span>' + b[1] + '</button>').join('') + '</div>';
    if (tab === 'pieces') {
      let slots = '';
      if (S.pieces === 'custom') for (const c of ['w', 'b']) for (const t of ['K', 'Q', 'R', 'B', 'N', 'P']) {
        const k = c + t, has = PIMGS[k] && /^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(PIMGS[k]);
        slots += '<div class="slot"><div class="thumb' + (c === 'b' ? ' dk' : '') + '"' + (has ? ' style="background-image:url(' + PIMGS[k] + ')"' : '') + '>' + (has ? '' : '<span class="pc ' + c + '" style="position:static">' + GLYPH[t] + '\uFE0E</span>') + '</div><span class="sn">' + (c === 'w' ? 'White ' : 'Black ') + PIECE_NAMES[t] + '</span>' +
          '<div class="gacts"><label class="btn sm">Upload<input type="file" accept="image/*" data-k="' + k + '" hidden></label>' + (has ? '<button class="btn sm ghost" data-act="pclear" data-k="' + k + '" aria-label="Remove image">\u2715</button>' : '') + '</div></div>';
      }
      return '<div class="seg wrap">' + [['flat', 'Default'], ['disc', 'Discs'], ['custom', 'My images']].map(p => '<button class="' + (S.pieces === p[0] ? 'on' : '') + '" data-act="pieces" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + CFG.psets.map(p => '<button class="' + (S.pieces === p.id ? 'on' : '') + '" data-act="pieces" data-v="' + esc(p.id) + '"><img class="spv" alt="" src="' + esc(p.prev) + '">' + esc(p.name) + '</button>').join('') + '</div>' +
        (S.pieces === 'custom' ? '<p class="mut">Upload a different image for each piece. A piece without an image shows a simple placeholder. Images stay on this device.</p><div class="slots">' + slots + '</div><button class="btn" data-act="pclearall">Remove all images</button>' : '');
    }
    if (tab === 'background') return '<p class="mut">Pick a colour or type a hex code such as #2a2b25.</p>' + this.colorRow('bg', 'Background', T.bg) + this.colorRow('c2', 'Panels', T.c2) + this.colorRow('c1', 'Tab bar and inputs', T.c1);
    if (tab === 'logo') return '<div class="logoprev"><img data-logo src="' + esc(ASSET.logoLong) + '" alt="playchess logo"></div><p class="mut">Only the purple parts of the logo change colour.</p>' + this.colorRow('logo', 'Logo colour', S.logo, 'original') +
      this.chips('logo', ['#8149af', '#81b64c', '#4f8cff', '#c2587a', '#c28a4f', '#e8a33d', '#d9534f', '#111111', '#f2f2f2'], S.logo) +
      '<div class="gacts"><button class="btn sm" data-act="logomatch">Same as buttons</button><button class="btn sm" data-act="logoreset">Original colour</button></div>';
    if (tab === 'buttons') return '<div class="btnprev"><button class="btn primary">Play</button><button class="btn">Cancel</button></div>' + this.colorRow('c3', 'Button colour', T.c3) +
      this.chips('c3', ['#8149af', '#81b64c', '#4f8cff', '#c2587a', '#b9854f', '#e8a33d', '#d9534f', '#2fb5a6', '#b8b8b8'], T.c3);
    return '';
  },
  render() {
    $('#main').innerHTML = '<div class="page theme">' + subHead('Theme', 'more') + '<div class="card tpv"><div id="tprev" class="oprev"></div></div>' +
      '<div class="thtabs" role="tablist">' + TTABS.map(t => '<button role="tab" class="' + (this.tab === t[0] ? 'on' : '') + '" data-act="ttab" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
      '<div class="card thbody" id="thbody">' + this.body() + '</div></div>';
    this.preview();
  },
  refreshBody() { const h = $('#thbody'); if (h) h.innerHTML = this.body(); const t = $('.thtabs'); if (t) $$('button', t).forEach(b => b.classList.toggle('on', b.dataset.v === this.tab)); },
  preview() { const h = $('#tprev'); if (!h) return; h.innerHTML = '<div id="pvb"></div>'; const b = new Board($('#pvb')); b.set({ pos: fromFEN('r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 6'), last: { f: nameSq('d2'), t: nameSq('d3') } }); }
};
Acts.ttab = el => { Theme.tab = el.dataset.v; Theme.refreshBody(); };
Acts.setcol = el => { const k = el.dataset.k, v = el.dataset.v; if (k === 'logo') S.logo = v; else { S.colors[k] = v; } saveS(); Theme.refreshBody(); };
Acts.preset = el => { const p = PRESETS[el.dataset.k]; S.preset = el.dataset.k; S.colors = { bg: p.bg, c1: p.c1, c2: p.c2, c3: p.c3 }; S.board = p.board; S.logo = p.logo || ''; saveS(); Theme.render(); };
Acts.logomatch = () => { S.logo = S.colors.c3; saveS(); Theme.refreshBody(); };
Acts.logoreset = () => { S.logo = ''; saveS(); Theme.refreshBody(); };
Acts.board = el => { S.board = el.dataset.v; saveS(); Theme.refreshBody(); };
Acts.pieces = async el => { const v = el.dataset.v; if (/^s_/.test(v)) { if (!(await CFG.ensureSet(v))) { toast('Could not load that piece set.'); return; } } S.pieces = v; saveS(); Theme.refreshBody(); Theme.preview(); };
Acts.pclear = el => { delete PIMGS[el.dataset.k]; savePimgs(); Theme.render(); };
Acts.pclearall = () => { PIMGS = {}; savePimgs(); if (S.pieces === 'custom') { S.pieces = 'flat'; saveS(); } Theme.render(); };
document.addEventListener('input', e => {
  const t = e.target; if (!t.classList || !t.dataset || !t.dataset.k) return;
  if (t.classList.contains('hexin') || t.classList.contains('colin')) {
    const rgb = parseHex(t.value); if (!rgb) { t.classList.toggle('bad', t.classList.contains('hexin')); return; }
    t.classList.remove('bad'); const hex = toHex(rgb); if (t.dataset.k === 'logo') S.logo = hex; else { S.colors[t.dataset.k] = hex; S.preset = 'custom'; } saveS(); if (Theme.tab === 'presets') {}
    const other = t.classList.contains('hexin') ? $('.colin[data-k="' + t.dataset.k + '"]') : $('.hexin[data-k="' + t.dataset.k + '"]'); if (other) other.value = hex;
    $$('.cchip.on').forEach(b => b.classList.remove('on'));
  }
});
document.addEventListener('change', async e => {
  const t = e.target; if (t.type !== 'file' || !t.dataset.k || !t.files || !t.files[0]) return;
  const k = t.dataset.k; if (!/^[wb][KQRBNP]$/.test(k)) return;
  try { PIMGS[k] = await fileToPng(t.files[0], 192); savePimgs(); S.pieces = 'custom'; saveS(); Theme.render(); }
  catch (x) { toast('That file could not be read as an image.'); }
});

/* ----- options ----- */
const Options = {
  render() {
    const chk = (id, v, l) => '<label class="chk"><input type="checkbox" id="' + id + '" ' + (v ? 'checked' : '') + '> ' + l + '</label>';
    $('#main').innerHTML = '<div class="page narrow">' + subHead('Options', 'more') + '<div class="card">' + chk('osound', S.sound, 'Sound effects') + chk('olegal', S.legal, 'Show legal move dots') + '</div></div>';
  }
};
document.addEventListener('change', e => {
  const id = e.target.id, v = e.target.checked, map = { osound: 'sound', olegal: 'legal' };
  if (map[id]) { S[map[id]] = v; saveS(); if (id === 'osound' && v) Snd.ok(); }
});
Acts.resetData = () => openModal({
  title: 'Reset all data?', body: '<p>This clears your results, game history, theme and settings on this device.</p>', actions: [{ label: 'Cancel' }, {
    label: 'Reset', cls: 'danger', fn: () => {
      for (const k of ['profile', 'games', 'opts', 'cur', 'pimgs']) { try { localStorage.removeItem('gh:' + k); } catch (e) { } delete mem[k]; }
      location.reload();
    }
  }]
});
