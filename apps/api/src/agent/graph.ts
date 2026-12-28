import { EventEmitter } from "node:events";
import { END, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import type {
  AgentStepEvent,
  PlaybackMode,
  SessionStateResponse,
  WeatherInfo,
} from "@ws/shared";
import { config } from "../config.js";
import { SimpleTtlCache } from "../services/cache.js";
import { deriveWeatherMusicProfile, scoreTracksForWeather } from "./llmFactory.js";
import { mcpRegistry } from "./mcpRegistry.js";
import {
  deduplicateTracks,
  rankArtistsAndTracks,
  type ArtistMetadataInput,
  type RawTrackCandidate,
} from "./ranking.js";
import { AgentStateAnnotation, type AgentGraphState } from "./state.js";

export const sessionEvents = new EventEmitter();
sessionEvents.setMaxListeners(100);

const weatherCache = new SimpleTtlCache<WeatherInfo>(200);
const spotifySearchCache = new SimpleTtlCache<RawTrackCandidate[]>(400);

function appendStep(
  existing: AgentStepEvent[],
  step: string,
  label: string,
  status: AgentStepEvent["status"],
  detail?: string
): AgentStepEvent[] {
  const next = existing.filter((e) => e.step !== step);
  next.push({
    step,
    label,
    status,
    timestamp: new Date().toISOString(),
    detail,
  });
  return next;
}

function emitUpdate(sessionId: string, event: string, payload: Record<string, unknown>) {
  sessionEvents.emit(`session:${sessionId}`, { event, data: payload });
}

interface GeocodePayload {
  locationName: string;
  region?: string;
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

interface SearchTracksPayload {
  query: string;
  count: number;
  tracks: RawTrackCandidate[];
}

interface ArtistsMetaPayload {
  artists: ArtistMetadataInput[];
}

interface PlayTrackPayload {
  played: boolean;
  mode: PlaybackMode;
  deviceName?: string;
  message: string;
}

async function searchQueriesCached(
  queries: string[],
  market?: string
): Promise<RawTrackCandidate[]> {
  const results = await Promise.all(
    queries.map(async (q) => {
      const cacheKey = `${q.toLowerCase().trim()}::${(market || "US").toUpperCase()}`;
      const cached = spotifySearchCache.get(cacheKey);
      if (cached) return cached;

      try {
        const res = await mcpRegistry.callTool<SearchTracksPayload>("spotify_search_tracks", {
          query: q,
          limit: 10,
          market: market || "US",
        });
        spotifySearchCache.set(cacheKey, res.tracks, 60 * 60_000); // 1 hour
        return res.tracks;
      } catch (err) {
        console.warn(`[graph] Spotify search failed for query "${q}":`, err);
        return [];
      }
    })
  );
  return deduplicateTracks(results.flat());
}

// Node 1: Resolve location + live weather + native language via Weather MCP
async function fetchWeatherNode(state: AgentGraphState): Promise<Partial<AgentGraphState>> {
  let steps = appendStep(
    state.agentSteps,
    "weather",
    "Fetching live weather & native language (Weather MCP)",
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  let geo: GeocodePayload;
  if (typeof state.latitude === "number" && typeof state.longitude === "number") {
    geo = await mcpRegistry.callTool<GeocodePayload>("weather_reverse_geocode", {
      latitude: state.latitude,
      longitude: state.longitude,
    });
  } else {
    geo = await mcpRegistry.callTool<GeocodePayload>("weather_geocode_location", {
      query: state.locationQuery,
    });
  }

  const cacheKey = `${geo.latitude.toFixed(2)},${geo.longitude.toFixed(2)}`;
  let weather = weatherCache.get(cacheKey);
  if (!weather) {
    weather = await mcpRegistry.callTool<WeatherInfo>("weather_get_current", {
      latitude: geo.latitude,
      longitude: geo.longitude,
      locationName: geo.locationName,
      region: geo.region,
      country: geo.country,
      countryCode: geo.countryCode,
      timezone: geo.timezone,
    });
    weatherCache.set(cacheKey, weather, 10 * 60_000); // 10 min
  }

  steps = appendStep(
    steps,
    "weather",
    "Weather & native language resolved",
    "completed",
    `${weather.locationName}: ${weather.temperatureC}°C ${weather.conditionLabel} · Language: ${weather.nativeLanguage.name}`
  );

  emitUpdate(state.sessionId, "weather_resolved", { weather, steps });

  return {
    locationQuery: state.locationQuery || weather.locationName,
    weather,
    languageFallbackUsed: weather.nativeLanguage.fallbackToEnglish,
    agentSteps: steps,
  };
}

// Node 2: Derive weather-to-music vibe & native/English search queries via OpenAI
async function deriveVibeNode(state: AgentGraphState): Promise<Partial<AgentGraphState>> {
  if (!state.weather) {
    throw new Error("Weather must be resolved before deriving music vibe.");
  }

  let steps = appendStep(
    state.agentSteps,
    "vibe",
    "Analyzing weather vibe & language queries (OpenAI)",
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  const { profile, llmMode } = await deriveWeatherMusicProfile(state.weather);

  steps = appendStep(
    steps,
    "vibe",
    `Vibe mapped (${llmMode === "openai" ? "OpenAI" : "Smart Fallback"})`,
    "completed",
    `${profile.genres.slice(0, 3).join(", ")} · Target: ${profile.targetLanguage}`
  );
  emitUpdate(state.sessionId, "vibe_derived", { vibeProfile: profile, llmMode, steps });

  return {
    vibeProfile: profile,
    llmMode,
    agentSteps: steps,
  };
}

// Node 3a: Discover tracks via Spotify MCP using native language queries first
async function discoverTracksNode(state: AgentGraphState): Promise<Partial<AgentGraphState>> {
  if (!state.weather || !state.vibeProfile) {
    throw new Error("Weather and vibe profile are required for track discovery.");
  }

  const isDefaultEnglish = state.weather.nativeLanguage.fallbackToEnglish;
  const queries = isDefaultEnglish
    ? state.vibeProfile.englishFallbackQueries
    : state.vibeProfile.nativeSearchQueries;

  let steps = appendStep(
    state.agentSteps,
    "discover",
    `Searching Spotify MCP in ${isDefaultEnglish ? "English (Default)" : state.weather.nativeLanguage.name}`,
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  const candidates = await searchQueriesCached(queries, state.weather.countryCode);

  steps = appendStep(
    steps,
    "discover",
    `Discovered ${candidates.length} candidate tracks`,
    "completed",
    `Market: ${state.weather.countryCode} · Language: ${
      isDefaultEnglish ? "English" : state.weather.nativeLanguage.name
    }`
  );
  emitUpdate(state.sessionId, "tracks_discovered", { count: candidates.length, steps });

  return {
    rawCandidates: candidates,
    languageFallbackUsed: isDefaultEnglish,
    agentSteps: steps,
  };
}

// Node 3b: Automatic English fallback if native language returned < 5 tracks
async function discoverEnglishFallbackNode(
  state: AgentGraphState
): Promise<Partial<AgentGraphState>> {
  if (!state.weather || !state.vibeProfile) {
    return {};
  }

  let steps = appendStep(
    state.agentSteps,
    "fallback_english",
    "Native tracks scarce — falling back to English weather tracks (Spotify MCP)",
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  const englishTracks = await searchQueriesCached(
    state.vibeProfile.englishFallbackQueries,
    state.weather.countryCode
  );
  const merged = deduplicateTracks([...state.rawCandidates, ...englishTracks]);

  steps = appendStep(
    steps,
    "fallback_english",
    "English fallback tracks added",
    "completed",
    `Merged ${merged.length} weather-matched tracks (English fallback active)`
  );
  emitUpdate(state.sessionId, "step", { steps });

  return {
    rawCandidates: merged,
    languageFallbackUsed: true,
    agentSteps: steps,
  };
}

// Node 4: Rank Top 5 popular artists and Top 5-10 weather-filtered songs
async function rankArtistsAndTracksNode(
  state: AgentGraphState
): Promise<Partial<AgentGraphState>> {
  if (!state.weather || !state.vibeProfile) {
    throw new Error("Missing weather or vibe profile for ranking.");
  }

  let steps = appendStep(
    state.agentSteps,
    "rank",
    "Ranking Top 5 popular artists & Top 5-10 weather-matched songs",
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  const artistIds = Array.from(new Set(state.rawCandidates.map((t) => t.artistId))).slice(0, 20);
  const artistMetaMap = new Map<string, ArtistMetadataInput>();

  if (artistIds.length > 0) {
    try {
      const metaRes = await mcpRegistry.callTool<ArtistsMetaPayload>(
        "spotify_get_artists_metadata",
        { artistIds }
      );
      for (const artist of metaRes.artists) {
        artistMetaMap.set(artist.id, artist);
      }
    } catch (err) {
      console.warn("[graph] Artist metadata enrichment failed, continuing with track data:", err);
    }
  }

  const llmScores = await scoreTracksForWeather(
    state.weather,
    state.vibeProfile,
    state.rawCandidates.map((t) => ({
      id: t.id,
      name: t.name,
      artistName: t.artistName,
      albumName: t.albumName,
      searchRank: t.searchRank,
      spotifyPopularity: t.spotifyPopularity,
    }))
  );

  const effectiveLang = state.languageFallbackUsed
    ? "English (Fallback)"
    : state.weather.nativeLanguage.name;

  const { topArtists, topTracks } = rankArtistsAndTracks({
    candidates: state.rawCandidates,
    artistMetadata: artistMetaMap,
    llmScores,
    languageTag: effectiveLang,
    maxArtists: 5,
    maxTracks: 10,
    maxTracksPerArtist: 2,
  });

  steps = appendStep(
    steps,
    "rank",
    `Curated Top ${topArtists.length} artists & ${topTracks.length} songs`,
    "completed",
    topArtists.map((a) => a.name).join(", ")
  );
  emitUpdate(state.sessionId, "tracks_curated", { topArtists, topTracks, steps });

  return {
    topArtists,
    topTracks,
    agentSteps: steps,
  };
}

// Node 5: Play selected track via Spotify MCP while strictly enforcing the 3-song limit
async function executePlaybackNode(state: AgentGraphState): Promise<Partial<AgentGraphState>> {
  const maxAllowed = state.maxSongsAllowed || config.maxSongsPerSession;

  if (state.topTracks.length === 0) {
    const steps = appendStep(
      state.agentSteps,
      "play",
      "No matching tracks found on Spotify",
      "error"
    );
    return {
      status: "error",
      error: "No matching Spotify tracks were found for this location. Try another city.",
      agentSteps: steps,
    };
  }

  let targetTrack = state.topTracks[0];

  if (state.action === "change_song") {
    if (state.changeMode === "next") {
      // Pick the first unplayed track in topTracks
      const nextUnplayed = state.topTracks.find((t) => !state.playedTrackIds.includes(t.id));
      if (!nextUnplayed) {
        return {
          limitReached: true,
          remainingChanges: 0,
          playbackMessage: "All curated tracks have been played.",
          status: "ready",
        };
      }
      targetTrack = nextUnplayed;
    } else if (state.requestedTrackId) {
      const found = state.topTracks.find((t) => t.id === state.requestedTrackId);
      if (!found) {
        throw new Error(`Track "${state.requestedTrackId}" is not in the curated playlist.`);
      }
      targetTrack = found;
    }
  }

  const alreadyPlayed = state.playedTrackIds.includes(targetTrack.id);
  const nextPlayedIds = alreadyPlayed
    ? [...state.playedTrackIds]
    : [...state.playedTrackIds, targetTrack.id];

  if (nextPlayedIds.length > maxAllowed) {
    return {
      limitReached: true,
      remainingChanges: 0,
      playbackMessage: `You've reached the ${maxAllowed}-song limit for this session. Search a new location to start fresh!`,
      status: "ready",
    };
  }

  let steps = appendStep(
    state.agentSteps,
    "play",
    `Starting playback: ${targetTrack.name} (Spotify MCP)`,
    "running"
  );
  emitUpdate(state.sessionId, "step", { steps });

  let playResult: PlayTrackPayload;
  try {
    playResult = await mcpRegistry.callTool<PlayTrackPayload>("spotify_play_track", {
      trackUri: targetTrack.uri,
      ...(state.deviceId ? { deviceId: state.deviceId } : {}),
    });
  } catch (err) {
    playResult = {
      played: false,
      mode: "iframe_embed",
      message:
        err instanceof Error
          ? `${err.message} — using Spotify Embed Player.`
          : "Using Spotify Embed Player.",
    };
  }

  const remainingChanges = Math.max(0, maxAllowed - nextPlayedIds.length);
  const limitReached = nextPlayedIds.length >= maxAllowed;

  steps = appendStep(
    steps,
    "play",
    `Now playing (${nextPlayedIds.length}/${maxAllowed}): ${targetTrack.name}`,
    "completed",
    playResult.message
  );

  emitUpdate(state.sessionId, "playback_started", {
    currentTrack: targetTrack,
    playedTrackIds: nextPlayedIds,
    remainingChanges,
    limitReached,
    playbackMode: playResult.mode,
    playbackMessage: playResult.message,
    steps,
  });

  return {
    currentTrack: targetTrack,
    playedTrackIds: nextPlayedIds,
    maxSongsAllowed: maxAllowed,
    remainingChanges,
    limitReached,
    playbackMode: playResult.mode,
    playbackMessage: playResult.message,
    agentSteps: steps,
    status: "ready",
    error: undefined,
  };
}

// Node 6: Cleanly handle 4th song change request beyond the 3-song limit
async function returnLimitReachedNode(state: AgentGraphState): Promise<Partial<AgentGraphState>> {
  const maxAllowed = state.maxSongsAllowed || config.maxSongsPerSession;
  return {
    limitReached: true,
    remainingChanges: 0,
    playbackMessage: `Session limit reached (${maxAllowed}/${maxAllowed} songs played). Enter a new location to curate a fresh playlist!`,
    status: "ready",
  };
}

function routeEntry(state: AgentGraphState): string {
  if (state.action === "change_song") {
    const maxAllowed = state.maxSongsAllowed || config.maxSongsPerSession;
    const isReplayOfCurrentOrPlayed =
      Boolean(state.requestedTrackId) &&
      state.changeMode === "select" &&
      state.playedTrackIds.includes(state.requestedTrackId!);

    if (!isReplayOfCurrentOrPlayed && state.playedTrackIds.length >= maxAllowed) {
      return "return_limit_reached";
    }
    return "execute_playback";
  }
  return "fetch_weather";
}

function routeLanguageFallback(state: AgentGraphState): string {
  // If we haven't already searched English AND native language yielded fewer than 5 tracks -> fallback to English!
  if (!state.languageFallbackUsed && state.rawCandidates.length < 5) {
    return "discover_english_fallback";
  }
  return "rank_top_artists_and_songs";
}

const checkpointer = new MemorySaver();

export const weatherSpotifyGraph = new StateGraph(AgentStateAnnotation)
  .addNode("fetch_weather", fetchWeatherNode)
  .addNode("derive_weather_vibe", deriveVibeNode)
  .addNode("discover_tracks", discoverTracksNode)
  .addNode("discover_english_fallback", discoverEnglishFallbackNode)
  .addNode("rank_top_artists_and_songs", rankArtistsAndTracksNode)
  .addNode("execute_playback", executePlaybackNode)
  .addNode("return_limit_reached", returnLimitReachedNode)
  .addConditionalEdges(START, routeEntry, {
    fetch_weather: "fetch_weather",
    execute_playback: "execute_playback",
    return_limit_reached: "return_limit_reached",
  })
  .addEdge("fetch_weather", "derive_weather_vibe")
  .addEdge("derive_weather_vibe", "discover_tracks")
  .addConditionalEdges("discover_tracks", routeLanguageFallback, {
    discover_english_fallback: "discover_english_fallback",
    rank_top_artists_and_songs: "rank_top_artists_and_songs",
  })
  .addEdge("discover_english_fallback", "rank_top_artists_and_songs")
  .addEdge("rank_top_artists_and_songs", "execute_playback")
  .addEdge("execute_playback", END)
  .addEdge("return_limit_reached", END)
  .compile({ checkpointer });

export function toSessionResponse(state: AgentGraphState): SessionStateResponse {
  return {
    sessionId: state.sessionId,
    locationQuery: state.locationQuery,
    status: state.status,
    weather: state.weather,
    vibeProfile: state.vibeProfile,
    topArtists: state.topArtists,
    topTracks: state.topTracks,
    currentTrack: state.currentTrack,
    playedTrackIds: state.playedTrackIds,
    maxSongsAllowed: state.maxSongsAllowed,
    remainingChanges: state.remainingChanges,
    limitReached: state.limitReached,
    playbackMode: state.playbackMode,
    playbackMessage: state.playbackMessage,
    languageFallbackUsed: state.languageFallbackUsed,
    llmMode: state.llmMode,
    agentSteps: state.agentSteps,
    error: state.error,
    updatedAt: new Date().toISOString(),
  };
}
