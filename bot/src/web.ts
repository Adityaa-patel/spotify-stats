/**
 * Backend-for-frontend for the web app.
 *
 * The browser never sees Spotify tokens. Login runs the authorization-code
 * flow (with PKCE as well as the client secret) on this server, stores the
 * tokens encrypted in SQLite, and hands the browser only a random session id
 * in an HttpOnly cookie. Spotify API calls and social API calls are proxied
 * same-origin using that cookie.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { handleSocialApi } from "./api";
import { config, spotifyCredentialsConfigured } from "./config";
import { createSealer } from "./crypto";
import {
  createWebLoginState,
  createWebSession,
  consumeWebLoginState,
  deleteWebSession,
  getWebSession,
  purgeExpiredWebData,
  touchWebSession,
  updateWebSessionSecret,
  type WebSessionRow,
} from "./db";
import { fetchProfile, requestTokens, SpotifyApiError } from "./spotify";
import type { Tokens } from "./types";

const COOKIE_NAME = "spotify_stats_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;
const SPOTIFY_API = "https://api.spotify.com/v1";
const ACCOUNTS = "https://accounts.spotify.com";
const SCOPES = ["user-top-read", "user-read-recently-played", "user-read-private"];
const SPOTIFY_PREFIX = "/api/web/spotify";

// Built app CSP: scripts are same-origin files only; images/media come from
// Spotify's CDNs; fonts from Google Fonts (linked in index.html). No direct
// browser connections to Spotify — everything goes through this server.
const APP_CSP =
  "default-src 'self'; img-src 'self' data: https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self'; " +
  "font-src 'self' https://fonts.gstatic.com data:; connect-src 'self'; " +
  "media-src https://p.scdn.co https://*.scdn.co https://*.spotifycdn.com; " +
  "frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const sealer = createSealer(config.tokenKey);
const webSessionsRefresh = new Map<string, Promise<Tokens>>();

class WebAuthError extends Error {
  status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = "WebAuthError";
    this.status = status;
  }
}

interface SessionContext {
  idHash: string;
  session: WebSessionRow;
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function socketEncrypted(request: IncomingMessage): boolean {
  // `encrypted` exists on TLS sockets but not on net.Socket's type.
  return Boolean((request.socket as { encrypted?: boolean }).encrypted);
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

/** Origin the browser is using for this request. Loopback dev origins are
 *  trusted as-is (so the Vite proxy on :5173 yields :5173 redirect URIs);
 *  everywhere else PUBLIC_BASE_URL wins when configured. */
function originFor(request: IncomingMessage): string {
  const host = (request.headers.host ?? "").trim();
  const hostname = host.replace(/:\d+$/, "").toLowerCase();
  const forwarded = firstHeader(request.headers["x-forwarded-proto"])?.split(",")[0]?.trim().toLowerCase();
  const proto = forwarded === "https" || socketEncrypted(request) ? "https" : "http";
  if (host && isLoopbackHostname(hostname)) return `${proto}://${host}`;
  if (config.publicBaseUrl) return config.publicBaseUrl.replace(/\/+$/, "");
  if (host) return `${proto}://${host}`;
  return `http://localhost:${config.port}`;
}

function redirectUriFor(request: IncomingMessage): string {
  return `${originFor(request)}/auth/web/callback`;
}

function cookieIsSecure(request: IncomingMessage): boolean {
  const forwarded = firstHeader(request.headers["x-forwarded-proto"])?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "https" || socketEncrypted(request)) return true;
  const host = (request.headers.host ?? "").trim().toLowerCase();
  const hostname = host.replace(/:\d+$/, "");
  // Local dev over http (even with a tunnel configured for PUBLIC_BASE_URL)
  // must not get a Secure cookie, or the browser may discard it.
  if (isLoopbackHostname(hostname)) return false;
  return config.publicBaseUrl.startsWith("https://");
}

function readCookie(request: IncomingMessage, name: string): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sessionCookie(request: IncomingMessage, value: string, maxAgeSeconds: number): string {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (cookieIsSecure(request)) parts.push("Secure");
  return parts.join("; ");
}

function clearSessionCookie(request: IncomingMessage, response: ServerResponse): void {
  response.setHeader("Set-Cookie", sessionCookie(request, "", 0));
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...extraHeaders,
  });
  response.end(JSON.stringify(body));
}

