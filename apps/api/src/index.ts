import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import {
  ChangeSongRequestSchema,
  StartSessionRequestSchema,
  type SessionStateResponse,
} from "@ws/shared";
import { config, REPO_ROOT } from "./config.js";
import {
  sessionEvents,
  toSessionResponse,
  weatherSpotifyGraph,
} from "./agent/graph.js";
import { isOpenAiConfigured } from "./agent/llmFactory.js";
import { mcpRegistry } from "./agent/mcpRegistry.js";
import {
  clearDevSpotifyToken,
  createSpotifyAuthorizeUrl,
  exchangeSpotifyCode,
  loadDevSpotifyToken,
} from "./services/spotifyAuth.js";

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: [
    config.webOrigin,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ],
  credentials: true,
});

await app.register(rateLimit, {
  max: 120,
  timeWindow: "1 minute",
});

// Track latest session snapshots for fast SSE hydration and polling
const sessionSnapshots = new Map<string, SessionStateResponse>();

// Health check
app.get("/api/health", async () => {
  const token = await loadDevSpotifyToken();
  return {
    status: "ok",
    openaiConfigured: isOpenAiConfigured(),
    llmModel: config.llmModel,
    spotifyClientConfigured: Boolean(config.spotifyClientId && config.spotifyClientSecret),
    spotifyUserConnected: Boolean(token),
    maxSongsPerSession: config.maxSongsPerSession,
    mcpToolsLoaded: mcpRegistry.getToolNames(),
  };
});

// Single dev user Spotify OAuth 2.0 PKCE endpoints
app.get("/api/auth/spotify/status", async () => {
  const token = await loadDevSpotifyToken();
  return {
    connected: Boolean(token),
    expiresAt: token?.expiresAt ?? null,
    redirectUri: config.spotifyRedirectUri,
  };
});

app.get("/api/auth/spotify/login", async (_request, reply) => {
  const { url } = createSpotifyAuthorizeUrl();
  return reply.redirect(url);
});

