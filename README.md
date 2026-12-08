# spotify-stats

A visual read on a Spotify library: top artists, a sonic profile, listening
habits, a scrobble history, and a printable card. The layout is closer to a
record sleeve than a dashboard, but every number comes from your actual top
items and plays.

Sample data is generated in the browser, so the whole app works without an
account. Live mode uses Spotify's OAuth PKCE flow from the browser directly.
There is no backend and no client secret.

## Stack

Vite, React 19, TypeScript, Tailwind v4, Framer Motion for small transitions,
and Recharts for the radar. The mood map, heatmap grid, and PNG export are built
by hand with SVG/CSS/canvas.

## Run

```bash
npm install
cp .env.example .env      # windows: copy .env.example .env
npm run dev
```

Open http://127.0.0.1:5173 and press **Try the sample library**.

`npm run build` type-checks and writes a static `dist/` folder.

## Live mode

1. Create an app at <https://developer.spotify.com/dashboard>.
2. Add the redirect URIs you actually use. Both of these are common in dev:
   - `http://127.0.0.1:5173/callback`
   - `http://localhost:5173/callback`
3. Put the client ID in `.env`:

   ```bash
   VITE_SPOTIFY_CLIENT_ID=your_client_id_here
   ```

4. Restart `npm run dev`, then **Connect Spotify**.

You can also paste the client ID into the setup panel on the landing page. That
copy lives in `localStorage` for the browser you use.

Scopes: `user-top-read`, `user-read-recently-played`, `user-read-private`.

The client ID is public in PKCE. Never put a client secret in a `VITE_` variable;
Vite inlines those into the bundle.

### How login behaves

- Connect opens Spotify's account chooser, so you can pick a different account.
- The view and range you were on are restored after the redirect.
- Tokens are refreshed in the background. If refresh fails, the session is
  cleared and you are sent back to the landing screen.
- Disconnect clears the stored tokens after a confirmation.
- If the Spotify app is in Development Mode and the account is not on its
  allowlist, the error tells you to add it in the developer dashboard.
- A client ID must be 32 hex characters; the setup form checks that before
  saving.

## Views

**Readout** shows top genre, average release year, an obscurity score, the sonic
radar, a mood map, era distribution, and the genre split.

**Rankings** lists tracks, artists, and genres for the selected window. Tracks
play a preview when Spotify provides one. Demo tracks use a short generated motif.

**Habits** has the hour by weekday heatmap, weekend vs weekday split, peak hour,
and the share of late-night listening.

**History** is the Last.fm-style side: total scrobbles, listening time, current
and longest daily streaks, a per-day calendar, top albums, recent plays, artists
first seen in the last 30 days, and the track on repeat this week.

**Sleeve** renders a card to a canvas in two formats (1080 × 1080 or
720 × 1280) and downloads it as PNG. Nothing is uploaded.

The view and range stay in the URL hash, for example `#habits/long_term`.

## Caveats

- Spotify retired audio features for new apps. When `audio-features` is
  unavailable the sonic profile is estimated from genre, release year, and
  popularity, and the UI labels it. Demo data uses the real feature shape.
- Previews are often null now. The play button is disabled for live tracks
  without one. Demo tracks use a Web Audio motif instead.
- Live habits only know the last 50 plays. Spotify does not expose full history
  to new apps, so the heatmap is a recent snapshot. Top tracks and artists still
  use the full time ranges, up to 50 each.
- Live history is stored locally per Spotify account and grows as you open the
  app. It never leaves the browser. The History view has a button to clear it;
  disconnecting keeps it until you clear it.
- Genres come from top artists, because Spotify only puts genres on artists.
- Tokens are kept in `localStorage`. Disconnecting clears them.
- Rate limits and expired sessions show up as an inline error.

## Layout

```
src/
  App.tsx                 session, range, view, hash routing
  components/
    Landing.tsx           hero, demo CTA, live setup
    Header.tsx            nav, range switch, user
    Overview.tsx          metric cards + panels
    SonicRadar.tsx        Recharts radar
    MoodQuadrant.tsx      SVG valence × energy map
    Decades.tsx           era bars
    Rankings.tsx          tracks / artists / genres
    Habits.tsx            habit stats
    History.tsx           scrobbles, streaks, calendar, albums
    Heatmap.tsx           7 × 24 grid
    Wrapped.tsx           canvas card + download
  lib/
    demo.ts               seeded sample library and play history
    analyze.ts            aggregations, sonic profile, obscurity
    history.ts            local history, streaks, calendar
    spotify.ts            PKCE, token refresh, API normalisation
    shareCard.ts          canvas renderer for both card styles
    palette.ts            deterministic art and accents
    format.ts             numbers, dates, labels
  hooks/usePreview.ts     audio element or generated motif
```

## Deploying

Any static host works. Add your deployed `https://your-domain/callback` to the
Spotify app, set `VITE_SPOTIFY_CLIENT_ID` at build time, and configure the host
to serve `index.html` for unknown paths so `/callback` loads the app.

`vercel.json` has that rewrite plus the CSP and security headers used here. If
you deploy somewhere else, copy the headers. CI runs `npm ci`, `tsc --noEmit`,
and `npm run build` (`.github/workflows/ci.yml`).

## Notes

Built against the Spotify Web API. Not affiliated with Spotify. Demo artist and
track names are invented and the artwork is generated locally.
