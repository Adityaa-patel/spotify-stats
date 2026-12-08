# spotify-stats

A visual reading of a Spotify library, built to look like a record sleeve rather
than a dashboard. Four views: a readout, rankings, listening habits, and a
printable card you can download as a PNG.

Sample data is generated locally, so the whole thing is explorable without an
account. Live mode talks to Spotify directly from the browser with OAuth PKCE —
there is no backend and no client secret.

## The look

Warm off-white paper text on near-black ink, an oversized serif for numbers and
headlines, mono labels, film grain, and one accent colour that shifts with your
top artist. Charts stay quiet; the album art does the talking. The share card is
a vinyl sleeve (square) or a thermal receipt (tall), drawn on a canvas so the
export matches the preview.

## Stack

- Vite + React 19 + TypeScript
- Tailwind CSS v4 with a small custom design layer
- Framer Motion for the range pill and the landing card
- Recharts for the sonic radar
- Hand-rolled SVG/CSS for the mood map and heatmap, and a canvas renderer for the
  PNG export

No UI kit, no component library, no backend.

## Run it

```bash
npm install
cp .env.example .env      # windows: copy .env.example .env
npm run dev
```

Open http://127.0.0.1:5173 and press **Try the sample library**.

`npm run build` type-checks and produces a static `dist/` folder.

## Live mode

1. Create an app at <https://developer.spotify.com/dashboard>.
2. Add these redirect URIs to the app (the exact host matters):
   - `http://127.0.0.1:5173/callback`
   - `http://localhost:5173/callback`
3. Copy the client ID into `.env`:

   ```bash
   VITE_SPOTIFY_CLIENT_ID=your_client_id_here
   ```

4. Restart `npm run dev`, then **Connect Spotify**.

You can also paste the client ID into the setup panel on the landing page; it is
stored in `localStorage` for that browser only.

Scopes requested: `user-top-read`, `user-read-recently-played`,
`user-library-read`, `user-read-email`, `user-read-private`.

The client ID is public by design in PKCE. Never put a client **secret** in a
`VITE_` variable — everything Vite inlines is shipped to the browser.

## What each view does

**Readout** — top genre, average release year (the “listening age”), an obscurity
score, the sonic radar, a mood map of top tracks, era distribution, and the genre
split.

**Rankings** — tracks, artists, and genres in the selected window. Tracks play a
preview where Spotify provides one; demo tracks use a short generated motif.

**Habits** — hour × weekday heatmap, weekday vs weekend split, peak hour, and how
much listening happens after 10 pm.

**Sleeve** — a canvas-rendered card in two formats (1080 × 1080 or 720 × 1280),
downloaded as PNG. Nothing leaves the browser.

All views follow the 4-week / 6-month / all-time switch, and the view + range are
kept in the URL hash (`#habits/long_term`).

## Data notes and limits

- **Audio features are deprecated for new Spotify apps.** When the
  `audio-features` endpoint is unavailable, the sonic profile is estimated from
  genre, release year, and popularity, and the UI says so. Demo data has real
  feature values.
- **Previews are often null.** The play button is disabled for live tracks
  without a preview. Demo tracks use a generated motif via Web Audio.
- **Live habits only know the last 50 plays.** Spotify does not expose full
  history to new apps; the heatmap is labelled accordingly. Top tracks/artists
  still use the full time ranges (up to 50 each).
- **Genres come from your top artists**, not tracks, because Spotify only exposes
  genres on artist objects.
- Tokens live in `localStorage`; disconnecting clears them. There is no server to
  store anything.
- API rate limits and 401s are shown as an inline error, not a crash.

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
    Heatmap.tsx           7 × 24 grid
    Wrapped.tsx           canvas card + download
  lib/
    demo.ts               seeded sample library and play history
    analyze.ts            aggregations, sonic profile, obscurity
    spotify.ts            PKCE, token refresh, API normalisation
    shareCard.ts          canvas renderer for both card styles
    palette.ts            deterministic art and accents
    format.ts             numbers, dates, labels
  hooks/usePreview.ts     audio element or generated motif
```

## Deploying

It is a static SPA, so any static host works. Add your deployed
`https://your-domain/callback` to the Spotify app, set
`VITE_SPOTIFY_CLIENT_ID` at build time, and configure the host to serve
`index.html` for unknown paths (needed for `/callback`).

## Credit

Built with the Spotify Web API. Not affiliated with Spotify. Demo artist and
track names are invented; artwork is generated.
