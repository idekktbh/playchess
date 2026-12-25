'use strict';
/* ===== Accounts: a username and a password. Runs on the website (/api/account). ===== */
const Acc = {
  site: !window.claude,
  tok: (() => { try { return localStorage.getItem('pc.tok') || null; } catch (e) { return null; } })(),
  me: null, ready: Promise.resolve(),
  async api(a, body) {
    let j = null;
    try { const r = await fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ a, token: this.tok || undefined }, body)) }); j = await r.json(); j.status = r.status; }
    catch (e) { }
    return j || { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  },
  setTok(t) { this.tok = t; try { t ? localStorage.setItem('pc.tok', t) : localStorage.removeItem('pc.tok'); } catch (e) { } },
  /* copy the account into the player profile the rest of the app reads */
  apply(me) {
    this.me = me; P.acct = me; P.name = me.name; if (me.admin) setTimeout(() => { if (typeof AdminGate !== 'undefined') AdminGate.load(); }, 0); /* the check runs later: AdminGate is declared after this file */ P.nameSet = true;
    P.cc = me.img ? { img: me.img } : null; // lets the picture travel with the player into games
    this.mergeRatings(me.ratings);
    saveP();
  },
  init() {
    if (!this.site) { P.acct = null; return; }
    if (!this.tok) { P.acct = null; P.cc = null; P.ccPending = null; return; }
    if (P.acct) this.apply(P.acct);
    this.ready = this.api('me').then(j => {
      if (j.ok) { this.apply(j.me); this.redraw(); }
      else if (j.status === 401 || j.status === 403) { if (j.banned) setTimeout(() => toast(j.error, 6000), 800); this.setTok(null); this.me = null; P.acct = null; P.cc = null; P.nameSet = false; saveP(); this.redraw(); }
    });
  },
  /* ratings live on the account: keep whichever side has played more games in each category, and push local progress up */
  mergeRatings(srv) {
    P.ratings = P.ratings || {}; let up = false;
    ['bullet', 'blitz', 'rapid'].forEach(c => {
      const a = P.ratings[c], b = srv && srv[c];
      if (b && (!a || (b.adm || 0) > (a.adm || 0) || b.n >= a.n)) P.ratings[c] = b; else if (a && (!b || a.n > b.n)) up = true;
    });
    if (up) setTimeout(() => this.syncRatings(), 300);
  },
  async syncRatings() {
    if (!this.me || !this.tok) return;
    const j = await this.api('update', { ratings: P.ratings });
    if (!j.ok && j.status === 400) { const m = await this.api('me'); if (m.ok && m.me.ratings) { P.ratings = Object.assign({}, m.me.ratings); saveP(); } return; } /* rejected: the server's copy wins */
    if (j.ok && j.me && j.me.ratings) { P.ratings = Object.assign({}, j.me.ratings); saveP(); }
  },
  redraw() { if (curRoute === 'me') Profile.render(); else if (curRoute === 'home') Home.render(); },
  async save(fields) {
    const j = await this.api('update', fields);
    if (!j.ok) { toast(j.error || 'Could not save.'); return false; }
    this.apply(j.me); if (Social.ready) Social.net.db.doc('users/' + Social.id).update({ name: P.name }).catch(() => { });
    this.redraw(); return true;
  },
  /* sign in / out: reload so every part of the app picks up the new identity */
  signedIn(j) { this.setTok(j.token); P.acct = j.me; try { saveP(); } catch (e) { } location.hash = 'me'; location.reload(); },
  async logout() {
    await this.api('logout'); this.setTok(null); P.acct = null; P.cc = null; P.ccPending = null; P.nameSet = false; P.name = P.id; saveP();
    location.hash = 'home'; location.reload();
  },
  /* picture: centre-crop to a small square JPEG so it stays light in every game */
  async pickImage(file) {
    if (!file) return; if (!/^image\//.test(file.type)) { toast('Choose an image file.'); return; }
    try {
      const url = URL.createObjectURL(file), im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      const n = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 96;
      const g = c.getContext('2d'); g.fillStyle = '#2a2b25'; g.fillRect(0, 0, 96, 96); g.drawImage(im, (im.width - n) / 2, (im.height - n) / 2, n, n, 0, 0, 96, 96); URL.revokeObjectURL(url);
      if (await this.save({ img: c.toDataURL('image/jpeg', .8) })) toast('Picture updated.');
    } catch (e) { toast('Could not read that picture.'); }
  },
  /* the round avatar used on Home, Profile and in games */
  avatarHTML(cls) {
    const m = this.me; if (m && m.img) return '<span class="av ' + (cls || '') + '" style="--h:' + P.hue + '"><img class="avimg" src="' + esc(m.img) + '" alt=""></span>';
    return '<span class="av ' + (cls || '') + '" style="--h:' + P.hue + '"><span class="ini">' + esc((P.name || '?').slice(0, 2)) + '</span></span>';
  }
};
Acc.init();

