import { createServer, type Server } from "node:http";
import { handleSocialApi } from "./api";
import { config, spotifyConfigured } from "./config";
import { completeLink, discardState, SpotifyApiError } from "./spotify";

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

export function startServer(): Server {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", config.publicBaseUrl || `http://localhost:${config.port}`);

    const send = (status: number, contentType: string, body: string): void => {
      response.writeHead(status, {
        "content-type": contentType,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "no-referrer",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'",
      });
      response.end(body);
    };

    if (url.pathname === "/health") {
      send(200, "application/json", JSON.stringify({ ok: true, spotify: spotifyConfigured() }));
      return;
    }

    if (url.pathname.startsWith("/api/social/")) {
      void handleSocialApi(request, response, url);
      return;
    }

    if (url.pathname !== "/auth/callback") {
      send(404, "text/plain", "not found");
      return;
    }

    if (!spotifyConfigured()) {
      const result = page("Not configured", "<p>This bot is missing its Spotify credentials.</p>", 503);
      send(result.status, "text/html; charset=utf-8", result.html);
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
      send(result.status, "text/html; charset=utf-8", result.html);
      return;
    }

    if (!code || !state) {
      const result = page("Missing code", "<p>This callback is incomplete. Start again with <code>/link</code>.</p>", 400);
      send(result.status, "text/html; charset=utf-8", result.html);
      return;
    }

    void completeLink(code, state)
      .then((profile) => {
        const result = page(
          "Spotify connected",
          `<p>Linked as <strong>${escapeHtml(profile.displayName)}</strong>.</p>
           <p>Close this tab and return to Discord. Run <code>/stats</code> to see your listening.</p>`
        );
        send(result.status, "text/html; charset=utf-8", result.html);
      })
      .catch((caught: unknown) => {
        const message =
          caught instanceof SpotifyApiError
            ? caught.message
            : "The Spotify link could not be completed.";
        const result = page("Link failed", `<p>${escapeHtml(message)}</p><p>Run <code>/link</code> again from Discord.</p>`, 400);
        send(result.status, "text/html; charset=utf-8", result.html);
      });
  });

  server.listen(config.port, "0.0.0.0", () => {
    console.log(`[oauth] listening on :${config.port}`);
  });
  server.on("error", (error) => {
    console.error("[oauth] server error", error);
  });

  return server;
}
