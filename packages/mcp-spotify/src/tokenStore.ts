import fs from "node:fs/promises";
import path from "node:path";

export interface SpotifyUserToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scope?: string;
  tokenType?: string;
}

/**
 * Pluggable token storage interface.
 * v1 uses FileTokenStore for the single dev user; swap to RedisTokenStore for multi-user scaling.
 */
export interface TokenStore {
  getUserToken(): Promise<SpotifyUserToken | null>;
  saveUserToken(token: SpotifyUserToken): Promise<void>;
  clearUserToken(): Promise<void>;
}

export class FileTokenStore implements TokenStore {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath =
      filePath ||
      process.env.SPOTIFY_TOKEN_FILE ||
      path.resolve(process.cwd(), ".spotify-token.json");
  }

  async getUserToken(): Promise<SpotifyUserToken | null> {
    try {
      const raw = await fs.readFile(this.filePath, "utf-8");
      const parsed = JSON.parse(raw) as SpotifyUserToken;
      if (!parsed.accessToken || !parsed.expiresAt) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async saveUserToken(token: SpotifyUserToken): Promise<void> {
    await fs.writeFile(this.filePath, JSON.stringify(token, null, 2), {
      encoding: "utf-8",
      mode: 0o600,
    });
  }

  async clearUserToken(): Promise<void> {
    try {
      await fs.unlink(this.filePath);
    } catch {
      // Ignore if file does not exist
    }
  }
}
