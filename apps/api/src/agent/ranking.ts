import type { RankedArtist, RankedTrack } from "@ws/shared";
import type { TrackScoreResult } from "./llmFactory.js";

export interface RawTrackCandidate {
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

export interface ArtistMetadataInput {
  id: string;
  name: string;
  imageUrl?: string;
  genres: string[];
  popularityScore?: number;
  popularitySource: "spotify" | "lastfm" | "hybrid_rank";
  externalUrl?: string;
}

export interface RankingOutput {
  topArtists: RankedArtist[]; // Up to 5 popular artists
  topTracks: RankedTrack[]; // 5 to 10 weather-filtered songs
}

export function deduplicateTracks(candidates: RawTrackCandidate[]): RawTrackCandidate[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const unique: RawTrackCandidate[] = [];

  for (const track of candidates) {
    if (!track.id) continue;
    const normKey = `${track.name.toLowerCase().trim()}::${track.artistName.toLowerCase().trim()}`;
    if (seenIds.has(track.id) || seenKeys.has(normKey)) continue;
    seenIds.add(track.id);
    seenKeys.add(normKey);
    unique.push(track);
  }

  return unique;
}

/**
 * Ranks weather-filtered tracks and extracts the Top 5 popular artists and Top 5-10 songs.
 * Uses composite score: 0.55 * PopularityScore + 0.45 * WeatherFitScore.
 */
export function rankArtistsAndTracks(params: {
  candidates: RawTrackCandidate[];
  artistMetadata: Map<string, ArtistMetadataInput>;
  llmScores: Map<string, TrackScoreResult>;
  languageTag: string;
  maxArtists?: number;
  maxTracks?: number;
  maxTracksPerArtist?: number;
}): RankingOutput {
  const {
    candidates,
    artistMetadata,
    llmScores,
    languageTag,
    maxArtists = 5,
    maxTracks = 10,
    maxTracksPerArtist = 2,
  } = params;

  const uniqueTracks = deduplicateTracks(candidates);
  if (uniqueTracks.length === 0) {
    return { topArtists: [], topTracks: [] };
  }

  // Build scored track list
  const scoredTracks: RankedTrack[] = uniqueTracks.map((t) => {
    const artistMeta = artistMetadata.get(t.artistId);
    const llmScore = llmScores.get(t.id);

    const searchRankFallback = Math.max(40, 92 - (t.searchRank - 1) * 5);
    const popularityScore = Math.round(
      t.spotifyPopularity ??
        artistMeta?.popularityScore ??
        llmScore?.estimatedPopularity ??
        searchRankFallback
    );

    const weatherFitScore = Math.round(llmScore?.weatherFitScore ?? 75);
    const compositeScore = Math.round(0.55 * popularityScore + 0.45 * weatherFitScore);

    return {
      id: t.id,
      uri: t.uri,
      name: t.name,
      artistId: t.artistId,
      artistName: t.artistName,
      artistNames: t.artistNames,
      albumName: t.albumName,
      albumImageUrl: t.albumImageUrl,
      durationMs: t.durationMs,
      previewUrl: t.previewUrl ?? null,
      embedUrl: t.embedUrl,
      externalUrl: t.externalUrl,
      popularityScore,
      weatherFitScore,
      compositeScore,
      weatherFitReason: llmScore?.weatherFitReason || "Matches the current weather mood.",
      languageTag,
    };
  });

  // Group tracks by primary artist to pick Top 5 popular artists
  const artistBuckets = new Map<string, RankedTrack[]>();
  for (const track of scoredTracks) {
    const list = artistBuckets.get(track.artistId) ?? [];
    list.push(track);
    artistBuckets.set(track.artistId, list);
  }

  const rankedArtists: RankedArtist[] = Array.from(artistBuckets.entries())
    .map(([artistId, tracks]) => {
      const meta = artistMetadata.get(artistId);
      const bestTrackPop = Math.max(...tracks.map((tr) => tr.popularityScore));
      const popScore = Math.round(meta?.popularityScore ?? bestTrackPop);
      const popSource = meta?.popularitySource ?? "hybrid_rank";

      return {
        id: artistId,
        name: meta?.name || tracks[0].artistName,
        imageUrl: meta?.imageUrl || tracks[0].albumImageUrl,
        genres: meta?.genres ?? [],
        popularityScore: popScore,
        popularitySource: popSource,
        externalUrl: meta?.externalUrl,
        trackCount: tracks.length,
      };
    })
    .sort((a, b) => {
      if (b.popularityScore !== a.popularityScore) {
        return b.popularityScore - a.popularityScore;
      }
      return b.trackCount - a.trackCount;
    });

  const topArtists = rankedArtists.slice(0, maxArtists);
  const topArtistIds = new Set(topArtists.map((a) => a.id));

  // Select Top 5-10 songs: prioritize Top 5 popular artists with artist diversity cap (max 2 per artist)
  const sortedByComposite = [...scoredTracks].sort((a, b) => {
    if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
    return b.popularityScore - a.popularityScore;
  });

  const selected: RankedTrack[] = [];
  const selectedIds = new Set<string>();
  const countsPerArtist = new Map<string, number>();

  // Pass 1: Tracks from Top 5 popular artists (up to maxTracksPerArtist each -> up to 10 songs)
  for (const track of sortedByComposite) {
    if (selected.length >= maxTracks) break;
    if (!topArtistIds.has(track.artistId)) continue;
    const count = countsPerArtist.get(track.artistId) ?? 0;
    if (count >= maxTracksPerArtist) continue;
    selected.push(track);
    selectedIds.add(track.id);
    countsPerArtist.set(track.artistId, count + 1);
  }

  // Pass 2: If fewer than 8 tracks selected, top up from best remaining weather-matched tracks (up to 10)
  for (const track of sortedByComposite) {
    if (selected.length >= maxTracks) break;
    if (selectedIds.has(track.id)) continue;
    const count = countsPerArtist.get(track.artistId) ?? 0;
    if (count >= maxTracksPerArtist + 1) continue;
    selected.push(track);
    selectedIds.add(track.id);
    countsPerArtist.set(track.artistId, count + 1);
  }

  // Update trackCount on topArtists to reflect actual curated tracks
  const curatedCounts = new Map<string, number>();
  for (const tr of selected) {
    curatedCounts.set(tr.artistId, (curatedCounts.get(tr.artistId) ?? 0) + 1);
  }

  const finalTopArtists = topArtists.map((artist) => ({
    ...artist,
    trackCount: curatedCounts.get(artist.id) ?? artist.trackCount,
  }));

  return {
    topArtists: finalTopArtists,
    topTracks: selected,
  };
}
