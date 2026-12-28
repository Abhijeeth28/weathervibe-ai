import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { SpotifyWebApiClient } from "./spotifyClient.js";

const spotify = new SpotifyWebApiClient();

const server = new McpServer({
  name: "spotify-mcp",
  version: "1.0.0",
});

server.tool(
  "spotify_search_tracks",
  "Search Spotify tracks using the official Spotify Web API (clamped to limit<=10 for 2026 Dev Mode compatibility).",
  {
    query: z.string().min(1).describe("Weather and language filtered search query"),
    limit: z.number().int().min(1).max(10).default(10),
    market: z.string().optional().describe("ISO 3166-1 alpha-2 country code, e.g. JP, IN, US"),
  },
  async ({ query, limit, market }) => {
    try {
      const result = await spotify.searchTracks(query, limit, market);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              query,
              count: result.tracks.length,
              catalogSource: result.catalogSource,
              notice: result.notice,
              tracks: result.tracks,
            }),
          },
        ],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: err instanceof Error ? err.message : "Spotify search tracks failed",
            }),
          },
        ],
      };
    }
  }
);

server.tool(
  "spotify_search_artists",
  "Search Spotify artists by query.",
  {
    query: z.string().min(1),
    limit: z.number().int().min(1).max(10).default(10),
  },
  async ({ query, limit }) => {
    try {
      const artists = await spotify.searchArtists(query, limit);
      return {
        content: [{ type: "text", text: JSON.stringify({ query, count: artists.length, artists }) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: err instanceof Error ? err.message : "Spotify search artists failed",
            }),
          },
        ],
      };
    }
  }
);

server.tool(
  "spotify_get_artists_metadata",
  "Fetch artist metadata (images, genres, popularity/followers, with optional Last.fm fallback) for a list of Spotify artist IDs.",
  {
    artistIds: z.array(z.string().min(1)).min(1).max(20),
  },
  async ({ artistIds }) => {
    try {
      const artists = await spotify.getArtistsMetadata(artistIds);
      return {
        content: [{ type: "text", text: JSON.stringify({ artists }) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: err instanceof Error ? err.message : "Spotify artist metadata fetch failed",
            }),
          },
        ],
      };
    }
  }
);

server.tool(
  "spotify_get_devices",
  "List active Spotify Connect playback devices for the connected developer account.",
  {},
  async () => {
    const result = await spotify.getDevices();
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
    };
  }
);

server.tool(
  "spotify_play_track",
  "Trigger playback of a Spotify track URI via Spotify Connect / Web Playback SDK, or return iframe_embed fallback status.",
  {
    trackUri: z.string().min(1).describe("Spotify track URI, e.g. spotify:track:..."),
    deviceId: z.string().optional().describe("Optional Spotify Connect or Web Playback SDK device ID"),
  },
  async ({ trackUri, deviceId }) => {
    const result = await spotify.playTrack(trackUri, deviceId);
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
    };
  }
);

server.tool(
  "spotify_pause_playback",
  "Pause active playback on the developer's Spotify Connect device.",
  {
    deviceId: z.string().optional(),
  },
  async ({ deviceId }) => {
    const result = await spotify.pausePlayback(deviceId);
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[mcp-spotify] Fatal error:", err);
  process.exit(1);
});
