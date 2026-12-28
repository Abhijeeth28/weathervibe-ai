import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "../../..");

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

export const config = {
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || "127.0.0.1",
  webOrigin: process.env.WEB_ORIGIN || "http://127.0.0.1:5173",
  openaiApiKey: (process.env.OPENAI_API_KEY || "").trim(),
  llmProvider: (process.env.LLM_PROVIDER || "openai").trim().toLowerCase(),
  llmModel: (process.env.LLM_MODEL || "gpt-4o-mini").trim(),
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || "").trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || "").trim(),
  spotifyRedirectUri: (
    process.env.SPOTIFY_REDIRECT_URI ||
    "http://127.0.0.1:3001/api/auth/spotify/callback"
  ).trim(),
  spotifyTokenFile:
    process.env.SPOTIFY_TOKEN_FILE || path.join(REPO_ROOT, ".spotify-token.json"),
  lastFmApiKey: (process.env.LASTFM_API_KEY || "").trim(),
  maxSongsPerSession: Math.max(1, Number(process.env.MAX_SONGS_PER_SESSION || 3)),
};
