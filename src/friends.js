'use strict';
/* ===== Player IDs and challenges. No friends list is kept; you challenge people by their ID. ===== */
const Social = {
  ready: false, busy: false, offline: false, net: null, id: null,
  chs: [], outgoing: null, subs: [], hb: null, consumed: new Set(), notified: new Set(), outTimer: null,
  async init() {
    if (this.ready || this.busy) return; this.busy = true;
    const net = await getNet();
    if (!net) { this.busy = false; this.offline = true; this.refreshUI(); return; }
    try {
      this.net = net; const db = net.db;
      const mine = await db.doc('ids/' + net.uid).get();
      let id;
      if (mine.exists) id = mine.data().id; else id = await this.claimId(P.id);
      this.useId(id);
      await db.doc('users/' + id).set({ uid: net.uid, name: P.name, seen: Date.now(), playing: null });
      this.ready = true; this.busy = false; this.offline = false;
      this.subscribe(); this.refreshUI();
      if (!this.hb) {
        this.hb = setInterval(() => { if (this.id) db.doc('users/' + this.id).set({ uid: net.uid, name: P.name, seen: Date.now(), playing: this.playingCode || null }).catch(() => { }); }, net.remote ? 20000 : 90000);
        setInterval(() => this.renderIncoming(), 10000);
      }
    } catch (e) { this.busy = false; this.offline = true; this.refreshUI(); }
  },
  useId(id) { this.id = id; if (id !== P.id) { const wasDefault = !P.nameSet; P.id = id; if (wasDefault) P.name = id; saveP(); } },
  async claimId(preferred) {
    const db = this.net.db;
    for (let i = 0; i < 8; i++) {
      const id = i === 0 && preferred ? preferred : String(Math.floor(1e7 + Math.random() * 9e7));
      const ref = db.doc('users/' + id), lease = await ref.acquire({ holder: this.net.uid, ttlMs: 3000 });
      if (!lease.acquired) continue;
      const s = await ref.get();
      if (!s.exists || s.data().uid === this.net.uid) { await ref.set({ uid: this.net.uid, name: id, seen: Date.now(), playing: null }); await db.doc('ids/' + this.net.uid).set({ id }); return id; }
    }
    throw new Error('id');
  },
  /* Give this player a brand new ID. Works offline too (local only). */
  async regenerate() {
    const old = P.id;
    if (!this.ready) { P.id = String(Math.floor(1e7 + Math.random() * 9e7)); if (!P.nameSet) P.name = P.id; saveP(); return P.id; }
    const id = await this.claimId(null);
    for (const u of this.subs) u(); this.subs = []; this.chs = []; this.outgoing = null;
    this.useId(id); if (!P.nameSet) P.name = id; saveP();
    try { await this.net.db.doc('users/' + old).delete(); } catch (e) { }
    await this.net.db.doc('users/' + id).update({ name: P.name }).catch(() => { });
    this.subscribe(); this.renderIncoming();
    return id;
  },
  /* finished friend games are published under the player's ID so others can search and replay them */
  publishGame(s) {
    if (!this.ready || !s.code) return;
    const r = s.record(); delete r.fen;
    this.net.db.doc('users/' + this.id + '/games/' + s.code).set({ at: r.at, tc: r.tc || null, my: r.my, w: r.w, b: r.b, res: r.res, why: r.why || '', moves: r.moves, start: r.start || null }).catch(() => { });
  },
  async playerGames(idStr) {
    const u = await this.lookup(idStr, true); if (!u) return null;
    try {
      const s = await this.net.db.collection('users/' + u.id + '/games').get();
      const list = s.docs.map(d => Object.assign({ key: d.id }, d.data())).sort((a, b) => b.at - a.at).slice(0, 20);
      return { id: u.id, name: u.name, list };
    } catch (e) { toast('Could not load that player\u2019s games.'); return null; }
  },
  setPlaying(code) { this.playingCode = code || null; if (this.ready) this.net.db.doc('users/' + this.id).set({ uid: this.net.uid, name: P.name, seen: Date.now(), playing: code || null }).catch(() => { }); },
  subscribe() {
    const db = this.net.db, id = this.id, live = d => Date.now() - (d.at || 0) < 120000;
    this.subs.push(db.collection('challenges').where('to', '==', id).onSnapshot(s => {
      this.chs = s.docs.map(d => Object.assign({ key: d.id }, d.data())).filter(c => c.status === 'pending' && live(c) && c.fromCid !== CID);
      let fresh = false; for (const c of this.chs) { if (!this.notified.has(c.key + c.at)) { this.notified.add(c.key + c.at); fresh = true; } }
      if (fresh) Snd.start(); this.renderIncoming();
    }, () => { }));
    this.subs.push(db.collection('challenges').where('from', '==', id).onSnapshot(s => this.onOutgoing(s.docs.map(d => Object.assign({ key: d.id }, d.data()))), () => { }));
  },
  async onOutgoing(list) {
    list = list.filter(c => !c.fromCid || c.fromCid === CID);
    const pend = list.find(c => c.status === 'pending' && Date.now() - c.at < 120000);
    if (pend) { if (!this.outgoing || this.outgoing.key !== pend.key) { this.outgoing = pend; clearTimeout(this.outTimer); this.outTimer = setTimeout(() => this.cancelOutgoing(true), 100000); } }
    else if (this.outgoing) { this.outgoing = null; clearTimeout(this.outTimer); }
    for (const c of list) {
      if (this.consumed.has(c.key + c.at)) continue;
      if (c.status === 'accepted' && c.code) {
        this.consumed.add(c.key + c.at);
        try {
          const d = (await this.net.db.doc('games/' + c.code).get()).data();
          this.net.db.doc('challenges/' + c.key).delete().catch(() => { });
          if (d) { Play.rematchSent = null; Play.startFriend(c.code, d, this.net); }
        } catch (e) { toast('Could not start the game.'); }
      } else if (c.status === 'declined') {
        this.consumed.add(c.key + c.at); this.rematchDone(); toast('ID ' + c.to + ' declined your ' + (c.rematch ? 'rematch request.' : 'challenge.')); this.net.db.doc('challenges/' + c.key).delete().catch(() => { });
      }
    }
    this.refreshUI();
  },
  rematchDone() { if (Play.rematchSent) { Play.rematchSent = null; if (Play.sess && Play.sess.status.over && $('#panel')) Play.renderPanel(); if (Play.ovRender) Play.ovRender(); } },
  async lookup(idStr, allowSelf) {
    idStr = String(idStr || '').trim();
    if (!/^\d{8}$/.test(idStr)) { toast('Player IDs are 8 digits.'); return null; }
    if (idStr === this.id && !allowSelf) { toast('That is your own ID.'); return null; }
    try { const s = await this.net.db.doc('users/' + idStr).get(); if (!s.exists) { toast('No player found with ID ' + idStr + '.'); return null; } return Object.assign({ id: idStr }, s.data()); }
    catch (e) { toast('Could not look that ID up.'); return null; }
  },
  async challenge(idStr) {
    if (!this.ready) { toast(window.claude ? 'Challenges need the page opened from its own link while signed in.' : 'Not connected to the game server yet.'); return; }
    if (Play.sess && !Play.sess.status.over) { toast('Finish your current game first.'); return; }
    const u = await this.lookup(idStr, true); if (!u) return;
    const key = u.id + '_' + this.id;
    try {
      await this.net.db.doc('challenges/' + key).set({ from: this.id, fromUid: this.net.uid, fromCid: CID, fromName: P.name, cc: ccInfo(Play.tc), to: u.id, toUid: u.uid, tc: Play.tc, color: Play.fcol, status: 'pending', at: Date.now() });
      toast('Challenge sent to ' + u.id);
    } catch (e) { toast('Could not send the challenge. Both players need Contributor access to this page.', 4500); }
  },
  /* Rematch with the player you just played: sent as an ordinary request they can accept or decline. */
  async rematch(s) {
    if (!this.ready) { toast('Not connected to the game server.'); return false; }
    const opp = s.players[s.myColor === 'w' ? 'b' : 'w'];
    try {
      const q = await this.net.db.doc('ids/' + opp.uid).get();
      if (!q.exists) { toast('Could not find your opponent.'); return false; }
      const oid = q.data().id, key = oid + '_' + this.id;
      await this.net.db.doc('challenges/' + key).set({ from: this.id, fromUid: this.net.uid, fromCid: CID, fromName: P.name, cc: ccInfo(s.tc), to: oid, toUid: opp.uid, tc: s.tc, color: s.myColor === 'w' ? 'b' : 'w', rematch: true, status: 'pending', at: Date.now() });
      toast('Rematch request sent'); return true;
    } catch (e) { toast('Could not send the rematch request.'); return false; }
  },
  async cancelOutgoing(timeout) {
    const o = this.outgoing; if (!o) return; this.outgoing = null; clearTimeout(this.outTimer);
    try { await this.net.db.doc('challenges/' + o.key).delete(); } catch (e) { }
    if (timeout) toast('No answer. Request cancelled.'); this.rematchDone(); this.refreshUI();
  },
  async acceptChallenge(key) {
    const c = this.chs.find(x => x.key === key); if (!c) return;
    if (Play.sess && !Play.sess.status.over) { toast('Finish your current game first.'); return; }
    const color = c.color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : c.color, code = newCode();
    const d = { host: c.fromUid, hostCid: c.fromCid || null, hostName: c.fromName, hostCC: c.cc || null, hostColor: color, guest: this.net.uid, guestCid: CID, guestName: P.name, guestCC: ccInfo(c.tc), tc: c.tc, lobby: false, status: 'playing', moves: [], clock: c.tc ? { w: c.tc.base * 1000, b: c.tc.base * 1000 } : null, drawOffer: null, created: Date.now(), next: null };
    try {
      await this.net.db.doc('games/' + code).set(d);
      await this.net.db.doc('challenges/' + key).update({ status: 'accepted', code });
      this.chs = this.chs.filter(x => x.key !== key); this.renderIncoming();
      Play.startFriend(code, d, this.net);
    } catch (e) { toast('Could not start the game.'); }
  },
  async declineChallenge(key) { this.chs = this.chs.filter(x => x.key !== key); this.renderIncoming(); try { await this.net.db.doc('challenges/' + key).update({ status: 'declined' }); } catch (e) { } },
  /* watch whatever game a player is in right now */
  async watchPlayer(idStr) {
    if (!this.ready) { toast(window.claude ? 'Watching needs the page opened from its own link while signed in.' : 'Not connected to the game server yet.'); return; }
    const u = await this.lookup(idStr, true); if (!u) return;
    if (!u.playing) { toast('ID ' + u.id + ' is not in a game right now.'); return; }
    try {
      const d = (await this.net.db.doc('games/' + u.playing).get()).data();
      if (!d || d.status !== 'playing') { toast('ID ' + u.id + ' is not in a game right now.'); return; }
      Play.startWatch(u.playing, d);
    } catch (e) { toast('Could not open that game.'); }
  },
  refreshUI() { if (!Play.sess && $('#panel') && Play.tab === 'friend' && curRoute === 'friend') Play.renderPanel(); },
  renderIncoming() {
    const h = $('#incoming'); if (!h) return;
    h.innerHTML = this.chs.filter(c => Date.now() - c.at < 120000).map(c => {
      const side = c.color === 'r' ? 'random colours' : (c.color === 'w' ? 'plays White' : 'plays Black');
      return '<div class="inc"><div><b>ID ' + esc(c.from) + '</b> ' + (c.rematch ? 'wants a rematch' : 'challenges you') + '</div><span class="mut">' + esc(tcLabel(c.tc)) + ' \u00b7 ' + side + '</span><div class="gacts"><button class="btn primary sm" data-act="accCh" data-k="' + esc(c.key) + '">Accept</button><button class="btn sm" data-act="decCh" data-k="' + esc(c.key) + '">Decline</button></div></div>';
    }).join('');
  },
  panelHTML() {
    if (this.offline) return '<div class="card"><h3>Play a friend</h3><p class="mut">' + (window.claude ? 'Open this page from its own link while signed in (the preview inside a chat cannot reach the game database). Your friend needs the same link and Contributor access.' : 'Could not reach the game server' + (RemoteDB.err ? ' (' + esc(RemoteDB.err) + ')' : '') + '. If you just deployed, open /api/db on this site to check the setup.') + '</p><button class="btn" data-act="retryNet">Try again</button></div>';
    if (!this.ready) return '<div class="card center"><div class="spin"></div><p class="mut">Connecting\u2026</p></div>';
    let h = (this.net && this.net.store === 'memory' ? '<div class="card warn"><h3>One more step for online games</h3><p class="mut">This site has no database yet, so challenges and moves can go missing between devices. Fix it once in Vercel:</p><ol class="steps"><li>Open the project, then <b>Storage</b></li><li>Create an <b>Upstash Redis</b> database and connect it to this project</li><li>Redeploy</li></ol></div>' : '') + '<div class="card"><div class="rowb"><h3>Your player ID</h3><button class="btn sm" data-act="copyId">Copy</button></div><div class="myid" id="myid">' + esc(this.id) + '</div><p class="note">Give this number to a friend. Change it any time from Profile.</p></div>';
    if (this.outgoing) {
      h += '<div class="card center"><div class="spin"></div><h3>Waiting for ID ' + esc(this.outgoing.to) + '</h3><p class="mut">' + esc(tcLabel(this.outgoing.tc)) + ' \u00b7 they have a request on their screen.</p><button class="btn" data-act="cancelCh">Cancel</button></div>';
    } else {
      h += '<div class="card"><h3>Challenge a player</h3>' + Play.tcButtons(Play.tc, 'tc') + '<div class="seg sm">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(t => '<button class="' + (Play.fcol === t[0] ? 'on' : '') + '" data-act="fcol" data-v="' + t[0] + '">' + t[1] + '</button>').join('') +
        '</div><label class="lbl" for="chid">Their player ID</label><div class="cform"><input id="chid" class="inp code" inputmode="numeric" maxlength="8" placeholder="12345678" autocomplete="off" value="' + esc(Play.chidDraft || '') + '"><button class="btn primary" data-act="sendCh">Send</button></div>' +
        '<p class="note">They get a request on their screen. If they accept, the game starts straight away.</p></div>';
    }
    return h;
  }
};
Acts.retryNet = () => { Social.busy = false; Social.offline = false; Social.ready = false; Social.refreshUI(); Social.init(); };
Acts.copyId = () => { try { navigator.clipboard.writeText(Social.id).then(() => toast('ID copied'), () => toast('Select the number and copy it')); } catch (e) { toast('Select the number and copy it'); } };
Acts.sendCh = () => { const v = $('#chid').value; Play.chidDraft = v; Social.challenge(v); };
Acts.cancelCh = () => Social.cancelOutgoing();
Acts.accCh = el => Social.acceptChallenge(el.dataset.k);
Acts.decCh = el => Social.declineChallenge(el.dataset.k);
document.addEventListener('input', e => { if (e.target.classList && e.target.classList.contains('idin')) e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); if (e.target.id === 'chid') { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); Play.chidDraft = e.target.value; } });

