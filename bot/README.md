# spotify-stats-bot

Discord bot for spotify-stats. Slash commands only, no privileged intents.
Each Discord user links their own Spotify account. Data lives in SQLite under
`./data`.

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
2. Set `DISCORD_GUILD_ID` during development so commands register immediately.
3. Create a Spotify app with `PUBLIC_BASE_URL/auth/callback` as a redirect URI
   and fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`.
4. Set `WEB_ORIGIN` to the web app's origin for the social API.

Scopes: `user-top-read`, `user-read-recently-played`, `user-read-private`.
`PUBLIC_BASE_URL` must be HTTPS in production.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

Or `npm run build && npm start`. Docker: `docker compose up --build`; compose
binds the callback server on `127.0.0.1:8791`, so put a reverse proxy in front.

## Environment

| Variable | |
| --- | --- |
| `DISCORD_TOKEN` | Bot token |
| `DISCORD_GUILD_ID` | Optional, register commands in one guild |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | Spotify app |
| `PUBLIC_BASE_URL` | Public HTTPS origin |
| `WEB_ORIGIN` | Comma-separated origins allowed to call the social API |
| `PORT` | Callback and health port, default `8791` |
| `DB_PATH` | SQLite path, default `./data/bot.db` |
| `TOKEN_KEY` | Encrypts stored Spotify tokens (AES-256-GCM) |
| `HISTORY_LIMIT` | Plays kept per user, default `5000` |

Node 24 or newer. Without `TOKEN_KEY`, tokens are stored with a `plain:`
prefix; fine locally, not for a public bot.

## Web API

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

Bearer token is the web user's Spotify access token. The bot verifies it
against Spotify's `/me`, maps it to the linked Discord account, and caches the
hash for five minutes. CORS is limited to `WEB_ORIGIN`; 60 requests/minute per
Spotify account.

## Data

Tokens, plays, follows, loved tracks and shouts are stored per Discord id.
`/unlink confirm:true` deletes all of it. Recent plays come from Spotify's
`recently-played` endpoint, so history grows as the bot is used.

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
