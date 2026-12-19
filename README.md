# playchess

A chess web app built as a single static page. No framework, no build step needed to deploy.

- Play online-style games against computer opponents (always labelled BOT)
- Play bots at different strengths, local 1v1 on one device, a bot-vs-bot arena
- Analysis board with engine, game review, PGN/FEN import
- Archive of your past games, per-device; finished friend games can be searched by player ID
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

The default piece set in `src/pieces-flat.js` is the set supplied by the site owner. Replace the images in it, or pick another set under Theme.

## Friend games, watching and finding games

These need a small shared database. The repo includes it: `api/db.js` is a Vercel function and `src/netdb.js` is the browser side.

For it to keep games reliably, give the project a Redis store (free, about a minute):

1. In the Vercel project open **Storage**, choose **Upstash Redis** (Marketplace) and create a database, connect it to the project.
2. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` itself. Redeploy once.

Without a store the function keeps data in memory, which works for a quick try but resets whenever the function goes idle (the Friend page shows a note when this is the case).

In the Claude artifact version the host page provides the database, so nothing is needed there.

Game history, theme and settings are stored in the browser (`localStorage`).
