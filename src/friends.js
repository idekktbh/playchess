'use strict';
/* ===== Player IDs, challenges and a friends list. ===== */
const Social = {
  ready: false, busy: false, offline: false, net: null, id: null,
  chs: [], outgoing: null, subs: [], hb: null, consumed: new Set(), notified: new Set(), outTimer: null,
  async init() {
    if (this.ready || this.busy) return; this.busy = true;
    const net = await getNet();
    if (!net) { this.busy = false; this.offline = true; this.refreshUI(); return; }
    try {
      this.net = net; const db = net.db;
      let id;
      if (Acc.tok) await Acc.ready;
      if (Acc.me) id = Acc.me.u; // an account's username replaces the numeric ID
      else { const mine = await db.doc('ids/' + net.uid).get(); if (mine.exists) id = mine.data().id; else id = await this.claimId(P.id); }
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
    this.subFriends();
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
    idStr = idStr.replace(/^@/, '').toLowerCase();
    if (!/^\d{8}$/.test(idStr) && !/^[a-z0-9_-]{3,25}$/.test(idStr)) { toast('Enter a username or an 8-digit ID.'); return null; }
    if (idStr === this.id && !allowSelf) { toast('That is your own username.'); return null; }
    try { const s = await this.net.db.doc('users/' + idStr).get(); if (!s.exists) { toast('No player found called ' + idStr + '.'); return null; } return Object.assign({ id: idStr }, s.data()); }
    catch (e) { toast('Could not look that ID up.'); return null; }
  },
  async challenge(idStr) {
    if (CFG.flags.friends === false) { toast('Friends and challenges are switched off for now.'); return; }
    if (!this.ready) { toast(window.claude ? 'Challenges need the page opened from its own link while signed in.' : 'Not connected to the game server yet.'); return; }
    if (Play.sess && !Play.sess.status.over) { toast('Finish your current game first.'); return; }
    if (!CFG.tcOpen(Play.tc)) return;
    const u = await this.lookup(idStr, true); if (!u) return;
    const key = u.id + '_' + this.id;
    try {
      await this.net.db.doc('challenges/' + key).set({ from: this.id, fromUid: this.net.uid, fromCid: CID, fromName: P.name, cc: ccInfo(Play.tc), rated: Play.isRated('friend'), to: u.id, toUid: u.uid, tc: Play.tc, color: Play.fcol, status: 'pending', at: Date.now() });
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
      await this.net.db.doc('challenges/' + key).set({ from: this.id, fromUid: this.net.uid, fromCid: CID, fromName: P.name, cc: ccInfo(s.tc), rated: !!s.rated && ratingsOn() && CFG.v('friendsRated', true), to: oid, toUid: opp.uid, tc: s.tc, color: s.myColor === 'w' ? 'b' : 'w', rematch: true, status: 'pending', at: Date.now() });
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
    const d = { host: c.fromUid, hostCid: c.fromCid || null, hostName: c.fromName, hostCC: c.cc || null, hostColor: color, guest: this.net.uid, guestCid: CID, guestName: P.name, guestCC: ccInfo(c.tc), tc: c.tc, rated: !!c.rated, lobby: false, status: 'playing', moves: [], clock: c.tc ? { w: c.tc.base * 1000, b: c.tc.base * 1000 } : null, drawOffer: null, created: Date.now(), next: null };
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
      return '<div class="inc"><div><b>ID ' + esc(c.from) + '</b> ' + (c.rematch ? 'wants a rematch' : 'challenges you') + '</div><span class="mut">' + esc(tcLabel(c.tc)) + ' \u00b7 ' + (c.rated ? 'Rated' : 'Unrated') + ' \u00b7 ' + side + '</span><div class="gacts"><button class="btn primary sm" data-act="accCh" data-k="' + esc(c.key) + '">Accept</button><button class="btn sm" data-act="decCh" data-k="' + esc(c.key) + '">Decline</button></div></div>';
    }).join('');
  },
  panelHTML() {
    if (this.offline) return '<div class="card"><h3>Play a friend</h3><p class="mut">' + (window.claude ? 'Open this page from its own link while signed in (the preview inside a chat cannot reach the game database). Your friend needs the same link and Contributor access.' : 'Could not reach the game server' + (RemoteDB.err ? ' (' + esc(RemoteDB.err) + ')' : '') + '. If you just deployed, open /api/db on this site to check the setup.') + '</p><button class="btn" data-act="retryNet">Try again</button></div>';
    if (!this.ready) return '<div class="card center"><div class="spin"></div><p class="mut">Connecting\u2026</p></div>';
    let h = (this.net && this.net.store === 'memory' ? '<div class="card warn"><h3>One more step for online games</h3><p class="mut">This site has no database yet, so challenges and moves can go missing between devices. Fix it once in Vercel:</p><ol class="steps"><li>Open the project, then <b>Storage</b></li><li>Create an <b>Upstash Redis</b> database and connect it to this project</li><li>Redeploy</li></ol></div>' : '') + '<div class="card"><div class="rowb"><h3>' + (Acc.me ? 'Your username' : 'Your player ID') + '</h3><button class="btn sm" data-act="copyId">Copy</button></div><div class="myid' + (Acc.me ? ' un' : '') + '" id="myid">' + esc(this.id) + '</div><p class="note">' + (Acc.me ? 'Friends can search, watch or challenge you with this username.' : 'Give this number to a friend, or <a class="lnk" href="#login">log in</a> to get a username. Change your ID any time from Profile.') + '</p></div>';
    if (this.outgoing) {
      h += '<div class="card center"><div class="spin"></div><h3>Waiting for ' + esc(this.outgoing.to) + '</h3><p class="mut">' + esc(tcLabel(this.outgoing.tc)) + ' \u00b7 they have a request on their screen.</p><button class="btn" data-act="cancelCh">Cancel</button></div>';
    } else {
      h += '<div class="card"><h3>Challenge a player</h3>' + Play.tcButtons(Play.tc, 'tc') + '<div class="seg sm">' + [['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(t => '<button class="' + (Play.fcol === t[0] ? 'on' : '') + '" data-act="fcol" data-v="' + t[0] + '">' + t[1] + '</button>').join('') +
        '</div>' + Play.ratedSeg('friend') + '<label class="lbl" for="chid">Their username or ID</label><div class="cform"><input id="chid" class="inp" maxlength="25" placeholder="username" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" value="' + esc(Play.chidDraft || '') + '"><button class="btn primary" data-act="sendCh">Send</button></div>' +
        '<p class="note">They get a request on their screen. If they accept, the game starts straight away.</p></div>' + this.friendsCard();
    }
    return h;
  }
};
/* ---------- friends: one document per pair in `frs`, keyed by the two names in order. pending -> accepted; either side can delete it. ---------- */
Object.assign(Social, {
  frA: [], frB: [], friends: [], frIn: [], frOut: [], finfo: {}, frNotified: new Set(), frTimer: null,
  frKey(x, y) { return x < y ? x + '_' + y : y + '_' + x; },
  subFriends() {
    const db = this.net.db, id = this.id; this.frA = []; this.frB = []; this.friends = []; this.frIn = []; this.frOut = [];
    const rows = s => s.docs.map(d => Object.assign({ key: d.id }, d.data()));
    this.subs.push(db.collection('frs').where('a', '==', id).onSnapshot(s => { this.frA = rows(s); this.frChanged(); }, () => { }));
    this.subs.push(db.collection('frs').where('b', '==', id).onSnapshot(s => { this.frB = rows(s); this.frChanged(); }, () => { }));
    if (!this.frTimer) this.frTimer = setInterval(() => { if (!document.hidden && (this.friends.length || this.frIn.length)) this.loadFinfo(); }, 15000);
  },
  frChanged() {
    const id = this.id, all = this.frA.concat(this.frB), other = x => x.a === id ? x.b : x.a;
    this.friends = all.filter(x => x.status === 'accepted').map(other).sort();
    this.frIn = all.filter(x => x.status === 'pending' && x.by !== id).map(x => Object.assign({ id: other(x) }, x));
    this.frOut = all.filter(x => x.status === 'pending' && x.by === id).map(x => Object.assign({ id: other(x) }, x));
    let fresh = false; for (const x of this.frIn) { const k = x.key + x.at; if (!this.frNotified.has(k)) { this.frNotified.add(k); fresh = true; } }
    if (fresh) { Snd.start(); toast('You have a new friend request.'); }
    this.renderFriends(); this.loadFinfo();
  },
  async loadFinfo() {
    const ids = Array.from(new Set(this.friends.concat(this.frIn.map(x => x.id), this.frOut.map(x => x.id))));
    await Promise.all(ids.map(async fid => {
      try { const s = await this.net.db.doc('users/' + fid).get(); if (s.exists) { const d = s.data(); this.finfo[fid] = { name: d.name || fid, seen: d.seen || 0, playing: d.playing || null }; } } catch (e) { }
    }));
    this.renderFriends();
  },
  isOnline(fid) { const f = this.finfo[fid]; return !!f && Date.now() - f.seen < (this.net && this.net.remote ? 55000 : 200000); },
  friendsCard() {
    return '<div class="card" id="frcard"><div class="rowb"><h3>Friends</h3><span class="chip" id="frcount">' + this.friends.length + '</span></div>' +
      '<div class="cform"><input id="fradd" class="inp idin" maxlength="25" placeholder="Add by username or ID" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" value="' + esc(Play.fradDraft || '') + '"><button class="btn primary" data-act="fradd">Add</button></div>' +
      '<div id="frbox">' + this.friendsHTML() + '</div></div>';
  },
  friendsHTML() {
    const nm = fid => (this.finfo[fid] && this.finfo[fid].name) || fid;
    let h = '';
    if (this.frIn.length) h += '<label class="lbl">Requests</label>' + this.frIn.map(x => '<div class="frow"><div class="fmain"><b>' + esc(nm(x.id)) + badgesHTML(x.id) + '</b><span class="mut">@' + esc(x.id) + ' wants to be friends</span></div><button class="btn primary sm" data-act="fracc" data-id="' + esc(x.id) + '">Accept</button><button class="btn sm" data-act="frdec" data-id="' + esc(x.id) + '">Decline</button></div>').join('');
    if (this.friends.length) h += '<label class="lbl">Your friends</label>' + this.friends.map(fid => {
      const on = this.isOnline(fid), f = this.finfo[fid], st = !on ? 'Offline' : f && f.playing ? 'In a game' : 'Online';
      return '<div class="frow"><span class="fdot' + (on ? ' on' : '') + '" aria-hidden="true"></span><div class="fmain"><b>' + esc(nm(fid)) + badgesHTML(fid) + '</b><span class="mut">@' + esc(fid) + ' \u00b7 ' + st + '</span></div><button class="btn primary sm" data-act="frch" data-id="' + esc(fid) + '">Challenge</button><button class="btn ghost sm" data-act="frrm" data-id="' + esc(fid) + '" aria-label="Remove ' + esc(fid) + '">Remove</button></div>';
    }).join('') + '<p class="note">Challenges use the time control and Rated setting above.</p>';
    else if (!this.frIn.length) h += '<p class="mut">No friends yet. Add someone by their username or ID.</p>';
    if (this.frOut.length) h += '<p class="note">Request sent to ' + this.frOut.map(x => esc(x.id)).join(', ') + '.</p>';
    return h;
  },
  renderFriends() { const b = $('#frbox'); if (b) b.innerHTML = this.friendsHTML(); const c = $('#frcount'); if (c) c.textContent = this.friends.length; this.paintFriendHints(); },
  /* the Friends item in the menu shows how many requests wait; the Home card shows the count */
  paintFriendHints() {
    const n = this.frIn.length, bd = $('#frbadge'); if (bd) { bd.hidden = !n; bd.textContent = n > 9 ? '9+' : n; }
    const h = $('#hfr'); if (h) h.innerHTML = this.homeCardInner();
  },
  homeCardInner() {
    const f = this.friends.length, r = this.frIn.length;
    return '<div class="rowb"><h3>Friends</h3><span class="chip">' + f + '</span></div><div class="hfrrow"><p class="hfrt">' + (r ? '<b>' + r + ' friend request' + (r > 1 ? 's' : '') + ' waiting.</b>' : f ? 'You have ' + f + ' friend' + (f > 1 ? 's' : '') + '. Challenge one to a game.' : 'Add a friend by username and play them.') + '</p><a class="btn primary" href="#friend">' + (r ? 'See requests' : f ? 'Open friends' : 'Add a friend') + '</a></div>';
  },
  async addFriend(idStr) {
    if (CFG.flags.friends === false) { toast('Friends are switched off for now.'); return false; }
    if (!this.ready) { toast(window.claude ? 'Friends need the page opened from its own link while signed in.' : 'Not connected to the game server yet.'); return false; }
    if (this.friends.length >= CFG.v('maxFriends', 100)) { toast('You can have up to ' + CFG.v('maxFriends', 100) + ' friends.'); return false; }
    const u = await this.lookup(idStr); if (!u) return false;
    if (this.friends.includes(u.id)) { toast('You are already friends with ' + u.id + '.'); return false; }
    if (this.frOut.some(x => x.id === u.id)) { toast('You already sent ' + u.id + ' a request.'); return false; }
    if (this.frIn.some(x => x.id === u.id)) { await this.acceptFriend(u.id); return true; }
    try { await this.net.db.doc('frs/' + this.frKey(this.id, u.id)).set({ a: this.id < u.id ? this.id : u.id, b: this.id < u.id ? u.id : this.id, by: this.id, status: 'pending', at: Date.now() }); toast('Friend request sent to ' + u.id); return true; }
    catch (e) { toast('Could not send the request.'); return false; }
  },
  async acceptFriend(fid) { try { await this.net.db.doc('frs/' + this.frKey(this.id, fid)).update({ status: 'accepted', at: Date.now() }); toast('You and ' + fid + ' are now friends.'); } catch (e) { toast('Could not accept the request.'); } },
  async dropFriend(fid) { try { await this.net.db.doc('frs/' + this.frKey(this.id, fid)).delete(); } catch (e) { toast('Could not update your friends.'); } }
});
Acts.fradd = async () => { const i = $('#fradd'); if (!i) return; if (await Social.addFriend(i.value)) { i.value = ''; Play.fradDraft = ''; } };
Acts.fracc = el => Social.acceptFriend(el.dataset.id);
Acts.frdec = el => Social.dropFriend(el.dataset.id);
Acts.frch = el => Social.challenge(el.dataset.id);
Acts.frrm = el => { const fid = el.dataset.id; openModal({ title: 'Remove ' + fid + '?', body: '<p>They disappear from your friends list and you from theirs. You can add each other again later.</p>', actions: [{ label: 'Cancel' }, { label: 'Remove', cls: 'primary', fn: () => Social.dropFriend(fid) }] }); };
document.addEventListener('input', e => { if (e.target.id === 'fradd') Play.fradDraft = e.target.value; });
document.addEventListener('keydown', e => { if (e.target.id === 'fradd' && e.key === 'Enter') { e.preventDefault(); Acts.fradd(); } });
Acts.retryNet = () => { Social.busy = false; Social.offline = false; Social.ready = false; Social.refreshUI(); Social.init(); };
Acts.copyId = () => { try { navigator.clipboard.writeText(Social.id).then(() => toast(Acc.me ? 'Username copied' : 'ID copied'), () => toast('Select the number and copy it')); } catch (e) { toast('Select the number and copy it'); } };
Acts.sendCh = () => { const v = $('#chid').value; Play.chidDraft = v; Social.challenge(v); };
Acts.cancelCh = () => Social.cancelOutgoing();
Acts.accCh = el => Social.acceptChallenge(el.dataset.k);
Acts.decCh = el => Social.declineChallenge(el.dataset.k);
document.addEventListener('input', e => { if (e.target.classList && e.target.classList.contains('idin')) e.target.value = e.target.value.replace(/[^A-Za-z0-9_@-]/g, '').slice(0, 26); if (e.target.id === 'chid') { e.target.value = e.target.value.replace(/[^A-Za-z0-9_@-]/g, '').slice(0, 26); Play.chidDraft = e.target.value; } });