/* ===== chess.com connection: prove you own the account, then your username and rating show in your games ===== */
const CC = {
  site: !window.claude, // the lookup runs on the website's /api; the Claude artifact has no such route
  async call(u, code) {
    let j = null; try { const r = await fetch('/api/chesscom?u=' + encodeURIComponent(u) + (code ? '&code=' + encodeURIComponent(code) : ''), { cache: 'no-store' }); j = await r.json(); } catch (e) { }
    return j || { ok: false, error: 'Could not reach the lookup service. Try again in a minute.' };
  },
  redraw() { if (curRoute === 'me') Profile.render(); },
  start(raw) {
    const user = String(raw || '').trim().toLowerCase().replace(/^.*chess\.com\/member\//, '').replace(/[\/?#].*$/, '');
    if (!/^[a-z0-9_-]{3,25}$/.test(user)) { toast('Enter your chess.com username.'); return; }
    const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = ''; for (let i = 0; i < 8; i++) c += a[Math.floor(Math.random() * a.length)];
    P.ccPending = { user, code: 'playchess-' + c }; saveP(); this.redraw();
  },
  async verify() {
    const p = P.ccPending; if (!p || this.busy) return; this.busy = true; toast('Checking your chess.com profile\u2026'); this.redraw();
    const j = await this.call(p.user, p.code); this.busy = false;
    if (!j.ok) { toast(j.error); this.redraw(); return; }
    if (!j.verified) { toast('The code is not in your chess.com Location yet. Save your profile, wait a minute and try again.'); this.redraw(); return; }
    P.cc = { user: j.username, avatar: j.avatar, ratings: j.ratings, verified: true, at: Date.now() }; P.ccPending = null; P.name = j.username; P.nameSet = true; saveP();
    if (Social.ready) Social.net.db.doc('users/' + Social.id).update({ name: P.name }).catch(() => { });
    toast('Verified. You are connected as ' + j.username + '.'); this.redraw();
  },
  async refresh(quiet) {
    if (!P.cc || !P.cc.verified) return; const j = await this.call(P.cc.user);
    if (j.ok) { P.cc.ratings = j.ratings; P.cc.at = Date.now(); saveP(); if (!quiet) toast('Ratings updated.'); } else if (!quiet) toast(j.error);
    this.redraw();
  },
  cancel() { P.ccPending = null; saveP(); this.redraw(); },
  disconnect() {
    P.cc = null; P.ccPending = null; P.nameSet = false; P.name = P.id; saveP();
    if (Social.ready) Social.net.db.doc('users/' + Social.id).update({ name: P.name }).catch(() => { });
    toast('Disconnected from chess.com.'); this.redraw();
  },
  card() {
    const h = t => '<div class="card"><div class="rowb"><h3>Chess.com</h3>' + (P.cc ? '<span class="ccv big" title="Verified">' + CC_BADGE + '</span>' : '') + '</div>' + t + '</div>';
    if (!this.site) return h('<p class="note">Connecting a chess.com account works on the website version of playchess, not inside the Claude preview.</p>');
    if (P.cc && P.cc.verified) {
      const r = P.cc.ratings || {}, box = (k, l) => '<div><b>' + (r[k] || '\u2013') + '</b><span>' + l + '</span></div>';
      return h('<div class="ccme"><b>' + esc(P.cc.user) + '</b><span class="mut">Verified chess.com account</span></div><div class="rec mini">' + box('bullet', 'Bullet') + box('blitz', 'Blitz') + box('rapid', 'Rapid') + '</div>' +
        '<p class="note">Your username and rating show next to your name in games. Playing here never changes your chess.com rating.</p><div class="gacts"><button class="btn" data-act="ccrefresh">Refresh ratings</button><button class="btn danger" data-act="ccdisc">Disconnect</button></div>');
    }
    if (P.ccPending) {
      const p = P.ccPending;
      return h('<p>To prove <b>' + esc(p.user) + '</b> is yours, add this code to your chess.com profile:</p><div class="myid cccode" id="cccode">' + esc(p.code) + '</div><button class="btn" data-act="cccopy">Copy code</button>' +
        '<ol class="steps"><li>On chess.com open <b>Settings</b>, then <b>Profile</b>.</li><li>Paste the code into the <b>Location</b> box and save.</li><li>Come back here and tap Verify. You can remove the code afterwards.</li></ol>' +
        '<div class="gacts"><button class="btn primary" data-act="ccverify"' + (this.busy ? ' disabled' : '') + '>' + (this.busy ? 'Checking\u2026' : 'Verify') + '</button><button class="btn ghost" data-act="cccancel">Cancel</button></div>');
    }
    return h('<p class="note">Link your chess.com account to show your username and rating in games and get a verified badge. You prove it is yours by putting a short code in your chess.com profile. We never ask for your chess.com password.</p><input id="ccuser" class="inp" placeholder="Your chess.com username" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn primary" data-act="ccstart">Connect</button>');
  }
};
Acts.ccstart = () => CC.start($('#ccuser') && $('#ccuser').value);
Acts.ccverify = () => CC.verify();
Acts.cccancel = () => CC.cancel();
Acts.ccrefresh = () => CC.refresh();
Acts.ccdisc = () => CC.disconnect();
Acts.cccopy = () => { const c = P.ccPending && P.ccPending.code; if (!c) return; (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(() => toast('Code copied'), () => { const el = $('#cccode'); if (el) { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } toast('Press and hold the code to copy it'); }); };
