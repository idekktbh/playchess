'use strict';
/* ===== Phone-style screens: Home, Play menu, Friend, Bots ===== */
const I = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" class="bolt"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  friend: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6"/><circle cx="17.5" cy="9" r="2.6"/><path d="M17 14.6c2.6.2 4.2 1.8 4.6 4.4"/></svg>',
  bot: '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 12v1.5M15 12v1.5M9.5 16.5h5"/></svg>',
  two: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M13 5h6v6M11 19H5v-6"/></svg>',
  analysis: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.7-6.5 10-6.5S22 12 22 12s-3.7 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  piece: '<svg viewBox="0 0 64 64" class="hero"><path d="M32 8a8 8 0 00-5 14.2C24 25 22 29 22 33c0 3 1.5 5.5 3.5 7.5-3 1.5-6.5 5.2-6.5 11.5h26c0-6.300-3.500-10-6.500-11.500C40.500 38.500 42 36 42 33c0-4-2-8-5-10.800A8 8 0 0032 8z"/><path d="M16 56h32"/></svg>'
};
function finalPos(g) {
  if (g.fen) return fromFEN(g.fen);
  try { const p = fromFEN(g.start || START_FEN); for (const u of g.moves || []) { const m = legal(clonePos(p)).find(x => uci(x) === u); if (!m) break; make(p, m); } return p; } catch (e) { return fromFEN(START_FEN); }
}
function miniBoard(pos, flip) {
  let h = '<div class="mb' + (flip ? ' fl' : '') + '">';
  for (let i = 0; i < 64; i++) { const pc = pos.b[i], r = i >> 3, f = i & 7; h += '<i class="' + ((r + f) % 2 ? 'd' : 'l') + '">' + (pc ? '<span class="pc ' + (pc === pc.toUpperCase() ? 'w' : 'b') + '" data-t="' + pc.toUpperCase() + '" data-k="' + (pc === pc.toUpperCase() ? 'w' : 'b') + pc.toUpperCase() + '">' + GLYPH[pc.toUpperCase()] + '\uFE0E</span>' : '') + '</i>'; }
  return h + '</div>';
}
const subHead = (t, back) => '<header class="topbar sub"><a class="iconbtn" href="#' + (back || 'home') + '" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></a><h1>' + t + '</h1><span class="iconbtn ghostbtn"></span></header>';

const Home = {
  render() {
    Social.init(); Play.tryResume();
    const games = HISTORY.filter(g => g.why !== 'aborted'), st = P.stats;
    const cards = games.slice(0, 8).map(g => {
      const me = g.my === 'w' ? 'w' : 'b', res = g.res === '1/2-1/2' ? 'draw' : (g.res === '1-0') === (me === 'w') ? 'win' : 'loss', opp = me === 'w' ? g.b : g.w;
      return '<button class="gtile" data-act="greview" data-i="' + HISTORY.indexOf(g) + '">' + miniBoard(finalPos(g), g.my === 'b') + '<div class="gmeta"><span class="pill ' + res + '">' + (res === 'win' ? 'Win' : res === 'loss' ? 'Loss' : 'Draw') + '</span><div><b>' + esc(opp) + '</b><span>' + ago(g.at) + '</span></div></div></button>';
    }).join('');
    $('#main').innerHTML = '<div class="page narrow home">' +
      '<header class="topbar"><a class="avlink" href="#me" aria-label="Profile">' + Acc.avatarHTML() + '</a><a class="brand" href="#home" aria-label="playchess"><img data-logo src="' + ASSET.logoLong + '" alt="playchess" width="520" height="120"></a><div class="tright">' + (!Acc.me && Acc.site ? '<a class="btn primary sm loginbtn" href="#login" data-act="aulink" data-m="login">Log in</a>' : '') + '<a class="iconbtn" href="#options" aria-label="Options">' + I.gear + '</a></div></header>' +
      '<div class="hscroll tiles">' +
      '<a class="tile hero1" href="#analysis"><b>Analysis</b><span>Explore moves and review a game</span><i class="btn primary sm">Open</i></a>' +
      '<a class="tile" href="#watch"><b>Watch</b><span>Follow a player or a bot match</span><i class="btn sm">Watch</i></a>' +
      '<a class="tile" href="#local"><b>Local 1v1</b><span>Two players, one device</span><i class="btn sm">Play</i></a></div>' +
      '<div class="sech"><h2>Your Games <em>' + games.length + '</em></h2><a class="lnk" href="#me">View All</a></div>' +
      (cards ? '<div class="hscroll games">' + cards + '</div>' : '<div class="empty">Games you finish show up here.</div>') +
      '<div class="sech"><h2>Results</h2><a class="lnk" href="#me">Profile</a></div>' +
      '<div class="rtiles"><div><b class="up">' + st.w + '</b><span>Wins</span></div><div><b>' + st.d + '</b><span>Draws</span></div><div><b class="dn">' + st.l + '</b><span>Losses</span></div></div>' +
      '<div class="sticky"><a class="btn primary huge" href="#play">Play</a></div></div>';
  }
};

const PlayMenu = {
  render() {
    Social.init(); Play.tab = 'online';
    const opts = TC_GROUPS.map(g => '<optgroup label="' + g.name + '">' + g.list.map(([b, i]) => { const l = tcLabel({ base: b, inc: i }); return '<option value="' + b + ',' + i + '"' + (Play.tc.base === b && Play.tc.inc === i ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</optgroup>').join('');
    const row = (href, icon, t, act) => '<' + (act ? 'button data-act="' + act + '"' : 'a href="#' + href + '"') + ' class="rowbtn">' + icon + '<b>' + t + '</b></' + (act ? 'button' : 'a') + '>';
    $('#main').innerHTML = '<div class="page narrow">' + subHead('Play') + '<div class="hero">' + I.piece + '</div>' +
      '<label class="tcsel">' + I.bolt + '<span id="tclab">' + tcLabel(Play.tc) + '</span><select id="tcsel" aria-label="Time control">' + opts + '</select>' + I.chev + '</label>' +
      '<button class="btn primary huge" data-act="findGame" style="margin-bottom: 12px">Start Game</button>' +
      '' +
      row('friend', I.friend, 'Play a Friend') + row('bots', I.bot, 'Play Bots') + row('local', I.two, 'Local 1v1') +
      '<button class="morebtn" data-act="moreRows" aria-expanded="false"><b>More</b>' + I.chev + '</button>' +
      '<div class="morerows" hidden>' + row('analysis', I.analysis, 'Analysis Board') + row('watch', I.eye, 'Watch a Game') + '</div></div>';
  }
};
Acts.moreRows = el => { const r = $('.morerows'); r.hidden = !r.hidden; el.setAttribute('aria-expanded', String(!r.hidden)); el.classList.toggle('open', !r.hidden); };
document.addEventListener('change', e => { if (e.target.id === 'tcsel') { const [b, i] = e.target.value.split(',').map(Number); Play.tc = { base: b, inc: i }; const l = $('#tclab'); if (l) l.textContent = tcLabel(Play.tc); } });

/* Friend and Bots pages share Play's panel */
const FriendPage = { render() { Play.tab = 'friend'; Play.renderLobby('Play a Friend'); }, leave() { } };
const BotsPage = { render() { Play.tab = 'computer'; Play.renderLobby('Play Bots'); }, leave() { } };
