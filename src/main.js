'use strict';
/* ===== app shell: router, nav, global events ===== */
const ROUTES = { home: Home, play: PlayMenu, friend: FriendPage, bots: BotsPage, game: Play, more: More, local: Local, watch: Watch, analysis: Analysis, me: Profile, login: Auth, theme: Theme, options: Options, [ADMIN_ROUTE]: AdminGate };
let curRoute = null;
function route() {
  const h = location.hash.slice(1) || 'home', name = ROUTES[h] ? h : 'home';
  if (!CFG.open(name)) { toast('That page is closed right now.'); location.replace('#home'); return; }
  if (curRoute && ROUTES[curRoute].leave) ROUTES[curRoute].leave();
  curRoute = name; if (StaffHook) StaffHook.after(null); Play.closeOver(); document.body.classList.remove('ingame', 'chatopen'); Play.menuOpen = false;
  const tab = /^(home|play|bots|game|local|login)$/.test(name) ? 'home' : name === 'friend' ? 'friend' : name === 'watch' ? 'watch' : 'more';
  $$('.rail a').forEach(a => a.classList.toggle('on', a.dataset.r === tab));
  if (CFG.maintenance(name)) $('#main').innerHTML = CFG.maintHTML(); else ROUTES[name].render(); applyLogo(); window.scrollTo(0, 0);
  const mn = $('#main'); mn.classList.remove('enter'); void mn.offsetWidth; mn.classList.add('enter');
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a || a.tagName === 'FORM') return;
  const f = Acts[a.dataset.act]; if (f) f(a, e);
});
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const v = e.key === 'ArrowLeft' ? 'prev' : 'next';
  if (curRoute === 'game' && Play.sess) Acts.nav({ dataset: { v } });
  else if (curRoute === 'analysis') Acts.anav({ dataset: { v } });
});
setInterval(() => { if (curRoute === 'game') Play.tickClocks(); else if (Play.sess && !Play.sess.status.over) { if (Play.sess.flagCheck) Play.sess.flagCheck(); if (Play.sess.idleCheck && !Play.sess.status.over) Play.sess.idleCheck(); } }, 100);

(function init() {
  applyLook(); CFG.load();
  /* soft cross-fade between pages where the browser can do it */
  window.addEventListener('hashchange', () => {
    let vt = false; try { vt = !!document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && !!curRoute && !(window.GlassFX && GlassFX.active); } catch (e) { }
    if (vt) { try { const t = document.startViewTransition(() => route()); for (const k of ['ready', 'finished', 'updateCallbackDone']) if (t[k] && t[k].catch) t[k].catch(() => { }); return; } catch (e) { } }
    route();
  });
  route();
})();
