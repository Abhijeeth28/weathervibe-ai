import crypto from "node:crypto";
import fs from "node:fs/promises";
import { config } from "../config.js";

export interface StoredSpotifyToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
  tokenType?: string;
}

const SPOTIFY_SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
].join(" ");

interface PendingPkce {
  codeVerifier: string;
  createdAt: number;
}

const pendingAuth = new Map<string, PendingPkce>();

function base64UrlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createSpotifyAuthorizeUrl(): { url: string; state: string } {
  if (!config.spotifyClientId) {
    throw new Error("SPOTIFY_CLIENT_ID is not configured in .env");
  }

  const state = base64UrlEncode(crypto.randomBytes(16));
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(
    crypto.createHash("sha256").update(codeVerifier).digest()
  );

  // Clean stale auth states (>15 min)
  const now = Date.now();
  for (const [k, v] of pendingAuth.entries()) {
    if (now - v.createdAt > 15 * 60_000) pendingAuth.delete(k);
  }
  pendingAuth.set(state, { codeVerifier, createdAt: now });

  const url = new URL("https://accounts.spotify.com/authorize");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.spotifyClientId);
  url.searchParams.set("scope", SPOTIFY_SCOPES);
  url.searchParams.set("redirect_uri", config.spotifyRedirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", codeChallenge);

  return { url: url.toString(), state };
}

export async function exchangeSpotifyCode(
  code: string,
  state: string
): Promise<StoredSpotifyToken> {
  const entry = pendingAuth.get(state);
  if (!entry) {
    throw new Error("Invalid or expired OAuth state. Please try connecting Spotify again.");
  }
  pendingAuth.delete(state);

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.spotifyRedirectUri,
    client_id: config.spotifyClientId,
    code_verifier: entry.codeVerifier,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (config.spotifyClientSecret) {
    headers.Authorization = `Basic ${Buffer.from(
      `${config.spotifyClientId}:${config.spotifyClientSecret}`
    ).toString("base64")}`;
  }

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers,
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Spotify OAuth token exchange failed (HTTP ${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
    token_type?: string;
  };

  const token: StoredSpotifyToken = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    scope: data.scope,
    tokenType: data.token_type,
  };

  await saveDevSpotifyToken(token);
  return token;
}

export async function saveDevSpotifyToken(token: StoredSpotifyToken): Promise<void> {
  await fs.writeFile(config.spotifyTokenFile, JSON.stringify(token, null, 2), {
    encoding: "utf-8",
    mode: 0o600,
  });
}

export async function loadDevSpotifyToken(): Promise<StoredSpotifyToken | null> {
  try {
    const raw = await fs.readFile(config.spotifyTokenFile, "utf-8");
    const parsed = JSON.parse(raw) as StoredSpotifyToken;
    if (!parsed.accessToken || !parsed.expiresAt) return null;

    if (Date.now() < parsed.expiresAt - 60_000) {
      return parsed;
    }

    if (!parsed.refreshToken) return null;

    // Transparently refresh
    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: parsed.refreshToken,
      client_id: config.spotifyClientId,
    });
    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
    };
    if (config.spotifyClientSecret) {
      headers.Authorization = `Basic ${Buffer.from(
        `${config.spotifyClientId}:${config.spotifyClientSecret}`
      ).toString("base64")}`;
    }

    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers,
      body: params,
    });
    if (!res.ok) return null;

    const refreshed = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope?: string;
      token_type?: string;
    };

    const updated: StoredSpotifyToken = {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || parsed.refreshToken,
      expiresAt: Date.now() + refreshed.expires_in * 1000,
      scope: refreshed.scope || parsed.scope,
      tokenType: refreshed.token_type,
    };
    await saveDevSpotifyToken(updated);
    return updated;
  } catch {
    return null;
  }
}

export async function clearDevSpotifyToken(): Promise<void> {
  try {
    await fs.unlink(config.spotifyTokenFile);
  } catch {
    // ignore
  }
}
