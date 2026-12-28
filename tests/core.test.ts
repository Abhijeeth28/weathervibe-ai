import { describe, expect, it } from "vitest";
import { resolveNativeLanguage } from "../packages/shared/src/language.js";
import { mapWmoCode } from "../packages/mcp-weather/src/wmo.js";
import {
  deduplicateTracks,
  rankArtistsAndTracks,
  type ArtistMetadataInput,
  type RawTrackCandidate,
} from "../apps/api/src/agent/ranking.js";
import type { TrackScoreResult } from "../apps/api/src/agent/llmFactory.js";

describe("resolveNativeLanguage", () => {
  it("resolves region-specific native languages accurately", () => {
    expect(resolveNativeLanguage("IN", "Tamil Nadu")).toMatchObject({
      code: "ta",
      name: "Tamil",
      source: "region_map",
      fallbackToEnglish: false,
    });
    expect(resolveNativeLanguage("CA", "Quebec")).toMatchObject({
      code: "fr",
      name: "French",
      source: "region_map",
      fallbackToEnglish: false,
    });
  });

  it("resolves country-level native languages", () => {
    expect(resolveNativeLanguage("JP")).toMatchObject({
      code: "ja",
      name: "Japanese",
      source: "country_map",
      fallbackToEnglish: false,
    });
    expect(resolveNativeLanguage("KR", "Seoul")).toMatchObject({
      code: "ko",
      name: "Korean",
      source: "country_map",
      fallbackToEnglish: false,
    });
  });

  it("defaults to English when native language cannot be resolved", () => {
    expect(resolveNativeLanguage("ZZ", "Unknownland")).toMatchObject({
      code: "en",
      name: "English",
      source: "default_english",
      fallbackToEnglish: true,
    });
    expect(resolveNativeLanguage()).toMatchObject({
      code: "en",
      name: "English",
      source: "default_english",
      fallbackToEnglish: true,
    });
  });
});

describe("mapWmoCode", () => {
  it("distinguishes sunny day vs clear night", () => {
    expect(mapWmoCode(0, true).themeKey).toBe("sunny");
    expect(mapWmoCode(0, false).themeKey).toBe("clear_night");
  });

  it("maps precipitation and storm themes properly", () => {
    expect(mapWmoCode(63, true).themeKey).toBe("rain");
    expect(mapWmoCode(51, true).themeKey).toBe("drizzle");
    expect(mapWmoCode(73, false).themeKey).toBe("snow");
    expect(mapWmoCode(95, true).themeKey).toBe("thunderstorm");
    expect(mapWmoCode(45, true).themeKey).toBe("fog");
  });
});

describe("rankArtistsAndTracks", () => {
  it("deduplicates and selects Top 5 popular artists and up to 10 balanced tracks", () => {
    const candidates: RawTrackCandidate[] = [];
    const artistMeta = new Map<string, ArtistMetadataInput>();
    const llmScores = new Map<string, TrackScoreResult>();

    // Create 8 artists with 3 tracks each (24 candidates + 1 duplicate)
    for (let a = 1; a <= 8; a++) {
      const artistId = `artist-${a}`;
      const pop = 100 - a * 5; // artist-1: 95, artist-2: 90, ..., artist-8: 60
      artistMeta.set(artistId, {
        id: artistId,
        name: `Artist ${a}`,
        genres: ["pop"],
        popularityScore: pop,
        popularitySource: "spotify",
      });

      for (let t = 1; t <= 3; t++) {
        const trackId = `track-${a}-${t}`;
        candidates.push({
          id: trackId,
          uri: `spotify:track:${trackId}`,
          name: `Song ${a}-${t}`,
          artistId,
          artistName: `Artist ${a}`,
          artistNames: [`Artist ${a}`],
          albumName: `Album ${a}`,
          durationMs: 200_000,
          embedUrl: `https://open.spotify.com/embed/track/${trackId}`,
          spotifyPopularity: pop - t,
          searchRank: t,
          sourceQuery: "rainy pop",
        });
        llmScores.set(trackId, {
          id: trackId,
          weatherFitScore: 85,
          estimatedPopularity: pop,
          weatherFitReason: "Fits rainy weather.",
        });
      }
    }

    // Add duplicate track
    candidates.push({ ...candidates[0] });
    expect(deduplicateTracks(candidates)).toHaveLength(24);

    const { topArtists, topTracks } = rankArtistsAndTracks({
      candidates,
      artistMetadata: artistMeta,
      llmScores,
      languageTag: "Japanese",
      maxArtists: 5,
      maxTracks: 10,
      maxTracksPerArtist: 2,
    });

    expect(topArtists).toHaveLength(5);
    expect(topArtists.map((a) => a.id)).toEqual([
      "artist-1",
      "artist-2",
      "artist-3",
      "artist-4",
      "artist-5",
    ]);

    expect(topTracks).toHaveLength(10);
    // Each of top 5 artists should have max 2 tracks
    const counts = new Map<string, number>();
    for (const track of topTracks) {
      counts.set(track.artistId, (counts.get(track.artistId) ?? 0) + 1);
    }
    for (const count of counts.values()) {
      expect(count).toBeLessThanOrEqual(2);
    }
  });
});
