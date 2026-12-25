'use strict';
/* Site settings that staff can change from the console (Settings tab). One schema drives the server checks, the console form and the defaults.
   Values live in cfg.set as overrides; anything not overridden uses `def`. Every key here is enforced somewhere:
     "server" settings are checked in api/account.js and api/admin.js, "client" settings are read in the browser through CFG.v(key, default).
   No setting here can hide the BOT label on online opponents. */
const T = (key, group, label, desc, type, def, extra) => Object.assign({ key, group, label, desc, type, def }, extra || {});
const B = (key, group, label, desc, def) => T(key, group, label, desc, 'bool', def);
const N = (key, group, label, desc, def, min, max, unit) => T(key, group, label, desc, 'int', def, { min, max, unit: unit || '' });
const X = (key, group, label, desc, def, len) => T(key, group, label, desc, 'text', def, { len });

const GROUPS = {
  acct: 'Sign-up and accounts', safety: 'Safety and limits', modes: 'Game modes', bots: 'Online bots', time: 'Clocks and inactivity',
  social: 'Friends and ratings', show: 'What players see', defaults: 'New player defaults', text: 'Wording and banner', site: 'Maintenance', staff: 'Console'
};
const TCS = ['60+0', '180+0', '300+0', '600+0', '900+10', '1800+0'];

const SCHEMA = [
  /* ---- sign-up and accounts (server) ---- */
  N('minUser', 'acct', 'Shortest username', 'Fewest characters allowed in a new username', 3, 3, 12, 'characters'),
  N('minPass', 'acct', 'Shortest password', 'Fewest characters allowed in a new password', 8, 6, 32, 'characters'),
  N('signupCooldown', 'acct', 'Sign-up cooldown', 'Seconds one connection must wait between creating accounts (0 = no wait)', 4, 0, 600, 's'),
  N('nameMax', 'acct', 'Longest display name', 'Most characters in a display name', 24, 8, 24, 'characters'),
  B('allowPics', 'acct', 'Profile pictures', 'Players can upload a profile picture', true),
  B('allowRename', 'acct', 'Display name changes', 'Players can change their display name', true),
  X('blockedWords', 'acct', 'Blocked words', 'Comma separated. Usernames and display names containing one are refused', '', 200),
  X('extraReserved', 'acct', 'Reserved usernames', 'Comma separated usernames nobody can sign up with', '', 200),
  X('signupNote', 'acct', 'Sign-up note', 'Replaces the note under the password box on the sign-up form (empty = default)', '', 120),
  /* ---- safety and limits (server) ---- */
  N('maxFails', 'safety', 'Wrong passwords before a lock', 'Failed log-ins allowed before the account is locked for a while', 8, 3, 30),
  N('lockMins', 'safety', 'Lock time', 'Minutes a log-in stays locked after too many wrong passwords', 15, 1, 240, 'min'),
  N('sessionDays', 'safety', 'Stay logged in for', 'Days before a log-in expires (applies to new log-ins)', 30, 1, 90, 'days'),
  N('ratingSyncCap', 'safety', 'Rating move limit', 'Largest rating change the server accepts from one game', 360, 100, 800),
  N('maxBadges', 'safety', 'Badges per player', 'Most badges one player can hold', 8, 1, 12),
  /* ---- game modes (client) ---- */
  B('allowBullet', 'modes', 'Bullet games', 'Players can start bullet (under 3 minutes) games', true),
  B('allowBlitz', 'modes', 'Blitz games', 'Players can start blitz (3 to 9 minutes) games', true),
  B('allowRapid', 'modes', 'Rapid games', 'Players can start rapid (10 minutes and up) games', true),
  B('allowComputer', 'modes', 'Play the computer', 'The Computer game mode is open', true),
  B('allowLocal', 'modes', 'Local 1v1', 'The two-players-one-device mode is open', true),
  B('allowWatch', 'modes', 'Watch page', 'The Watch page is open', true),
  B('allowAnalysis', 'modes', 'Analysis board', 'The Analysis board and game review are open', true),
  B('allowThemeEdit', 'modes', 'Theme page', 'Players can open the Theme page and change colours', true),
  B('allowRematch', 'modes', 'Rematch button', 'Show Rematch after a game', true),
  B('allowCustomPieces', 'modes', 'Own piece images', 'Players can upload their own piece images', true),
  B('confirmResign', 'modes', 'Confirm before resigning', 'Ask players to tap Resign twice', true),
  /* ---- online bots (client) ---- */
  N('botSpread', 'bots', 'Bot rating spread', 'How far above or below the player an online bot can be', 130, 0, 400),
  N('botMin', 'bots', 'Weakest online bot', 'Lowest rating an online bot can have', 100, 100, 2100),
  N('botMax', 'bots', 'Strongest online bot', 'Highest rating an online bot can have', 2100, 100, 2100),
  N('botThink', 'bots', 'Bot thinking time', 'Percent of the normal delay before a bot moves (100 = normal)', 100, 20, 300, '%'),
  B('botDraws', 'bots', 'Bots accept draws', 'When off, bots always decline a draw offer', true),
  /* ---- clocks and inactivity (client) ---- */
  N('idleSecs', 'time', 'Move or resign', 'Seconds an away player has to move in an online game before they resign', 60, 15, 300, 's'),
  N('awaySecs', 'time', 'Away after', 'Seconds without any touch before a player shows as away', 120, 30, 600, 's'),
  /* ---- friends and ratings (client) ---- */
  N('maxFriends', 'social', 'Friends per player', 'Most friends one player can have', 100, 5, 500),
  B('friendsRated', 'social', 'Rated friend games', 'Challenges between friends can be rated', true),
  N('ratingFloor', 'social', 'Rating floor', 'Ratings never drop below this', 100, 100, 1000),
  N('ratingCeil', 'social', 'Rating ceiling', 'Ratings never rise above this', 3200, 1000, 3200),
  B('showRatings', 'social', 'Ratings next to names', 'Show (rating) beside player names in games', true),
  B('showBadges', 'social', 'Badges next to names', 'Show badges beside player names', true),
  /* ---- new player defaults (client, applied once per device) ---- */
  B('defSound', 'defaults', 'Sound on', 'New visitors start with sound effects on', true),
  B('defLegal', 'defaults', 'Show legal moves', 'New visitors start with legal move dots on', true),
  B('defCoords', 'defaults', 'Show coordinates', 'New visitors start with board coordinates on', true),
  B('defAutoQueen', 'defaults', 'Auto-queen', 'New visitors start with automatic promotion to a queen', false),
  B('defAnim', 'defaults', 'Move animation', 'New visitors start with animated moves', true),
  T('defTc', 'defaults', 'Starting time control', 'The time control selected the first time someone opens Play', 'select', '300+0', { options: TCS }),
  /* ---- wording and banner (client) ---- */
  X('siteName', 'text', 'Site name', 'Shown in the browser tab (empty = playchess)', '', 30),
  X('homeTagline', 'text', 'Home message', 'A line of text under the Start Game button (empty = none)', '', 80),
  X('welcomeToast', 'text', 'Welcome pop-up', 'A short pop-up shown once per visit (empty = none)', '', 80),
  X('bannerLink', 'text', 'Banner link', 'Makes the banner open this address. Must start with https://', '', 200),
  B('bannerDismiss', 'text', 'Banner can be closed', 'Show a close button on the banner', true),
  /* ---- maintenance ---- */
  B('maintenance', 'site', 'Maintenance mode', 'Visitors see a message instead of the site. Admin accounts can still log in and use everything', false),
  X('maintenanceText', 'site', 'Maintenance message', 'What visitors read while maintenance mode is on', 'playchess is being updated. Please check back soon.', 200),
  /* ---- console (server) ---- */
  N('auditKeep', 'staff', 'Log length', 'How many staff actions the log keeps', 300, 50, 1000),
  N('usersPage', 'staff', 'Players per search', 'Most players listed in the Players tab at once', 200, 25, 200),
  N('statsTop', 'staff', 'Leaderboard length', 'Players shown in each Top list on the Overview', 5, 3, 10)
];
const BY = {}; for (const s of SCHEMA) BY[s.key] = s;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