function redirect(response: ServerResponse, location: string, extraHeaders: Record<string, string> = {}): void {
  response.writeHead(302, {
    location,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    ...extraHeaders,
  });
  response.end();
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function base64Url(buffer: Buffer): string {
  return buffer.toString("base64url");
}

export function sameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (typeof origin !== "string" || !origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/** Resolve the session cookie, sliding its expiry forward on use. */
function sessionFor(request: IncomingMessage): SessionContext | null {
  const raw = readCookie(request, COOKIE_NAME);
  if (!raw) return null;
  const idHash = sha256(raw);
  const session = getWebSession(idHash);
  if (!session) return null;
  touchWebSession(idHash, SESSION_TTL_MS);
  return { idHash, session };
}

function hasSessionCookie(request: IncomingMessage): boolean {
  return Boolean(readCookie(request, COOKIE_NAME));
}

function tokensForSession(session: WebSessionRow): Tokens | null {
  const tokens = sealer.open<Tokens>(session.secret);
  if (!tokens) return null;
  return tokens;
}

async function refreshSessionTokens(
  idHash: string,
  session: WebSessionRow,
  tokens: Tokens,
  force = false
): Promise<Tokens> {
  if (!tokens.refreshToken) {
    deleteWebSession(idHash);
    throw new WebAuthError("Spotify session expired. Connect again.", 401);
  }

  const inFlight = webSessionsRefresh.get(idHash);
  if (inFlight) return inFlight;

  const task = (async (): Promise<Tokens> => {
    try {
      const refreshed = await requestTokens({
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken as string,
      });
      const next: Tokens = {
        ...refreshed,
        refreshToken: refreshed.refreshToken ?? tokens.refreshToken,
      };

      if (updateWebSessionSecret(idHash, session.secret, sealer.seal(next))) {
        return next;
      }

      // The sealed blob changed under us (a parallel refresh, or the
      // session was replaced). Adopt fresh stored tokens; drop if gone.
      const current = getWebSession(idHash);
      if (!current) throw new WebAuthError("Spotify session expired. Connect again.", 401);
      const currentTokens = tokensForSession(current);
      if (currentTokens && (currentTokens.expiresAt > Date.now() + 60_000 || currentTokens.accessToken !== tokens.accessToken)) {
        return currentTokens;
      }
      if (!force) return next;
      return next;
    } catch (error) {
      if (error instanceof WebAuthError) throw error;
      if (error instanceof SpotifyApiError) {
        if (error.status === 400 || error.status === 401) {
          deleteWebSession(idHash);
          throw new WebAuthError("Spotify session expired. Connect again.", 401);
        }
        if (error.status === 429) {
          throw new WebAuthError("Spotify rate limit hit. Try again shortly.", 429);
        }
        throw new WebAuthError("Spotify is not responding right now.", 502);
      }
      // Network errors / timeouts from fetch: keep the session, let the
      // caller retry later rather than logging the user out.
      throw new WebAuthError("Could not reach Spotify. Try again.", 502);
    }
  })().finally(() => {
    webSessionsRefresh.delete(idHash);
  });

  webSessionsRefresh.set(idHash, task);
  return task;
}

async function accessTokenFor(
  context: SessionContext,
  force = false
): Promise<{ token: string; session: WebSessionRow }> {
  let session = context.session;
  let tokens = tokensForSession(session);
  if (!tokens) {
    deleteWebSession(context.idHash);
    throw new WebAuthError("Spotify session expired. Connect again.", 401);
  }
  if (!force && Date.now() < tokens.expiresAt - 60_000) {
    return { token: tokens.accessToken, session };
  }

  try {
    const next = await refreshSessionTokens(context.idHash, session, tokens, force);
    return { token: next.accessToken, session };
  } catch (error) {
    if (error instanceof WebAuthError && error.status === 401) throw error;
    throw error;
  }
}

/* ------------------------------------------------------------------ routes */

export function handleWebLogin(request: IncomingMessage, response: ServerResponse): void {
  if ((request.method ?? "GET").toUpperCase() !== "GET") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  if (!spotifyCredentialsConfigured()) {
    redirect(response, "/?auth_error=not_configured");
    return;
  }

  dbPurge();
  const state = randomBytes(24).toString("hex");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  const redirectUri = redirectUriFor(request);

  createWebLoginState(state, verifier, redirectUri, STATE_TTL_MS);

  const params = new URLSearchParams({
    client_id: config.spotifyClientId,
    response_type: "code",
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SCOPES.join(" "),
    state,
    show_dialog: "true",
  });
  redirect(response, `${ACCOUNTS}/authorize?${params.toString()}`);
}

function dbPurge(): void {
  try {
    purgeExpiredWebData();
  } catch {
    /* best effort */
  }
}

function failedLogin(response: ServerResponse, code: string): void {
  redirect(response, `/?auth_error=${encodeURIComponent(code)}`);
}

export async function handleWebCallback(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL
): Promise<void> {
  const error = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  // Always consume the state, including on error callbacks (single use).
  const stateRow = state ? consumeWebLoginState(state) : null;

  if (error) {
    failedLogin(response, error === "access_denied" ? "access_denied" : "failed");
    return;
  }
  if (!code || !stateRow) {
    failedLogin(response, "failed");
    return;
  }
  if (!spotifyCredentialsConfigured()) {
    failedLogin(response, "not_configured");
    return;
  }

  try {
    const tokens = await requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: stateRow.redirectUri,
      code_verifier: stateRow.verifier,
    });
    const profile = await fetchProfile(tokens.accessToken);

    dbPurge();
    const rawId = randomBytes(32).toString("base64url");
    createWebSession(sha256(rawId), profile.id, profile.displayName, sealer.seal(tokens), SESSION_TTL_MS);
    redirect(response, "/", {
      "set-cookie": sessionCookie(request, rawId, Math.floor(SESSION_TTL_MS / 1000)),
    });
  } catch (caught) {
    console.error("[web] login exchange failed", caught instanceof Error ? caught.message : caught);
    failedLogin(response, "failed");
  }
}

