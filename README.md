# spotify-stats

Spotify listening stats in two parts:

- `src/` — a React app with a sample library, charts, local history and a printable sleeve.
- `bot/` — a Node server with the Spotify login for the web app, encrypted token storage, the social API and the Discord bot.

The server is the only backend. Spotify tokens stay there; the browser gets an
HttpOnly session cookie. Data lives in SQLite.

## Web app

The sample library works from Vite alone:

```bash
npm install
npm run dev
```

Runs at http://127.0.0.1:5173. For live data, start the server in a second terminal:

```bash
cd bot
npm install
cp .env.example .env
npm run serve
```

Fill in `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` and `TOKEN_KEY` in
`bot/.env` (see [`bot/README.md`](bot/README.md)). Vite proxies `/api`, `/auth`
and `/health` to the server on `127.0.0.1:8791`, so dev and the built app use
the same origin and cookie flow.

Spotify app redirect URIs:

- `http://127.0.0.1:5173/auth/web/callback`
- `http://localhost:5173/auth/web/callback`
- `${PUBLIC_BASE_URL}/auth/web/callback` when serving the built app
- `${PUBLIC_BASE_URL}/auth/callback` for Discord `/link`

Scopes: `user-top-read`, `user-read-recently-played`, `user-read-private`.
Never put the client secret in a web/public variable.

`npm run build` writes `dist/`. The server serves that folder at `/`
(`WEB_DIST`, default `../dist` when run from `bot/`), so the built app and API
share an origin:

```bash
npm run build
cd bot
npm run build && npm run start:server
```

`Dockerfile` in `bot/` builds both the web app and the bot server.

## Discord bot

```bash
cd bot
npm install
cp .env.example .env
npm run dev
```

Node 24. `npm run dev` runs the Discord bot and the HTTP server; `npm run serve`
runs only the HTTP server. Commands, environment and privacy are in
[`bot/README.md`](bot/README.md).

## Shared account

The web app signs in through the server; the Discord bot links the same Spotify
account with `/link`. Both are served by the bot's HTTP server, so the Social
view works with the session cookie and needs no extra URL configuration.
External clients can still call `/api/social/*` with a Spotify bearer token
when their origin is listed in `WEB_ORIGIN`.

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
- Refresh tokens are stored encrypted on the server (set `TOKEN_KEY`); the browser holds only an HttpOnly session cookie. Local play history stays in `localStorage`.

## Website

`site/` is published at <https://adityaa-patel.github.io/spotify-stats/>.

Not affiliated with Spotify.