/* ===== Log in / Create account / Forgot password ===== */
const Auth = {
  st: { mode: 'login', user: '', err: '', busy: false },
  go(mode) { this.st = { mode, user: this.st.user || '', err: '', busy: false }; this.render(); },
  render() {
    const s = this.st, m = s.mode, h = t => '<div class="page narrow auth">' + subHead(m === 'login' ? 'Log in' : 'Create account', 'home') + t + '</div>';
    if (!Acc.site) { $('#main').innerHTML = h('<div class="card"><p class="mut">Accounts work on the playchess website. They are not available in the Claude preview.</p></div>'); return; }
    if (Acc.me) { $('#main').innerHTML = h('<div class="card"><p>You are logged in as <b>' + esc(Acc.me.u) + '</b>.</p><a class="btn primary" href="#me">Go to your profile</a></div>'); return; }
    const err = '<p class="aerr" id="auerr" role="alert"' + (s.err ? '' : ' hidden') + '>' + esc(s.err) + '</p>', busy = s.busy ? ' disabled' : '';
    const fld = (id, lbl, type, ac, val, extra) => '<label class="lbl" for="' + id + '">' + lbl + '</label><input id="' + id + '" class="inp" type="' + type + '" autocomplete="' + ac + '" ' + (extra || '') + ' value="' + esc(val || '') + '">';
    const un = 'autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="25"';
    const body = m === 'login'
      ? '<form id="auform" class="card" novalidate>' + fld('au-user', 'Username', 'text', 'username', s.user, un) + fld('au-pass', 'Password', 'password', 'current-password') + err +
        '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Logging in\u2026' : 'Log in') + '</button>' +
        '<div class="alinks"><button type="button" class="lnk" data-act="aumode" data-m="signup">Create account</button></div></form>'
      : '<form id="auform" class="card" novalidate><p class="mut">Pick a username. Friends can search, watch or challenge you with it.</p>' + fld('au-user', 'Username', 'text', 'username', s.user, un) +
        '<p class="note">' + CFG.v('minUser', 3) + ' to 25 letters, numbers, - or _</p>' + fld('au-pass', 'Password', 'password', 'new-password', '', 'minlength="' + CFG.v('minPass', 8) + '"') + fld('au-pass2', 'Repeat password', 'password', 'new-password', '', 'minlength="' + CFG.v('minPass', 8) + '"') +
        '<p class="note">' + esc(CFG.v('signupNote', '') || 'At least ' + CFG.v('minPass', 8) + ' characters. Keep it safe: there is no way to reset it.') + '</p>' + err +
        '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Creating\u2026' : 'Create account') + '</button>' +
        '<div class="alinks"><button type="button" class="lnk" data-act="aumode" data-m="login">I already have an account</button></div></form>';
    $('#main').innerHTML = h(body);
    const f = $('#auform'); if (f) f.addEventListener('submit', e => { e.preventDefault(); this.submit(); });
    if (!s.busy && matchMedia('(hover: hover)').matches) { const first = $('#au-user'); if (first) first.focus(); }
  },
  /* update only the message and the button, so typed passwords are not wiped by an error */
  paint() {
    const s = this.st, e = $('#auerr'), btn = $('#auform button[type=submit]'); if (!e || !btn) return this.render();
    e.textContent = s.err; e.hidden = !s.err; btn.disabled = s.busy;
    btn.textContent = s.busy ? (s.mode === 'login' ? 'Logging in\u2026' : 'Creating\u2026') : (s.mode === 'login' ? 'Log in' : 'Create account');
  },
  async submit() {
    const s = this.st; if (s.busy) return; s.err = '';
    s.user = ($('#au-user').value || '').trim(); const pw = $('#au-pass').value;
    if (s.mode === 'login') {
      if (!s.user || !pw) { s.err = 'Enter your username and password.'; return this.paint(); }
      s.busy = true; this.paint(); const j = await Acc.api('login', { u: s.user, password: pw }); s.busy = false;
      if (!j.ok) { s.err = j.error; return this.paint(); } return Acc.signedIn(j);
    }
    const pw2 = $('#au-pass2').value;
    if (!/^[A-Za-z0-9_-]{3,25}$/.test(s.user)) { s.err = 'Choose a username of 3 to 25 letters, numbers, - or _.'; return this.paint(); }
    if (pw.length < 8) { s.err = 'Use a password of at least 8 characters.'; return this.paint(); }
    if (pw !== pw2) { s.err = 'The two passwords do not match.'; return this.paint(); }
    s.busy = true; this.paint(); const j = await Acc.api('signup', { u: s.user, password: pw, password2: pw2 }); s.busy = false;
    if (!j.ok) { s.err = j.error; return this.paint(); }
    Acc.signedIn(j);
  }
};
Acts.aumode = el => Auth.go(el.dataset.m);
Acts.aulink = el => { Auth.st = { mode: el.dataset.m, user: Auth.st.user || '', err: '', busy: false }; if (curRoute === 'login') Auth.render(); };
Acts.aulogout = () => Acc.logout();
Acts.acsave = () => { const v = ($('#acname').value || '').trim(); if (!v) { toast('Enter a display name.'); return; } Acc.save({ name: v }).then(ok => ok && toast('Saved.')); };
Acts.acpic = () => { const f = $('#acfile'); if (f) f.click(); };
Acts.acpicrm = () => Acc.save({ img: null }).then(ok => ok && toast('Picture removed.'));
Acts.accopy = () => { const u = Acc.me && Acc.me.u; if (!u) return; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Username copied'), () => toast('Select the username and copy it')); };
document.addEventListener('change', e => { if (e.target.id === 'acfile') { Acc.pickImage(e.target.files[0]); e.target.value = ''; } });
