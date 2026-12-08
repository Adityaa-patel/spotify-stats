# spotify-stats-bot

A Discord bot for the same listening stats as the web app: top tracks, top
artists, genres, obscurity, streaks, a scrobble history, and an on-repeat
track. Each Discord user links their own Spotify account; data is stored in a
small SQLite file next to the bot.

The bot uses slash commands only. It does not read message content and needs no
privileged intents.

## Commands

| Command | What it does |
| --- | --- |
| `/link` | Open a Spotify login link and connect your account |
| `/unlink confirm:true` | Delete your tokens and stored plays |
| `/stats [range]` | Summary: top genre, listening age, obscurity, top artists and tracks |
| `/top kind:<tracks\|artists> [range]` | Top 10 in the selected window |
| `/recent` | Last plays |
| `/history [range]` | Scrobbles, hours, streaks, top albums, on repeat, discoveries |
| `/nowplaying` | The last track Spotify reported |
| `/love` | Save the last played track to loved tracks |
| `/loved [user]` | Loved tracks |
| `/weekly` | Last 7 days compared with the week before |
| `/profile [user]` | Profile, top items, followers and shouts |
| `/compare user` | Taste compatibility percentage |
| `/follow user` | Follow someone's listening |
| `/unfollow user` | Stop following |
| `/following` / `/followers` | Social graph lists |
| `/leaderboard [metric]` | Top listeners across the bot |
| `/neighbours` | People you follow with the closest taste |
| `/shout user message:…` | Public note on someone's profile |
| `/clearshouts confirm:true` | Delete shouts left on your profile |
| `/recommend` | New artists from your top genre |
| `/demo [range]` | Preview everything with generated sample data |
| `/privacy` | What is stored and how to delete it |
| `/help` | Command list |

Results are ephemeral (only you see them) by default. Add `public:true` to post
one in the channel.

Ranges are `4 weeks`, `6 months`, or `all time`.

## Social

There is a small Last.fm-ish layer on top of the stats:

- **Loved tracks** work like Last.fm loves: `/love` saves whatever played last,
  `/loved` lists them.
- **Follows** are one-way. `/follow`, `/unfollow`, `/following`, `/followers`.
- **Profiles** show top artist and track, scrobbles, listening time, streak,
  follower counts, loved count and the latest shouts.
- **Compatibility** compares two users’ top artists, tracks and genres. 100%
  means the same rotation.
- **Neighbours** ranks the people in your follow graph by that compatibility
  score. If you follow nobody, it falls back to six other linked users.
- **Leaderboard** ranks linked users by scrobbles, listening time or loved
  tracks. It is bot-wide, not per server, because the bot has no member intent.
- **Shouts** are short public notes left on a profile with `/shout`. They are
  visible in `/profile`, limited to 140 characters and capped at 50 per profile.
  `/clearshouts confirm:true` deletes the ones on your own profile.
- **Weekly** shows the last 7 days and the change from the week before.
- **Recommendations** search Spotify for artists in your top genre and hide the
  ones already in your top artists.

Social commands read stats live from Spotify, so both people need a linked
account. Results are ephemeral unless `public:true` is passed; `/shout` is
public by design.

## Discord setup

1. Create an application at <https://discord.com/developers/applications>.
2. Open **Bot**, reset the token, and put it in `DISCORD_TOKEN`.
3. No privileged intents are required.
4. Invite the bot with these scopes:
   ```text
   https://discord.com/oauth2/authorize?client_id=YOUR_APP_ID&scope=bot%20applications.commands&permissions=0
   ```

For instant slash-command registration while developing, set `DISCORD_GUILD_ID`
to your server id. Global commands can take a few minutes to appear.

## Spotify setup

1. Create an app at <https://developer.spotify.com/dashboard>.
2. Add this redirect URI exactly:
   ```text
   https://your-public-host/auth/callback
   ```
   `your-public-host` is `PUBLIC_BASE_URL`.
3. Put the client ID and secret in `SPOTIFY_CLIENT_ID` and
   `SPOTIFY_CLIENT_SECRET`.

The bot requests `user-top-read`, `user-read-recently-played`, and
`user-read-private`. It never asks for write access.

`PUBLIC_BASE_URL` must be reachable from the browser that opens the login link.
In production put the bot behind HTTPS; the callback carries an authorization
code.