export function handleWebSessionInfo(request: IncomingMessage, response: ServerResponse): void {
  const context = sessionFor(request);
  sendJson(response, 200, {
    authenticated: Boolean(context),
    configured: spotifyCredentialsConfigured(),
    redirectUri: redirectUriFor(request),
    spotifyName: context?.session.displayName ?? null,
  });
}

export function handleWebLogout(request: IncomingMessage, response: ServerResponse): void {
  if ((request.method ?? "GET").toUpperCase() !== "POST") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  if (!sameOrigin(request)) {
    sendJson(response, 403, { error: "Cross-origin request refused." });
    return;
  }
  const context = sessionFor(request);
  if (context) deleteWebSession(context.idHash);
  clearSessionCookie(request, response);
  sendJson(response, 200, { ok: true });
}

const SPOTIFY_PATH_RE = /^\/(me|artists|audio-features)(\/|$)/;

async function upstreamFetch(
  pathWithQuery: string,
  token: string
): Promise<Response> {
  return fetch(`${SPOTIFY_API}${pathWithQuery}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });
}

export async function handleWebSpotify(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL
): Promise<void> {
  if ((request.method ?? "GET").toUpperCase() !== "GET") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }
  if (!sameOrigin(request)) {
    sendJson(response, 403, { error: "Cross-origin request refused." });
    return;
  }
  const context = sessionFor(request);
  if (!context) {
    sendJson(response, 401, { error: "Spotify session expired. Connect again." });
    return;
  }

  const rawSuffix = url.pathname.slice(SPOTIFY_PREFIX.length) || "/";
  let suffix: string;
  try {
    // Decode before validating: percent-encoded dot segments (`%2e%2e`) are
    // normalised by WHATWG URL when fetching upstream, which would let them
    // climb out of the allowlisted path prefixes.
    suffix = decodeURIComponent(rawSuffix);
  } catch {
    sendJson(response, 400, { error: "Unsupported Spotify endpoint." });
    return;
  }
  if (
    suffix.length > 1024 ||
    !SPOTIFY_PATH_RE.test(suffix) ||
    suffix.includes("..") ||
    suffix.includes("\\") ||
    suffix.includes("//") ||
    suffix.includes("?") ||
    suffix.includes("#") ||
    suffix.includes("%") ||
    suffix.includes("\0")
  ) {
    sendJson(response, 400, { error: "Unsupported Spotify endpoint." });
    return;
  }
  const target = `${suffix}${url.search}`;

  try {
    let { token } = await accessTokenFor(context);
    let upstream: Response;
    try {
      upstream = await upstreamFetch(target, token);
    } catch {
      throw new WebAuthError("Spotify is not responding right now.", 502);
    }

    if (upstream.status === 401) {
      // Rejected despite the local expiry check: force one refresh with the
      // current stored blob and retry once.
      context.session = getWebSession(context.idHash) ?? context.session;
      ({ token } = await accessTokenFor(context, true));
      try {
        upstream = await upstreamFetch(target, token);
      } catch {
        throw new WebAuthError("Spotify is not responding right now.", 502);
      }
      if (upstream.status === 401) {
        deleteWebSession(context.idHash);
        clearSessionCookie(request, response);
        sendJson(response, 401, { error: "Spotify session expired. Connect again." });
        return;
      }
    }

    const body = await upstream.text();
    if (upstream.status === 429) {
      const retry = Number(upstream.headers.get("retry-after") ?? "2");
      const seconds = Number.isFinite(retry) ? retry : 2;
      sendJson(
        response,
        429,
        { error: `Spotify rate limit hit. Try again in ${seconds}s.` },
        { "retry-after": String(seconds) }
      );
      return;
    }

    response.writeHead(upstream.status, {
      "content-type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    response.end(body);
  } catch (error) {
    if (error instanceof WebAuthError) {
      if (error.status === 401) clearSessionCookie(request, response);
      sendJson(response, error.status, { error: error.message });
      return;
    }
    console.error("[web] spotify proxy failed", error);
    sendJson(response, 500, { error: "Something went wrong." });
  }
}

/**
 * Try cookie auth for `/api/social/*`. Returns true when the request was
 * handled (session present), false when the caller should fall back to the
 * bearer-token path (external API clients).
 */
export function routeWebSocial(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL
): boolean {
  const context = sessionFor(request);
  if (!context) {
    if (hasSessionCookie(request) && !request.headers.authorization) {
      clearSessionCookie(request, response);
      sendJson(response, 401, { error: "Spotify session expired. Connect again." });
      return true;
    }
    return false;
  }

  const method = (request.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !sameOrigin(request)) {
    sendJson(response, 403, { error: "Cross-origin request refused." });
    return true;
  }

  void handleSocialApi(request, response, url, {
    spotifyId: context.session.spotifyId,
    name: context.session.displayName,
  }).catch((error: unknown) => {
    console.error("[web] social handler failed", error);
    if (!response.headersSent) sendJson(response, 500, { error: "Something went wrong." });
  });
  return true;
}

/* ------------------------------------------------------------- static app */

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string
): void {
  const extension = path.extname(filePath).toLowerCase();
  const isHtml = extension === ".html";
  response.writeHead(200, {
    "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
    "content-length": statSync(filePath).size,
    "cache-control": isHtml
      ? "no-cache"
      : filePath.includes(`${path.sep}assets${path.sep}`)
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "content-security-policy": APP_CSP,
  });
  if ((request.method ?? "GET").toUpperCase() === "HEAD") {
    response.end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

/**
 * Serve the built web app from `config.webDist` when it exists. Returns true
 * if a response was sent. Missing files with an extension get a plain 404;
 * extension-less paths fall back to index.html for client-side routing.
 */
export function serveWebApp(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL
): boolean {
  const method = (request.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  const webDist = config.webDist;
  const indexPath = path.join(webDist, "index.html");
  if (!existsSync(indexPath)) return false;

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    response.end("bad request");
    return true;
  }
  if (pathname === "/health" || pathname.startsWith("/auth/") || pathname.startsWith("/api/")) {
    return false;
  }

  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = path.resolve(webDist, relative);
  if (candidate !== webDist && !candidate.startsWith(webDist + path.sep)) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("not found");
    return true;
  }

  try {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      sendFile(request, response, candidate);
      return true;
    }
  } catch {
    /* fall through to 404 */
  }

  if (!path.extname(relative)) {
    sendFile(request, response, indexPath);
    return true;
  }

  response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  response.end("not found");
  return true;
}
