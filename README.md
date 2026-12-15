# spotify-stats

Spotify listening stats in two parts:

- `src/` — a static React app with a sample library, charts, scrobble history and a printable sleeve.
- `bot/` — a Discord bot that shares the same Spotify account, with follows, comparisons and shouts.

The web app uses Spotify PKCE. The bot is the only service; it stores its data in SQLite.

## Web app

```bash
npm install
cp .env.example .env
npm run dev
```

Runs at http://127.0.0.1:5173. The sample library needs no setup.

For live data, create a Spotify app at <https://developer.spotify.com/dashboard>
and add these redirect URIs:

- `http://127.0.0.1:5173/callback`
- `http://localhost:5173/callback`

Set `VITE_SPOTIFY_CLIENT_ID` in `.env`. Scopes: `user-top-read`,
`user-read-recently-played`, `user-read-private`. Never put a client secret in a
`VITE_` variable.

`npm run build` writes `dist/`. `npm run preview` serves it.

## Discord bot

```bash
cd bot
npm install
cp .env.example .env
npm run dev
```

Node 24. Needs a Discord token, Spotify credentials, `PUBLIC_BASE_URL` and
`WEB_ORIGIN`. Commands, environment and privacy are in
[`bot/README.md`](bot/README.md).

## Shared account

Run `/link` in Discord with the Spotify account you use in the web app. Set
`VITE_BOT_API_URL=http://127.0.0.1:8791` in the web `.env`, and include the web
origin in the bot's `WEB_ORIGIN`. When deploying, add the bot origin to
`connect-src` in `vercel.json`.

## Views

- **Readout** — genre, listening age, obscurity, sonic radar, mood map, eras.
- **Rankings** — top tracks, artists and genres, with previews where available.
- **Habits** — hour by weekday heatmap, weekend split, peak hour.
- **History** — scrobbles, hours, streaks, calendar, top albums, recent plays, on repeat.
- **Social** — Discord profile, follows, shouts, recent loves, leaderboard, comparisons.
- **Sleeve** — 1080×1080 or 720×1280 PNG.

The view and range are in the hash, for example `#habits/long_term`.

## Caveats

- Audio features are retired for new Spotify apps; the sonic profile is estimated and labeled.
- Spotify only returns the last 50 recent plays. Bot history grows with use.
- Previews are often null; live tracks without one are disabled.
- Web tokens and local history are in `localStorage`.

## Website

`site/` is published at <https://adityaa-patel.github.io/spotify-stats/>.

Not affiliated with Spotify.
