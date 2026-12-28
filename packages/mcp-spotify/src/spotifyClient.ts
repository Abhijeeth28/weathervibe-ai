import { FileTokenStore, type SpotifyUserToken, type TokenStore } from "./tokenStore.js";

interface SpotifyTokenApiResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

interface RawSpotifyImage {
  url: string;
  height?: number | null;
  width?: number | null;
}

interface RawSpotifyArtist {
  id: string;
  name: string;
  genres?: string[];
  popularity?: number;
  followers?: { total?: number };
  images?: RawSpotifyImage[];
  external_urls?: { spotify?: string };
}

interface RawSpotifyTrack {
  id: string;
  uri: string;
  name: string;
  duration_ms: number;
  popularity?: number;
  preview_url?: string | null;
  external_urls?: { spotify?: string };
  artists: Array<{ id: string; name: string }>;
  album: {
    name: string;
    images?: RawSpotifyImage[];
  };
}

interface RawSpotifyDevice {
  id: string | null;
  is_active: boolean;
  is_private_session: boolean;
  is_restricted: boolean;
  name: string;
  type: string;
  volume_percent: number | null;
}

export interface NormalizedTrackCandidate {
  id: string;
  uri: string;
  name: string;
  artistId: string;
  artistName: string;
  artistNames: string[];
  albumName: string;
  albumImageUrl?: string;
  durationMs: number;
  previewUrl?: string | null;
  embedUrl: string;
  externalUrl?: string;
  spotifyPopularity?: number;
  searchRank: number;
  sourceQuery: string;
}

export interface NormalizedArtistMetadata {
  id: string;
  name: string;
  imageUrl?: string;
  genres: string[];
  popularityScore?: number;
  popularitySource: "spotify" | "lastfm" | "hybrid_rank";
  followers?: number;
  externalUrl?: string;
}

