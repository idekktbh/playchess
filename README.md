# playchess

A chess web app built as a single static page. No framework, no build step needed to deploy.

- Play online-style games against computer opponents (always labelled BOT)
- Play bots at different strengths, local 1v1 on one device, a bot-vs-bot arena
- Analysis board with engine, game review, PGN/FEN import
- Archive of your past games, per-device
- Theme editor: colour presets or hex codes, board colours, your own image for each piece
- Installable on a phone home screen (icon and manifest included)

## Deploy to Vercel

1. Push this repo to GitHub (done if you are reading this there).
2. In Vercel choose **Add New → Project**, import this repo.
3. Leave every setting on its default (Framework Preset: **Other**, no build command, no output directory) and press **Deploy**.

`vercel.json` only adds caching and security headers. The site is just `index.html`, `manifest.webmanifest` and `assets/`.

## Editing

The readable sources are in `src/`. After changing them run

```
npm run make
```

which regenerates `index.html` in the repo root. Commit both and Vercel redeploys.

`src/genpieces.js` regenerates the built-in flat piece set (`src/pieces-flat.js`).

## Friend games and watching

Challenging a friend by player ID and watching a live game need a shared realtime database. In the Claude artifact version that database is provided by the host page. On a plain Vercel deployment there is no database, so those two features show as unavailable. Everything else works offline in the browser. To enable them on Vercel, a small backend (for example Firebase Firestore or Upstash Redis) would have to be wired into `getNet()` in `src/session.js`, which only needs the Firestore-style calls `doc().get/set/update/delete/onSnapshot`, `collection().where/orderBy/limit/add`.

Game history, theme and settings are stored in the browser (`localStorage`).
