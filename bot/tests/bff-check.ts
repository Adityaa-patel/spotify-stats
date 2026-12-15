/**
 * Integration checks for the web BFF (bot/src/web.ts) against a stubbed
 * Spotify upstream. Runs with tsx (`npm test` chains it after vitest)
 * because Vite cannot load the node:sqlite builtin used by db.ts.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const temp = mkdtempSync(path.join(tmpdir(), "spotbot-bff-"));
const webDist = path.join(temp, "web");
mkdirSync(path.join(webDist, "assets"), { recursive: true });
writeFileSync(path.join(webDist, "index.html"), "<!doctype html><title>app</title><div id=root></div>");
writeFileSync(path.join(webDist, "assets", "app.js"), "console.log('app');");

process.env.SPOTIFY_CLIENT_ID = "test-client";
process.env.SPOTIFY_CLIENT_SECRET = "test-secret";
process.env.TOKEN_KEY = "test-token-key";
process.env.DB_PATH = path.join(temp, "bot.db");
process.env.WEB_DIST = webDist;
delete process.env.PUBLIC_BASE_URL;
delete process.env.WEB_ORIGIN;

const realFetch = globalThis.fetch.bind(globalThis);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function main(): Promise<void> {
  const { startServer } = await import("../src/oauth");
  const db = await import("../src/db");

  // --- Spotify stub -------------------------------------------------------
  let generation = 0;
  let currentRefresh = "";
  let expiresIn = 3600;
  let failNextTop = false;
  let tokenRequests = 0;
  let refreshRequests = 0;
  let lastAuthorizeChallenge = "";
  const seenAuth: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization") ?? "";

    if (url === "https://accounts.spotify.com/api/token") {
      tokenRequests += 1;
      const body = new URLSearchParams(String(init?.body ?? ""));
      const grant = body.get("grant_type");
      if (grant === "authorization_code") {
        assert.equal(body.get("code"), "test-code");
        assert.equal(body.get("redirect_uri"), expectedRedirectUri);
        const verifier = body.get("code_verifier") ?? "";
        assert.ok(verifier.length >= 43, "PKCE verifier sent");
        const { createHash } = await import("node:crypto");
        const challenge = createHash("sha256").update(verifier).digest("base64url");
        assert.equal(challenge, lastAuthorizeChallenge, "PKCE challenge matches verifier");
        generation += 1;
        currentRefresh = `refresh-${generation}`;
        return jsonResponse({
          access_token: `access-${generation}`,
          refresh_token: currentRefresh,
          expires_in: expiresIn,
        });
      }
      if (grant === "refresh_token") {
        refreshRequests += 1;
        assert.equal(body.get("refresh_token"), currentRefresh, "refresh token rotates correctly");
        // A small delay widens the window for concurrent callers.
        await new Promise((resolve) => setTimeout(resolve, 30));
        generation += 1;
        currentRefresh = `refresh-${generation}`;
        return jsonResponse({
          access_token: `access-${generation}`,
          refresh_token: currentRefresh,
          expires_in: 3600,
        });
      }
      return jsonResponse({ error: "unsupported_grant_type" }, 400);
    }

    if (url === "https://api.spotify.com/v1/me") {
      seenAuth.push(auth);
      if (!auth.startsWith("Bearer access-")) return jsonResponse({ error: { status: 401 } }, 401);
      return jsonResponse({ id: "spotify-1", display_name: "Test Listener", images: [] });
    }

    if (url.startsWith("https://api.spotify.com/v1/me/top/tracks")) {
      seenAuth.push(auth);
      if (!auth.startsWith("Bearer access-")) return jsonResponse({ error: { status: 401 } }, 401);
      if (failNextTop) {
        failNextTop = false;
        return jsonResponse({ error: { status: 401, message: "revoked" } }, 401);
      }
      return jsonResponse({
        items: [
          {
            id: "t1",
            name: "Track",
            artists: [{ id: "a1", name: "Artist" }],
            album: { name: "Album", images: [] },
            popularity: 50,
            preview_url: null,
            duration_ms: 1000,
          },
        ],
      });
    }

    if (url.startsWith("https://api.spotify.com/v1/me/top/artists")) {
      seenAuth.push(auth);
      if (!auth.startsWith("Bearer access-")) return jsonResponse({ error: { status: 401 } }, 401);
      return jsonResponse({ items: [] });
    }

    return jsonResponse({ error: "unexpected upstream " + url }, 404);
  }) as typeof fetch;

  // --- server -------------------------------------------------------------
  const server = startServer({ port: 0 });
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const expectedRedirectUri = `${origin}/auth/web/callback`;

  try {
    // 1. Session info before login.
    const info1 = (await (await realFetch(`${origin}/api/web/session`)).json()) as Record<string, unknown>;
    assert.deepEqual(info1, {
      authenticated: false,
      configured: true,
      redirectUri: expectedRedirectUri,
      spotifyName: null,
    });

    // 2. Login redirects to Spotify with PKCE, state and the server callback.
    const login = await realFetch(`${origin}/auth/web/login`, { redirect: "manual" });
    assert.equal(login.status, 302);
    const location = login.headers.get("location") ?? "";
    const authorize = new URL(location);
    assert.equal(authorize.origin + authorize.pathname, "https://accounts.spotify.com/authorize");
    assert.equal(authorize.searchParams.get("client_id"), "test-client");
    assert.equal(authorize.searchParams.get("redirect_uri"), expectedRedirectUri);
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorize.searchParams.get("scope")?.includes("user-top-read"));
    assert.ok(!location.includes("test-secret"), "client secret never reaches the browser");
    lastAuthorizeChallenge = authorize.searchParams.get("code_challenge") ?? "";
    const state = authorize.searchParams.get("state") ?? "";

    // A mismatched state is rejected and does not set a cookie.
    const badCallback = await realFetch(`${origin}/auth/web/callback?code=test-code&state=wrong`, {
      redirect: "manual",
    });
    assert.equal(badCallback.status, 302);
    assert.equal(badCallback.headers.get("location"), "/?auth_error=failed");
    assert.equal(badCallback.headers.get("set-cookie"), null);

    // 3. Callback exchanges the code server-side and sets an HttpOnly cookie.
    const callback = await realFetch(`${origin}/auth/web/callback?code=test-code&state=${state}`, {
      redirect: "manual",
    });
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get("location"), "/");
    const setCookie = callback.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /spotify_stats_session=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Path=\//);
    const cookie = setCookie.split(";")[0];
    assert.ok(tokenRequests === 1, "one token exchange");

    // State is single-use: replaying the same callback fails.
    const replay = await realFetch(`${origin}/auth/web/callback?code=test-code&state=${state}`, {
      redirect: "manual",
    });
    assert.equal(replay.headers.get("location"), "/?auth_error=failed");
    assert.equal(replay.headers.get("set-cookie"), null);

    // 4. Session is authenticated with the cookie; no token data in the body.
    const info2 = (await (
      await realFetch(`${origin}/api/web/session`, { headers: { cookie } })
    ).json()) as Record<string, unknown>;
    assert.equal(info2.authenticated, true);
    assert.equal(info2.spotifyName, "Test Listener");
    assert.ok(!JSON.stringify(info2).includes("access-"), "access token not exposed to browser");

    // 5. Spotify proxy uses the server-held token; no cookie means 401.
    const noCookie = await realFetch(`${origin}/api/web/spotify/me/top/tracks?limit=1`);
    assert.equal(noCookie.status, 401);
    assert.equal(await noCookie.json().then((b) => (b as { error: string }).error), "Spotify session expired. Connect again.");

    const top = await realFetch(`${origin}/api/web/spotify/me/top/tracks?limit=1`, {
      headers: { cookie },
    });
    assert.equal(top.status, 200);
    const topBody = (await top.json()) as { items: Array<{ name: string }> };
    assert.equal(topBody.items[0].name, "Track");

    // Only allowlisted Spotify endpoints are proxied (including encoded dot
    // segments that fetch would otherwise normalise upstream).
    for (const bad of [
      "/api/web/spotify/albums/123",
      "/api/web/spotify/me/..%2F..%2Fsearch",
      "/api/web/spotify/me/%252e%252e/%252e%252e/albums",
    ]) {
      const response = await realFetch(`${origin}${bad}`, { headers: { cookie } });
      assert.equal(response.status, 400, `blocked: ${bad}`);
    }

    // 6. Social API accepts the session cookie (no bearer token in browser).
    const social = await realFetch(`${origin}/api/social/me?range=short_term`, {
      headers: { cookie },
    });
    assert.equal(social.status, 200);
    assert.deepEqual(await social.json(), { linked: false, spotifyName: "Test Listener" });

    // Cookie-authenticated writes from another origin are refused.
    const foreign = await realFetch(`${origin}/api/social/shout/target-1`, {
      method: "POST",
      headers: { cookie, origin: "http://evil.example", "content-type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });
    assert.equal(foreign.status, 403);

    // 7. A token rejected by Spotify (401) triggers one forced refresh + retry.
    const refreshesBefore = refreshRequests;
    failNextTop = true;
    const retried = await realFetch(`${origin}/api/web/spotify/me/top/tracks?limit=1`, {
      headers: { cookie },
    });
    assert.equal(retried.status, 200);
    assert.equal(refreshRequests, refreshesBefore + 1, "forced refresh after upstream 401");

    // 8. Expired token: concurrent requests share a single refresh.
    const logout1 = await realFetch(`${origin}/api/web/logout`, {
      method: "POST",
      headers: { cookie, origin },
    });
    assert.equal(logout1.status, 200);
    const afterLogout = (await (
      await realFetch(`${origin}/api/web/session`, { headers: { cookie } })
    ).json()) as { authenticated: boolean };
    assert.equal(afterLogout.authenticated, false, "logout clears the server session");

    expiresIn = 0;
    const login2 = await realFetch(`${origin}/auth/web/login`, { redirect: "manual" });
    const authorize2 = new URL(login2.headers.get("location") ?? "");
    lastAuthorizeChallenge = authorize2.searchParams.get("code_challenge") ?? "";
    const state2 = authorize2.searchParams.get("state") ?? "";
    const callback2 = await realFetch(`${origin}/auth/web/callback?code=test-code&state=${state2}`, {
      redirect: "manual",
    });
    const cookie2 = (callback2.headers.get("set-cookie") ?? "").split(";")[0];
    expiresIn = 3600;

    const refreshesBeforeConcurrent = refreshRequests;
    const [resA, resB] = await Promise.all([
      realFetch(`${origin}/api/web/spotify/me/top/tracks?limit=1`, { headers: { cookie: cookie2 } }),
      realFetch(`${origin}/api/web/spotify/me/top/artists?limit=1`, { headers: { cookie: cookie2 } }),
    ]);
    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);
    assert.equal(refreshRequests, refreshesBeforeConcurrent + 1, "single-flight refresh");

    // 9. Static app hosting + SPA fallback + traversal guard.
    const index = await realFetch(`${origin}/`);
    assert.equal(index.status, 200);
    assert.match(await index.text(), /<div id=root>/);
    assert.match(index.headers.get("content-security-policy") ?? "", /connect-src 'self'/);
    const spa = await realFetch(`${origin}/some/client/route`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /<div id=root>/);
    const asset = await realFetch(`${origin}/assets/app.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("cache-control") ?? "", /immutable/);
    const traversal = await realFetch(`${origin}/assets/..%2F..%2Fbot.db`);
    assert.equal(traversal.status, 404);

    // 10. Health stays available.
    const health = (await (await realFetch(`${origin}/health`)).json()) as { ok: boolean };
    assert.equal(health.ok, true);

    console.log("bff-check passed");
  } finally {
    globalThis.fetch = realFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.closeDatabase();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