export class SpotifyWebApiClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly lastFmApiKey?: string;
  private readonly tokenStore: TokenStore;

  private appToken: { accessToken: string; expiresAt: number } | null = null;

  constructor(opts?: {
    clientId?: string;
    clientSecret?: string;
    lastFmApiKey?: string;
    tokenStore?: TokenStore;
  }) {
    this.clientId = opts?.clientId || process.env.SPOTIFY_CLIENT_ID || "";
    this.clientSecret = opts?.clientSecret || process.env.SPOTIFY_CLIENT_SECRET || "";
    this.lastFmApiKey = opts?.lastFmApiKey || process.env.LASTFM_API_KEY || undefined;
    this.tokenStore = opts?.tokenStore || new FileTokenStore();
  }

  private async getAppAccessToken(): Promise<string> {
    if (this.appToken && Date.now() < this.appToken.expiresAt - 60_000) {
      return this.appToken.accessToken;
    }

    if (!this.clientId || !this.clientSecret) {
      throw new Error("SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are required.");
    }

    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "client_credentials" }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Spotify client_credentials auth failed (HTTP ${res.status}): ${text}`);
    }

    const data = (await res.json()) as SpotifyTokenApiResponse;
    this.appToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    return this.appToken.accessToken;
  }

  private async getValidUserAccessToken(): Promise<string | null> {
    const token = await this.tokenStore.getUserToken();
    if (!token) return null;

    if (Date.now() < token.expiresAt - 60_000) {
      return token.accessToken;
    }

    if (!token.refreshToken || !this.clientId) {
      return null;
    }

    const params = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
      client_id: this.clientId,
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
    };

    if (this.clientSecret) {
      headers.Authorization = `Basic ${Buffer.from(
        `${this.clientId}:${this.clientSecret}`
      ).toString("base64")}`;
    }

    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers,
      body: params,
    });

    if (!res.ok) {
      return null;
    }

    const refreshed = (await res.json()) as SpotifyTokenApiResponse;
    const updated: SpotifyUserToken = {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || token.refreshToken,
      expiresAt: Date.now() + refreshed.expires_in * 1000,
      scope: refreshed.scope || token.scope,
      tokenType: refreshed.token_type,
    };

    await this.tokenStore.saveUserToken(updated);
    return updated.accessToken;
  }

  private async getReadToken(): Promise<string> {
    const userToken = await this.getValidUserAccessToken();
    if (userToken) return userToken;
    return this.getAppAccessToken();
  }

  async searchTracks(
    query: string,
    limit = 10,
    market?: string
  ): Promise<{
    tracks: NormalizedTrackCandidate[];
    catalogSource: "spotify" | "itunes_fallback";
    notice?: string;
  }> {
    const token = await this.getReadToken();
    // Respect Spotify 2026 Dev Mode search limit max of 10
    const safeLimit = Math.max(1, Math.min(limit, 10));

    const url = new URL("https://api.spotify.com/v1/search");
    url.searchParams.set("q", query);
    url.searchParams.set("type", "track");
    url.searchParams.set("limit", String(safeLimit));
    if (market && /^[A-Z]{2}$/i.test(market)) {
      url.searchParams.set("market", market.toUpperCase());
    }

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const body = await res.text();
      if (res.status === 403) {
        const fallbackTracks = await this.searchTracksItunesFallback(query, safeLimit, market);
        return {
          tracks: fallbackTracks,
          catalogSource: "itunes_fallback",
          notice:
            "Spotify Web API returned HTTP 403 (Active Spotify Premium subscription required for the Developer App owner). Using Apple iTunes Search API audio previews as a live fallback until Premium is active on the developer account.",
        };
      }
      throw new Error(`Spotify search tracks failed (HTTP ${res.status}): ${body}`);
    }

    const data = (await res.json()) as { tracks?: { items?: RawSpotifyTrack[] } };
    const items = data.tracks?.items ?? [];

    const tracks = items
      .filter((t) => t && t.id && t.artists?.length > 0)
      .map((track, idx) => ({
        id: track.id,
        uri: track.uri,
        name: track.name,
        artistId: track.artists[0].id,
        artistName: track.artists[0].name,
        artistNames: track.artists.map((a) => a.name),
        albumName: track.album?.name ?? "",
        albumImageUrl: track.album?.images?.[0]?.url,
        durationMs: track.duration_ms,
        previewUrl: track.preview_url ?? null,
        embedUrl: `https://open.spotify.com/embed/track/${track.id}?utm_source=generator&theme=0`,
        externalUrl: track.external_urls?.spotify,
        spotifyPopularity: typeof track.popularity === "number" ? track.popularity : undefined,
        searchRank: idx + 1,
        sourceQuery: query,
      }));

    return { tracks, catalogSource: "spotify" };
  }

  private async searchTracksItunesFallback(
    query: string,
    limit: number,
    market?: string
  ): Promise<NormalizedTrackCandidate[]> {
    const url = new URL("https://itunes.apple.com/search");
    url.searchParams.set("term", query);
    url.searchParams.set("media", "music");
    url.searchParams.set("entity", "song");
    url.searchParams.set("limit", String(limit));
    if (market && /^[A-Z]{2}$/i.test(market)) {
      url.searchParams.set("country", market.toUpperCase());
    }

    const res = await fetch(url.toString());
    if (!res.ok) return [];

    const data = (await res.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistId?: number;
        artistName?: string;
        collectionName?: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
        previewUrl?: string;
        trackViewUrl?: string;
      }>;
    };

    return (data.results ?? [])
      .filter((r) => r.trackId && r.trackName && r.artistName)
      .map((r, idx) => {
        const id = `itunes_${r.trackId}`;
        const artistId = `itunes_artist_${r.artistId ?? r.artistName!.toLowerCase().replace(/\s+/g, "_")}`;
        const artwork = r.artworkUrl100?.replace("100x100bb", "400x400bb");
        return {
          id,
          uri: `itunes:track:${r.trackId}`,
          name: r.trackName!,
          artistId,
          artistName: r.artistName!,
          artistNames: [r.artistName!],
          albumName: r.collectionName || "Single",
          albumImageUrl: artwork,
          durationMs: r.trackTimeMillis || 210_000,
          previewUrl: r.previewUrl || null,
          embedUrl: "",
          externalUrl: r.trackViewUrl,
          spotifyPopularity: undefined,
          searchRank: idx + 1,
          sourceQuery: query,
        };
      });
  }

  async searchArtists(query: string, limit = 10): Promise<NormalizedArtistMetadata[]> {
    const token = await this.getReadToken();
    const safeLimit = Math.max(1, Math.min(limit, 10));

    const url = new URL("https://api.spotify.com/v1/search");
    url.searchParams.set("q", query);
    url.searchParams.set("type", "artist");
    url.searchParams.set("limit", String(safeLimit));

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Spotify search artists failed (HTTP ${res.status}): ${body}`);
    }

    const data = (await res.json()) as { artists?: { items?: RawSpotifyArtist[] } };
    const items = data.artists?.items ?? [];

    return items.map((artist) => ({
      id: artist.id,
      name: artist.name,
      imageUrl: artist.images?.[0]?.url,
      genres: artist.genres ?? [],
      popularityScore: typeof artist.popularity === "number" ? artist.popularity : undefined,
      popularitySource: typeof artist.popularity === "number" ? "spotify" : "hybrid_rank",
      followers: artist.followers?.total,
      externalUrl: artist.external_urls?.spotify,
    }));
  }

  private async fetchLastFmArtistScore(artistName: string): Promise<number | undefined> {
    if (!this.lastFmApiKey) return undefined;
    try {
      const url = new URL("https://ws.audioscrobbler.com/2.0/");
      url.searchParams.set("method", "artist.getinfo");
      url.searchParams.set("artist", artistName);
      url.searchParams.set("api_key", this.lastFmApiKey);
      url.searchParams.set("format", "json");

      const res = await fetch(url.toString());
      if (!res.ok) return undefined;
      const data = (await res.json()) as {
        artist?: { stats?: { listeners?: string } };
      };
      const listeners = Number(data.artist?.stats?.listeners ?? 0);
      if (!Number.isFinite(listeners) || listeners <= 0) return undefined;
      // Normalize listeners onto a 0-100 log scale (1M listeners ~ 85, 10M ~ 100)
      return Math.min(100, Math.round((Math.log10(listeners) / 7) * 100));
    } catch {
      return undefined;
    }
  }

  async getArtistsMetadata(artistIds: string[]): Promise<NormalizedArtistMetadata[]> {
    const uniqueIds = Array.from(
      new Set(artistIds.filter((id) => Boolean(id) && !id.startsWith("itunes_artist_")))
    ).slice(0, 20);
    if (uniqueIds.length === 0) return [];

    const token = await this.getReadToken();
    const rawArtists: RawSpotifyArtist[] = [];

    // Try batch endpoint first; fall back to individual artist fetches if Dev Mode restricts multi-get
    const batchRes = await fetch(
      `https://api.spotify.com/v1/artists?ids=${encodeURIComponent(uniqueIds.join(","))}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (batchRes.ok) {
      const data = (await batchRes.json()) as { artists?: Array<RawSpotifyArtist | null> };
      for (const a of data.artists ?? []) {
        if (a && a.id) rawArtists.push(a);
      }
    } else {
      const individual = await Promise.all(
        uniqueIds.slice(0, 10).map(async (id) => {
          const r = await fetch(`https://api.spotify.com/v1/artists/${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!r.ok) return null;
          return (await r.json()) as RawSpotifyArtist;
        })
      );
      for (const a of individual) {
        if (a && a.id) rawArtists.push(a);
      }
    }

    const enriched = await Promise.all(
      rawArtists.map(async (artist): Promise<NormalizedArtistMetadata> => {
        if (typeof artist.popularity === "number") {
          return {
            id: artist.id,
            name: artist.name,
            imageUrl: artist.images?.[0]?.url,
            genres: artist.genres ?? [],
            popularityScore: artist.popularity,
            popularitySource: "spotify",
            followers: artist.followers?.total,
            externalUrl: artist.external_urls?.spotify,
          };
        }

        const lastFmScore = await this.fetchLastFmArtistScore(artist.name);
        return {
          id: artist.id,
          name: artist.name,
          imageUrl: artist.images?.[0]?.url,
          genres: artist.genres ?? [],
          popularityScore: lastFmScore,
          popularitySource: typeof lastFmScore === "number" ? "lastfm" : "hybrid_rank",
          followers: artist.followers?.total,
          externalUrl: artist.external_urls?.spotify,
        };
      })
    );

    return enriched;
  }

  async getDevices(): Promise<{
    authenticated: boolean;
    devices: Array<{
      id: string;
      name: string;
      type: string;
      isActive: boolean;
      volumePercent: number | null;
    }>;
  }> {
    const userToken = await this.getValidUserAccessToken();
    if (!userToken) {
      return { authenticated: false, devices: [] };
    }

    const res = await fetch("https://api.spotify.com/v1/me/player/devices", {
      headers: { Authorization: `Bearer ${userToken}` },
    });

    if (!res.ok) {
      return { authenticated: true, devices: [] };
    }

    const data = (await res.json()) as { devices?: RawSpotifyDevice[] };
    const devices = (data.devices ?? [])
      .filter((d): d is RawSpotifyDevice & { id: string } => Boolean(d.id) && !d.is_restricted)
      .map((d) => ({
        id: d.id,
        name: d.name,
        type: d.type,
        isActive: d.is_active,
        volumePercent: d.volume_percent,
      }));

    return { authenticated: true, devices };
  }

  async playTrack(
    trackUri: string,
    deviceId?: string
  ): Promise<{
    played: boolean;
    mode: "spotify_connect" | "web_sdk" | "iframe_embed" | "audio_preview";
    deviceName?: string;
    message: string;
  }> {
    if (trackUri.startsWith("itunes:track:")) {
      return {
        played: true,
        mode: "audio_preview",
        message:
          "Spotify Web API returned HTTP 403 (Developer account requires Spotify Premium) — playing live fallback audio preview right in the UI.",
      };
    }

    const userToken = await this.getValidUserAccessToken();
    if (!userToken) {
      return {
        played: false,
        mode: "iframe_embed",
        message:
          "Spotify OAuth not connected yet — playing via Spotify Embed Player. Connect Spotify in the header for full Connect/Web SDK playback.",
      };
    }

    let targetDeviceId = deviceId;
    let targetDeviceName: string | undefined;

    if (!targetDeviceId) {
      const { devices } = await this.getDevices();
      const active = devices.find((d) => d.isActive) ?? devices[0];
      if (!active) {
        return {
          played: false,
          mode: "iframe_embed",
          message:
            "No active Spotify device detected — playing via Spotify Embed Player (open Spotify or allow browser playback to use Connect).",
        };
      }
      targetDeviceId = active.id;
      targetDeviceName = active.name;
    }

    const url = new URL("https://api.spotify.com/v1/me/player/play");
    url.searchParams.set("device_id", targetDeviceId);

    const res = await fetch(url.toString(), {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${userToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uris: [trackUri] }),
    });

    if (res.ok || res.status === 204) {
      return {
        played: true,
        mode: deviceId ? "web_sdk" : "spotify_connect",
        deviceName: targetDeviceName,
        message: targetDeviceName
          ? `Playing on Spotify device: ${targetDeviceName}`
          : "Playing via Spotify Web Playback SDK",
      };
    }

    const errText = await res.text();
    return {
      played: false,
      mode: "iframe_embed",
      message: `Spotify Connect returned HTTP ${res.status} (${errText.slice(0, 120)}) — falling back to Spotify Embed Player.`,
    };
  }

  async pausePlayback(deviceId?: string): Promise<{ paused: boolean; message: string }> {
    const userToken = await this.getValidUserAccessToken();
    if (!userToken) {
      return { paused: false, message: "Spotify OAuth not connected." };
    }

    const url = new URL("https://api.spotify.com/v1/me/player/pause");
    if (deviceId) url.searchParams.set("device_id", deviceId);

    const res = await fetch(url.toString(), {
      method: "PUT",
      headers: { Authorization: `Bearer ${userToken}` },
    });

    return {
      paused: res.ok || res.status === 204,
      message: res.ok || res.status === 204 ? "Playback paused." : `Pause failed (HTTP ${res.status}).`,
    };
  }
}