/* returns the cleaned value, or throws a message */
function check(key, v) {
  const s = BY[key]; if (!s) throw new Error('Unknown setting.');
  if (s.type === 'bool') { if (typeof v !== 'boolean') throw new Error(s.label + ' must be on or off.'); return v; }
  if (s.type === 'int') { const n = Math.round(+v); if (v === '' || v == null || !Number.isFinite(n) || n < s.min || n > s.max) throw new Error(s.label + ' must be a number from ' + s.min + ' to ' + s.max + '.'); return n; }
  if (s.type === 'select') { if (!s.options.includes(String(v))) throw new Error('Pick one of the choices for ' + s.label + '.'); return String(v); }
  const t = clean(v, s.len);
  if (key === 'bannerLink' && t && !/^https:\/\/[^\s]+$/i.test(t)) throw new Error('The banner link must start with https://');
  return t;
}
/* effective values: defaults plus the saved overrides. Overrides that no longer validate fall back to the default. */
function values(over) {
  const o = {}; over = over || {};
  for (const s of SCHEMA) { o[s.key] = s.def; if (over[s.key] !== undefined) { try { o[s.key] = check(s.key, over[s.key]); } catch (e) { } } }
  if (o.botMin > o.botMax) o.botMin = o.botMax;
  if (o.ratingFloor > o.ratingCeil) o.ratingFloor = o.ratingCeil;
  return o;
}
const words = v => String(v || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
const schemaPublic = () => SCHEMA.map(s => { const o = { key: s.key, group: s.group, label: s.label, desc: s.desc, type: s.type, def: s.def }; if (s.type === 'int') { o.min = s.min; o.max = s.max; o.unit = s.unit; } if (s.type === 'select') o.options = s.options; if (s.type === 'text') o.len = s.len; return o; });
module.exports = { SCHEMA, GROUPS, BY, check, values, words, schemaPublic };
