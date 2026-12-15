import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { handleSocialApi } from "./api";
import { config, spotifyConfigured } from "./config";
import { completeLink, discardState, SpotifyApiError } from "./spotify";
import {
  handleWebCallback,
  handleWebLogin,
  handleWebLogout,
  handleWebSessionInfo,
  handleWebSpotify,
  routeWebSocial,
  serveWebApp,
} from "./web";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char] as string));
}

function page(title: string, body: string, status = 200): { status: number; html: string } {
  return {
    status,
    html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #08080b; color: #f3eee2;
    font: 15px/1.6 ui-sans-serif, system-ui, sans-serif; }
  main { width: min(480px, calc(100vw - 40px)); border: 1px solid #26262e;
    border-radius: 16px; padding: 28px; background: #101014; }
  h1 { margin: 0 0 8px; font: 400 30px/1.1 Georgia, serif; }
  p { color: #8f8d99; margin: 0 0 14px; }
  code { color: #b7f0a1; }
  a { color: #b7f0a1; }
</style>
</head>
<body><main><h1>${escapeHtml(title)}</h1>${body}</main></body>
</html>`,
  };
}

function send(request: IncomingMessage, response: ServerResponse, status: number, contentType: string, body: string): void {
  if (response.headersSent) {
    response.end();
    return;
  }
  response.writeHead(status, {
    "content-type": contentType,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

function plain(request: IncomingMessage, response: ServerResponse, status: number, body: string): void {
  send(request, response, status, "text/plain; charset=utf-8", body);
}

export function createHandler() {
  return async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://localhost");

    if (url.pathname === "/health") {
      send(
        request,
        response,
        200,
        "application/json",
        JSON.stringify({ ok: true, spotify: spotifyConfigured() })
      );
      return;
    }

    // Web app BFF: login, session cookie, Spotify proxy.
    if (url.pathname === "/auth/web/login") {
      handleWebLogin(request, response);
      return;
    }
    if (url.pathname === "/auth/web/callback") {
      await handleWebCallback(request, response, url);
      return;
    }
    if (url.pathname === "/api/web/session") {
      handleWebSessionInfo(request, response);
      return;
    }
    if (url.pathname === "/api/web/logout") {
      handleWebLogout(request, response);
      return;
    }
    if (url.pathname === "/api/web/spotify" || url.pathname.startsWith("/api/web/spotify/")) {
      await handleWebSpotify(request, response, url);
      return;
    }

    if (url.pathname.startsWith("/api/social/")) {
      // Same-origin web app: cookie session. External clients: bearer token.
      if (!routeWebSocial(request, response, url)) {
        await handleSocialApi(request, response, url);
      }
      return;
    }

    if (url.pathname === "/auth/callback") {
      if (!spotifyConfigured()) {
        const result = page("Not configured", "<p>This bot is missing its Spotify credentials.</p>", 503);
        send(request, response, result.status, "text/html; charset=utf-8", result.html);
        return;
      }

      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");

      if (error) {
        // Burn the state on error paths too, so it cannot be replayed later.
        if (state) discardState(state);
        const message = error === "access_denied" ? "Spotify access was cancelled." : `Spotify returned ${escapeHtml(error)}.`;
        const result = page("Login cancelled", `<p>${message}</p><p>You can close this tab and try again from Discord.</p>`, 400);
        send(request, response, result.status, "text/html; charset=utf-8", result.html);
        return;
      }

      if (!code || !state) {
        const result = page("Missing code", "<p>This callback is incomplete. Start again with <code>/link</code>.</p>", 400);
        send(request, response, result.status, "text/html; charset=utf-8", result.html);
        return;
      }

      void completeLink(code, state)
        .then((profile) => {
          const result = page(
            "Spotify connected",
            `<p>Linked as <strong>${escapeHtml(profile.displayName)}</strong>.</p>
             <p>Close this tab and return to Discord. Run <code>/stats</code> to see your listening.</p>`
          );
          send(request, response, result.status, "text/html; charset=utf-8", result.html);
        })
        .catch((caught: unknown) => {
          const message =
            caught instanceof SpotifyApiError
              ? caught.message
              : "The Spotify link could not be completed.";
          const result = page("Link failed", `<p>${escapeHtml(message)}</p><p>Run <code>/link</code> again from Discord.</p>`, 400);
          send(request, response, result.status, "text/html; charset=utf-8", result.html);
        });
      return;
    }

    if (serveWebApp(request, response, url)) return;
    plain(request, response, 404, "not found");
  };
}

export function startServer(options: { port?: number } = {}): Server {
  const handle = createHandler();
  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      console.error("[http] request failed", error);
      if (!response.headersSent) {
        plain(request, response, 500, "something went wrong");
      } else {
        response.end();
      }
    });
  });

  const port = options.port ?? config.port;
  server.listen(port, "0.0.0.0", () => {
    const address = server.address();
    const actualPort = address && typeof address === "object" ? address.port : port;
    console.log(`[http] listening on :${actualPort}`);
  });
  server.on("error", (error) => {
    console.error("[http] server error", error);
  });

  return server;
}
