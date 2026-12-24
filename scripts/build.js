// Builds the static site into the repo root (index.html, manifest, vercel.json). Run: npm run make
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
const files = ['pieces-flat.js', 'sounds.js', 'core.js', 'board.js', 'netdb.js', 'session.js', 'play.js', 'friends.js', 'account.js', 'analysis.js', 'review.js', 'home.js', 'pages.js', 'siteconfig.js', 'admin.js', 'main.js'];
const engine = SRC('engine.js').replace(/\nif \(typeof module[\s\S]*$/, '\n');
const A = f => '/assets/' + f;
const app = 'const ASSET = { get logoLong() { return document.querySelector(".rail .logo img").getAttribute("src"); } };\n' + files.map(SRC).join('\n');
let t = SRC('template.html');
const headExtra = '<link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">\n<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">\n<link rel="manifest" href="/manifest.webmanifest">\n<meta name="theme-color" content="#2a2b25">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="playchess">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n';
t = t.replace('{{HEADEXTRA}}', headExtra).replace('{{CSS}}', () => SRC('style.css')).split('{{LOGO_LONG}}').join(A('logo-long.png')).split('{{ENGINE}}').join(engine).replace('{{APP}}', () => app);
const i = t.indexOf('</style>') + 8, head = t.slice(0, i), body = t.slice(i);
fs.writeFileSync(path.join(ROOT, 'index.html'), '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n' + head + '\n<style>html{background:#2a2b25}body{margin:0}:root{padding-top:env(safe-area-inset-top,0px)}</style>\n</head>\n<body>\n' + body + '\n</body>\n</html>\n');
console.log('wrote index.html');