app.get("/api/auth/spotify/callback", async (request, reply) => {
  const query = request.query as { code?: string; state?: string; error?: string };
  if (query.error) {
    return reply.redirect(
      `${config.webOrigin}/?spotify_error=${encodeURIComponent(query.error)}`
    );
  }
  if (!query.code || !query.state) {
    return reply.status(400).send({ error: "Missing OAuth code or state." });
  }

  try {
    await exchangeSpotifyCode(query.code, query.state);
    return reply.redirect(`${config.webOrigin}/?spotify_connected=1`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Spotify auth failed";
    return reply.redirect(
      `${config.webOrigin}/?spotify_error=${encodeURIComponent(message)}`
    );
  }
});

// Provides access token to the dev user's browser Web Playback SDK
app.get("/api/auth/spotify/token", async (_request, reply) => {
  const token = await loadDevSpotifyToken();
  if (!token) {
    return reply.status(401).send({ error: "Spotify dev account not connected." });
  }
  return { accessToken: token.accessToken, expiresAt: token.expiresAt };
});

app.post("/api/auth/spotify/logout", async () => {
  await clearDevSpotifyToken();
  return { connected: false };
});

// Start a new weather + Spotify LangGraph session
app.post("/api/sessions", async (request, reply) => {
  const parsed = StartSessionRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({
      error: "Invalid request payload",
      details: parsed.error.flatten(),
    });
  }

  const { location, latitude, longitude, deviceId } = parsed.data;
  const sessionId = crypto.randomUUID();

  const initialSnapshot: SessionStateResponse = {
    sessionId,
    locationQuery: location || `${latitude?.toFixed(2)}, ${longitude?.toFixed(2)}`,
    status: "running",
    topArtists: [],
    topTracks: [],
    playedTrackIds: [],
    maxSongsAllowed: config.maxSongsPerSession,
    remainingChanges: config.maxSongsPerSession,
    limitReached: false,
    playbackMode: "iframe_embed",
    languageFallbackUsed: false,
    llmMode: isOpenAiConfigured() ? "openai" : "heuristic_fallback",
    agentSteps: [
      {
        step: "init",
        label: "Starting Weather + Spotify LangGraph agent",
        status: "completed",
        timestamp: new Date().toISOString(),
      },
    ],
    updatedAt: new Date().toISOString(),
  };

  sessionSnapshots.set(sessionId, initialSnapshot);

  // Run LangGraph asynchronously so the client can subscribe to SSE immediately
  void (async () => {
    try {
      const result = await weatherSpotifyGraph.invoke(
        {
          sessionId,
          action: "start_session",
          locationQuery: location || "",
          latitude,
          longitude,
          deviceId,
          playedTrackIds: [],
          maxSongsAllowed: config.maxSongsPerSession,
          remainingChanges: config.maxSongsPerSession,
          limitReached: false,
          agentSteps: initialSnapshot.agentSteps,
          status: "running",
        },
        { configurable: { thread_id: sessionId } }
      );

      const snapshot = toSessionResponse(result);
      sessionSnapshots.set(sessionId, snapshot);
      sessionEvents.emit(`session:${sessionId}`, {
        event: "session_ready",
        data: snapshot,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Agent execution failed";
      const failedSnapshot: SessionStateResponse = {
        ...initialSnapshot,
        status: "error",
        error: message,
        updatedAt: new Date().toISOString(),
      };
      sessionSnapshots.set(sessionId, failedSnapshot);
      sessionEvents.emit(`session:${sessionId}`, {
        event: "session_error",
        data: failedSnapshot,
      });
    }
  })();

  return reply.status(202).send({
    sessionId,
    streamUrl: `/api/sessions/${sessionId}/stream`,
    session: initialSnapshot,
  });
});

// Stream live LangGraph agent progress & weather theme updates via SSE
app.get("/api/sessions/:id/stream", async (request, reply) => {
  const { id } = request.params as { id: string };
  const snapshot = sessionSnapshots.get(id);

  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": request.headers.origin || config.webOrigin,
    "Access-Control-Allow-Credentials": "true",
  });

  const sendEvent = (event: string, data: unknown) => {
    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  if (snapshot) {
    if (snapshot.status === "ready") {
      sendEvent("session_ready", snapshot);
      reply.raw.end();
      return;
    }
    if (snapshot.status === "error") {
      sendEvent("session_error", snapshot);
      reply.raw.end();
      return;
    }
    sendEvent("step", { steps: snapshot.agentSteps });
  }

  const listener = (msg: { event: string; data: unknown }) => {
    sendEvent(msg.event, msg.data);
    if (msg.event === "session_ready" || msg.event === "session_error") {
      cleanup();
      reply.raw.end();
    }
  };

  const heartbeat = setInterval(() => {
    reply.raw.write(": ping\n\n");
  }, 15_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    sessionEvents.off(`session:${id}`, listener);
  };

  sessionEvents.on(`session:${id}`, listener);
  request.raw.on("close", cleanup);
});

// Retrieve persisted session state from LangGraph checkpointer
app.get("/api/sessions/:id", async (request, reply) => {
  const { id } = request.params as { id: string };
  const snapshot = sessionSnapshots.get(id);
  if (!snapshot) {
    return reply.status(404).send({ error: "Session not found" });
  }
  return snapshot;
});

// Change song within the session (strictly enforces up to 3 total songs played)
app.post("/api/sessions/:id/change-song", async (request, reply) => {
  const { id } = request.params as { id: string };
  const existing = sessionSnapshots.get(id);
  if (!existing) {
    return reply.status(404).send({ error: "Session not found" });
  }

  const parsed = ChangeSongRequestSchema.safeParse(request.body ?? {});
  if (!parsed.success) {
    return reply.status(400).send({
      error: "Invalid change-song request",
      details: parsed.error.flatten(),
    });
  }

  const { trackId, mode, deviceId } = parsed.data;

  // Guard against switching to a new track when 3 songs have already been played
  const isAlreadyPlayedSelection =
    mode === "select" && Boolean(trackId) && existing.playedTrackIds.includes(trackId!);

  if (!isAlreadyPlayedSelection && existing.playedTrackIds.length >= existing.maxSongsAllowed) {
    return reply.status(409).send({
      code: "SONG_LIMIT_REACHED",
      error: `Limit reached: you can play up to ${existing.maxSongsAllowed} songs per location session. Enter a new location to start a fresh session!`,
      session: existing,
    });
  }

  try {
    const result = await weatherSpotifyGraph.invoke(
      {
        action: "change_song",
        requestedTrackId: trackId,
        changeMode: mode,
        deviceId,
      },
      { configurable: { thread_id: id } }
    );

    const updated = toSessionResponse(result);
    sessionSnapshots.set(id, updated);
    return updated;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to change song";
    return reply.status(400).send({ error: message });
  }
});

// Serve compiled React UI in production (single unified Railway service)
const webDistDir = path.join(REPO_ROOT, "apps", "web", "dist");
if (fs.existsSync(webDistDir)) {
  await app.register(fastifyStatic, {
    root: webDistDir,
    prefix: "/",
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.status(404).send({ error: "API route not found" });
    }
    return reply.sendFile("index.html");
  });
}

// Graceful shutdown
const shutdown = async () => {
  await mcpRegistry.close();
  await app.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Pre-warm MCP connections on boot (non-fatal if credentials aren't ready)
mcpRegistry.init().catch((err) => {
  app.log.warn({ err }, "MCP pre-warm deferred until first request");
});

await app.listen({ port: config.port, host: config.host });
console.log(`[api] Weather + Spotify LangGraph API running at http://${config.host}:${config.port}`);
