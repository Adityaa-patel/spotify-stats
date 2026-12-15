# spotify-stats-bot

Discord bot and web server for spotify-stats. It also acts as the web app's
backend-for-frontend: Spotify login, encrypted token storage, an HttpOnly
session cookie, the Spotify proxy and the social API. Slash commands only, no
privileged intents. Data lives in SQLite under `./data`.

## Commands

| Command | |
| --- | --- |
| `/link` | Connect Spotify |
| `/unlink confirm:true` | Delete tokens, plays and social data |
| `/stats [range]` | Genre, listening age, obscurity, top artists and tracks |
| `/top kind:<tracks\|artists> [range]` | Top 10 |
| `/recent` | Last plays |
| `/history [range]` | Scrobbles, hours, streaks, top albums, on repeat, discoveries |
| `/weekly` | Last 7 days vs the week before |
| `/nowplaying` | Last track Spotify reported |
| `/love` · `/loved [user]` | Save the last track · list loved tracks |
| `/profile [user]` | Top items, follower counts, loved count, shouts |
| `/compare user` | Taste compatibility |
| `/follow` · `/unfollow` · `/following` · `/followers` | Follow graph |
| `/leaderboard [metric]` | Scrobbles, listening time or loved tracks |
| `/neighbours` | Closest taste in your follow graph |
| `/shout user message:…` | Public note on a profile |
| `/clearshouts confirm:true` | Delete shouts on your own profile |
| `/recommend` | Artists from your top genre |
| `/demo [range]` | Sample data |
| `/privacy` | What is stored |
| `/help` | Command list |

Ephemeral by default; add `public:true` to post in the channel. `/shout` is
public. Ranges are 4 weeks, 6 months or all time.

## Setup

1. Create a Discord application, put its bot token in `DISCORD_TOKEN`, and
   invite it with `bot` and `applications.commands`:
   `https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&scope=bot%20applications.commands&permissions=0`
   (skip for `npm run serve`, the web server only).
2. Set `DISCORD_GUILD_ID` during development so commands register immediately.
3. Create a Spotify app and fill in `SPOTIFY_CLIENT_ID`,
   `SPOTIFY_CLIENT_SECRET`, `PUBLIC_BASE_URL` and `TOKEN_KEY`. Add these
   redirect URIs:
   - `${PUBLIC_BASE_URL}/auth/web/callback` (web app)
   - `${PUBLIC_BASE_URL}/auth/callback` (Discord `/link`)
   - local web dev through Vite: `http://127.0.0.1:5173/auth/web/callback` and
     `http://localhost:5173/auth/web/callback`
4. `WEB_ORIGIN` is only needed for external clients calling `/api/social/*`
   with a Spotify bearer token; the same-origin web app uses the session cookie.

Scopes: `user-top-read`, `user-read-recently-played`, `user-read-private`.
`PUBLIC_BASE_URL` must be HTTPS in production and `TOKEN_KEY` is required when
it is set.

## Run

```bash
npm install
cp .env.example .env
npm run serve   # HTTP server only: web app, login, social API
npm run dev     # Discord bot + HTTP server
```

Production: `npm run build`, then `npm start` (bot + server) or
`npm run start:server` (server only). The built web app is served from
`WEB_DIST` when present (`../dist` by default when run from `bot/`).

Docker: `docker compose up --build` builds the web app and the bot server from
the repo root; compose binds port 8791 on `127.0.0.1`, so put a reverse proxy
with TLS in front. For the web server without the Discord bot, override the
command with `node dist/server.js`.

## Environment

| Variable | |
| --- | --- |
| `DISCORD_TOKEN` | Bot token (not needed for `npm run serve`) |
| `DISCORD_GUILD_ID` | Optional, register commands in one guild |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | Spotify app |
| `PUBLIC_BASE_URL` | Public HTTPS origin |
| `WEB_ORIGIN` | Optional origins allowed to call `/api/social/*` with a bearer token |
| `PORT` | HTTP port, default `8791` |
| `DB_PATH` | SQLite path, default `./data/bot.db` |
| `WEB_DIST` | Built web app directory, default `../dist` |
| `TOKEN_KEY` | Encrypts stored Spotify tokens and web sessions (AES-256-GCM) |
| `HISTORY_LIMIT` | Plays kept per user, default `5000` |

Node 24 or newer. Locally without `TOKEN_KEY`, tokens are stored with a `plain:`
prefix; a public server refuses to start without the key, and plain rows are
resealed at startup once a key is set.

## Web login (BFF)

| Endpoint | |
| --- | --- |
| `GET /auth/web/login` | Start Spotify login; state + PKCE verifier stored server-side |
| `GET /auth/web/callback` | Exchange the code, create the session, set the cookie |
| `GET /api/web/session` | `{ authenticated, configured, redirectUri, spotifyName }` |
| `POST /api/web/logout` | Delete the session and clear the cookie |
| `GET /api/web/spotify/*` | Proxy allowlisted Spotify GET endpoints (`/me`, `/artists`, `/audio-features`) |

The browser never receives Spotify tokens. Tokens are sealed in `web_sessions`
and referenced by a random session id in an `HttpOnly; SameSite=Lax` cookie
(`Secure` on HTTPS). Token refresh is single-flight and compare-and-swap;
Spotify 401s trigger one forced refresh, fatal grant errors delete the session.

## Social API

| Endpoint | |
| --- | --- |
| `GET /api/social/me?range=` | Linked profile, top items, history, social counts |
| `GET /api/social/leaderboard?metric=` | Top linked users |
| `GET /api/social/users` | Linked users and follow state |
| `GET /api/social/profile/:id?range=` | Any linked profile |
| `GET /api/social/recent` | Recent tracks with loved state |
| `GET /api/social/weekly` | This week's chart |
| `GET /api/social/compare/:id?range=` | Shared artists, tracks and genres |
| `POST /api/social/follow/:id` · `/unfollow/:id` | Follow graph |
| `POST /api/social/shout/:id` | Shout, `{ "message": "…" }` |
| `POST /api/social/love` | Love a recent track, `{ "trackId": "…" }` |

Same-origin web calls authenticate with the session cookie. External clients
can send a Spotify access token as a bearer token; it is verified against
Spotify's `/me` and cached by hash for 60 seconds. CORS is limited to
`WEB_ORIGIN`; 60 requests/minute per Spotify account.

## Data

Discord tokens, plays, follows, loved tracks and shouts are stored per Discord
id. Web sessions store the sealed Spotify tokens keyed by a hash of the cookie
value. `/unlink confirm:true` deletes the Discord account's data; logout deletes
the web session. Recent plays come from Spotify's `recently-played` endpoint, so
history grows as the server is used.

## Limits

- Spotify Development Mode allows 25 users.
- Audio features are not used; obscurity and listening age come from popularity
  and release years.
- Private sessions and offline plays do not show up.

## Tests

```bash
npm run typecheck
npm test
```

MIT.
