'use strict';
/* ===== Accounts: a chess.com username proven with a code, plus a password. Runs on the website (/api/account). ===== */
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
    this.me = me; P.acct = me; P.name = me.name; P.nameSet = true;
    const c = me.cc || {};
    P.cc = { user: me.u, avatar: c.avatar || null, ratings: c.ratings || {}, verified: true, at: c.at || Date.now(), img: me.img || null };
    saveP();
  },
  init() {
    if (!this.site) { P.acct = null; return; }
    if (!this.tok) { P.acct = null; P.cc = null; P.ccPending = null; return; }   // the verified badge needs a login
    if (P.acct) this.apply(P.acct);
    this.ready = this.api('me').then(j => {
      if (j.ok) { this.apply(j.me); this.redraw(); if (!(j.me.cc && j.me.cc.at > Date.now() - 6 * 3600000)) this.refresh(true); }
      else if (j.status === 401) { this.setTok(null); this.me = null; P.acct = null; P.cc = null; P.nameSet = false; saveP(); this.redraw(); }
    });
  },
  redraw() { if (curRoute === 'me') Profile.render(); else if (curRoute === 'home') Home.render(); },
  async refresh(quiet) {
    if (!this.me) return; const j = await this.api('refresh');
    if (j.ok) { this.apply(j.me); if (!quiet) toast('Ratings updated.'); this.redraw(); } else if (!quiet) toast(j.error || 'Could not update ratings.');
  },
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
  st: (() => { try { const j = JSON.parse(localStorage.getItem('pc.auth') || 'null'); if (j && j.step === 2 && j.user && j.code && Date.now() - j.at < 20 * 3600000) return { mode: j.mode, step: 2, user: j.user, code: j.code, ticket: '', err: '', busy: false }; } catch (e) { } return { mode: 'login', step: 1, user: '', code: '', ticket: '', err: '', busy: false }; })(),
  keep() { try { const s = this.st; s.step === 2 ? localStorage.setItem('pc.auth', JSON.stringify({ mode: s.mode, step: 2, user: s.user, code: s.code, at: Date.now() })) : localStorage.removeItem('pc.auth'); } catch (e) { } },
  go(mode) { this.st = { mode, step: 1, user: this.st.user || '', code: '', ticket: '', err: '', busy: false }; this.render(); },
  render() {
    const s = this.st, m = s.mode, h = t => '<div class="page narrow auth">' + subHead(m === 'login' ? 'Log in' : m === 'signup' ? 'Create account' : 'Forgot password', 'home') + t + '</div>';
    if (!Acc.site) { $('#main').innerHTML = h('<div class="card"><p class="mut">Accounts work on the playchess website. They are not available in the Claude preview.</p></div>'); return; }
    if (Acc.me) { $('#main').innerHTML = h('<div class="card"><p>You are logged in as <b>' + esc(Acc.me.u) + '</b>.</p><a class="btn primary" href="#me">Go to your profile</a></div>'); return; }
    this.keep();
    const err = s.err ? '<p class="aerr" role="alert">' + esc(s.err) + '</p>' : '', busy = s.busy ? ' disabled' : '';
    const fld = (id, lbl, type, ac, val, extra) => '<label class="lbl" for="' + id + '">' + lbl + '</label><input id="' + id + '" class="inp" type="' + type + '" autocomplete="' + ac + '" ' + (extra || '') + ' value="' + esc(val || '') + '">';
    let body;
    if (m === 'login') {
      body = '<form id="auform" class="card" novalidate>' + fld('au-user', 'Username', 'text', 'username', s.user, 'autocapitalize="none" autocorrect="off" spellcheck="false"') + fld('au-pass', 'Password', 'password', 'current-password') + err +
        '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Logging in\u2026' : 'Log in') + '</button>' +
        '<div class="alinks"><button type="button" class="lnk" data-act="aumode" data-m="reset">Forgot password?</button><button type="button" class="lnk" data-act="aumode" data-m="signup">Create account</button></div></form>' +
        '<p class="note acn">Your username is your chess.com username.</p>';
    } else if (s.step === 1) {
      body = '<form id="auform" class="card" novalidate><p class="mut">' + (m === 'signup' ? 'Your playchess username is your chess.com username. You prove it is yours with a short code in your chess.com profile. We never ask for your chess.com password.' : 'Enter the chess.com username of your playchess account. You will put a short code in your chess.com profile to prove it is you, then choose a new password.') + '</p>' +
        fld('au-user', 'Chess.com username', 'text', 'username', s.user, 'autocapitalize="none" autocorrect="off" spellcheck="false"') + err +
        '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Checking\u2026' : 'Get my code') + '</button>' +
        '<div class="alinks"><button type="button" class="lnk" data-act="aumode" data-m="login">' + (m === 'signup' ? 'I already have an account' : 'Back to log in') + '</button></div></form>';
    } else if (s.step === 2) {
      body = '<form id="auform" class="card" novalidate><p>Add this code to your chess.com profile to prove <b>' + esc(s.user) + '</b> is yours:</p><div class="myid cccode" id="cccode">' + esc(s.code) + '</div><button type="button" class="btn" data-act="aucopy">Copy code</button>' +
        '<ol class="steps"><li>On chess.com open <b>Settings</b>, then <b>Profile</b>.</li><li>Paste the code into the <b>Location</b> box and save.</li><li>Come back here and press Verify. You can remove the code afterwards.</li></ol><p class="note">chess.com sometimes shows changes late (it can take hours). If Verify cannot see the code yet, close this page and come back later. Your code stays the same.</p>' + err +
        '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Checking\u2026' : 'Verify') + '</button><div class="alinks"><button type="button" class="lnk" data-act="auback">Use another username</button></div></form>';
    } else {
      body = '<form id="auform" class="card" novalidate><p class="okp">' + CC_BADGE + ' <span><b>' + esc(s.user) + '</b> is verified.</span></p><p class="mut">' + (m === 'signup' ? 'Choose a password for your account.' : 'Choose a new password. You will be logged out everywhere else.') + '</p>' +
        '<input type="text" autocomplete="username" value="' + esc(s.user) + '" hidden>' +
        fld('au-pass', 'Password', 'password', 'new-password', '', 'minlength="8"') + fld('au-pass2', 'Repeat password', 'password', 'new-password', '', 'minlength="8"') +
        '<p class="note">At least 8 characters.</p>' + err + '<button type="submit" class="btn primary big"' + busy + '>' + (s.busy ? 'Saving\u2026' : m === 'signup' ? 'Create account' : 'Change password') + '</button></form>';
    }
    $('#main').innerHTML = h(body);
    const f = $('#auform'); if (f) f.addEventListener('submit', e => { e.preventDefault(); this.submit(); });
    const first = $('#au-user') || $('#au-pass'); if (first && !s.busy && matchMedia('(hover: hover)').matches) first.focus();
  },
  async submit() {
    const s = this.st; if (s.busy) return; s.err = '';
    if (s.mode === 'login') {
      s.user = ($('#au-user').value || '').trim().toLowerCase(); const pw = $('#au-pass').value;
      if (!s.user || !pw) { s.err = 'Enter your username and password.'; return this.render(); }
      s.busy = true; this.render(); const j = await Acc.api('login', { u: s.user, password: pw }); s.busy = false;
      if (!j.ok) { s.err = j.error; return this.render(); } return Acc.signedIn(j);
    }
    if (s.step === 1) {
      s.user = ($('#au-user').value || '').trim().toLowerCase().replace(/^.*chess\.com\/member\//, '').replace(/[\/?#].*$/, '');
      if (!s.user) { s.err = 'Enter your chess.com username.'; return this.render(); }
      s.busy = true; this.render(); const j = await Acc.api('begin', { u: s.user, purpose: s.mode }); s.busy = false;
      if (!j.ok) { s.err = j.error; if (j.exists) { s.err += ''; } return this.render(); }
      s.user = j.username; s.code = j.code; s.step = 2; return this.render();
    }
    if (s.step === 2) {
      s.busy = true; this.render(); const j = await Acc.api('verify', { u: s.user, purpose: s.mode }); s.busy = false;
      if (!j.ok) { s.err = j.error; return this.render(); }
      s.ticket = j.ticket; s.step = 3; return this.render();
    }
    const pw = $('#au-pass').value, pw2 = $('#au-pass2').value;
    if (pw.length < 8) { s.err = 'Use a password of at least 8 characters.'; return this.render(); }
    if (pw !== pw2) { s.err = 'The two passwords do not match.'; return this.render(); }
    s.busy = true; this.render(); const j = await Acc.api(s.mode, { ticket: s.ticket, password: pw, password2: pw2 }); s.busy = false;
    if (!j.ok) { s.err = j.error; if (/expired/i.test(j.error)) s.step = 1; return this.render(); }
    Acc.signedIn(j);
  }
};
Acts.aumode = el => Auth.go(el.dataset.m);
Acts.aulink = el => { Auth.st = { mode: el.dataset.m, step: 1, user: Auth.st.user || '', code: '', ticket: '', err: '', busy: false }; if (curRoute === 'login') Auth.render(); };
Acts.auback = () => { Auth.st.step = 1; Auth.st.err = ''; Auth.render(); };
Acts.aucopy = () => { const c = Auth.st.code; (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(() => toast('Code copied'), () => { const el = $('#cccode'); if (el) { const r = document.createRange(); r.selectNodeContents(el); const g = getSelection(); g.removeAllRanges(); g.addRange(r); } toast('Select the code and copy it'); }); };
Acts.aulogout = () => Acc.logout();
Acts.acsave = () => { const v = ($('#acname').value || '').trim(); if (!v) { toast('Enter a display name.'); return; } Acc.save({ name: v }).then(ok => ok && toast('Saved.')); };
Acts.acpic = () => { const f = $('#acfile'); if (f) f.click(); };
Acts.acpicrm = () => Acc.save({ img: null }).then(ok => ok && toast('Picture removed.'));
Acts.acrefresh = () => Acc.refresh();
Acts.accopy = () => { const u = Acc.me && Acc.me.u; if (!u) return; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Username copied'), () => toast('Select the username and copy it')); };
document.addEventListener('change', e => { if (e.target.id === 'acfile') { Acc.pickImage(e.target.files[0]); e.target.value = ''; } });