## Run it

```bash
npm install
cp .env.example .env      # windows: copy .env.example .env
npm run dev
```

Or build and run:

```bash
npm run build
npm start
```

Docker:

```bash
docker compose up --build
```

The compose file publishes the callback server on `127.0.0.1:8791`; put your
reverse proxy in front of it and forward the public HTTPS host. The SQLite file
is in `./data`.

## Environment

| Variable | |
| --- | --- |
| `DISCORD_TOKEN` | Bot token. Required. |
| `DISCORD_GUILD_ID` | Optional; register commands in one guild immediately. |
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | Required for live mode. |
| `PUBLIC_BASE_URL` | Public HTTPS origin, no trailing slash. |
| `WEB_ORIGIN` | Comma-separated web origins allowed to call the social API. |
| `PORT` | Callback/health server port, default `8791`. |
| `DB_PATH` | SQLite path, default `./data/bot.db`. |
| `TOKEN_KEY` | Encrypts stored Spotify tokens with AES-256-GCM. Strongly recommended. |
| `HISTORY_LIMIT` | Plays kept per user, default `5000`. |

Node 24 or newer is required for the built-in `node:sqlite` module.

Without `TOKEN_KEY` the bot still works but stores tokens with a `plain:`
prefix. Do not run a public bot that way.

## How data is handled

- Tokens and play history are stored per Discord user id in SQLite.
- History is built from Spotify's `recently-played` endpoint, which only returns
  the last 50 plays. It grows as people use the bot.
- Social state is stored as well: follows, loved tracks and shouts. Linking a
  different Spotify account clears the previous plays.
- `/unlink confirm:true` deletes tokens, plays, follows, loved tracks and shouts
  for that Discord account. `/clearshouts` clears shouts on your profile only.
- `/privacy` repeats this in Discord.
- Nothing is posted to a channel unless `public:true` is passed, except
  `/shout`, which is public by design.

## Web social API

The same server that handles the Spotify callback also serves a small API for
the web app:

| Endpoint | |
| --- | --- |
| `GET /api/social/me?range=` | Linked profile, top items, history summary, social counts |
| `GET /api/social/leaderboard?metric=` | Top linked users |
| `GET /api/social/users` | Linked users, follow state |
| `GET /api/social/profile/:discordId?range=` | Any linked profile |
| `GET /api/social/recent` | Recent tracks with loved state |
| `GET /api/social/weekly` | This week's chart |
| `GET /api/social/compare/:discordId?range=` | Shared artists, tracks and genres |
| `POST /api/social/follow/:discordId` | Follow a user |
| `POST /api/social/unfollow/:discordId` | Unfollow |
| `POST /api/social/shout/:discordId` | Leave a shout (`{ "message": "…" }`) |
| `POST /api/social/love` | Love a recent track (`{ "trackId": "…" }`) |

Requests use the **web user's Spotify access token** as a bearer token. The bot
verifies it against Spotify's `/me`, maps that Spotify id to the Discord link,
and returns only data for that account. The web token is hashed for a five-minute
cache and is never stored.

Only origins listed in `WEB_ORIGIN` receive CORS headers. The API is rate
limited to 60 requests per minute per Spotify account. Writes are limited to
extends of the same social model as the Discord commands: follow, shout and love.

## Limits

- Spotify Development Mode allows 25 test users. Add each person in the Spotify
  dashboard or the API returns 403; the bot explains this.
- Audio features are not used. Obscurity and listening age come from popularity
  and release years, which are still available.
- The bot cannot read playback from private sessions, offline plays, or devices
  where Spotify does not report history.

## Tests

```bash
npm run typecheck
npm test
```

The tests cover history aggregation, streaks, range filtering, and token
encryption.

## Layout

```
src/
  index.ts      Discord client, command registration, shutdown
  config.ts     environment validation
  db.ts         SQLite schema and queries
  crypto.ts     AES-256-GCM token sealing
  spotify.ts    OAuth, refresh, API calls, mapping
  oauth.ts      callback and health server
  commands.ts   slash commands
  embeds.ts     Discord embeds
  history.ts    scrobbles, streaks, albums
  stats.ts      genre, age, obscurity
  social.ts     compatibility scoring
  demo.ts       generated sample data
```

## License

MIT.
