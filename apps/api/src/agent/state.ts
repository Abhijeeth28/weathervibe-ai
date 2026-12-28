import { Annotation } from "@langchain/langgraph";
import type {
  AgentStepEvent,
  PlaybackMode,
  RankedArtist,
  RankedTrack,
  WeatherInfo,
  WeatherMusicProfile,
} from "@ws/shared";
import type { RawTrackCandidate } from "./ranking.js";

const replace = <T>() => ({
  reducer: (_prev: T, next: T) => next,
});

export const AgentStateAnnotation = Annotation.Root({
  sessionId: Annotation<string>(replace<string>()),
  action: Annotation<"start_session" | "change_song">(replace<"start_session" | "change_song">()),
  locationQuery: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => "",
  }),
  latitude: Annotation<number | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  longitude: Annotation<number | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  requestedTrackId: Annotation<string | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  changeMode: Annotation<"select" | "next">({
    reducer: (_prev, next) => next,
    default: () => "select",
  }),
  deviceId: Annotation<string | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),

  weather: Annotation<WeatherInfo | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  vibeProfile: Annotation<WeatherMusicProfile | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  rawCandidates: Annotation<RawTrackCandidate[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  languageFallbackUsed: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  llmMode: Annotation<"openai" | "heuristic_fallback">({
    reducer: (_prev, next) => next,
    default: () => "heuristic_fallback",
  }),

  topArtists: Annotation<RankedArtist[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  topTracks: Annotation<RankedTrack[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),

  currentTrack: Annotation<RankedTrack | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  playedTrackIds: Annotation<string[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  maxSongsAllowed: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 3,
  }),
  remainingChanges: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 3,
  }),
  limitReached: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => false,
  }),
  playbackMode: Annotation<PlaybackMode>({
    reducer: (_prev, next) => next,
    default: () => "iframe_embed",
  }),
  playbackMessage: Annotation<string | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
  agentSteps: Annotation<AgentStepEvent[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  status: Annotation<"running" | "ready" | "error">({
    reducer: (_prev, next) => next,
    default: () => "running",
  }),
  error: Annotation<string | undefined>({
    reducer: (_prev, next) => next,
    default: () => undefined,
  }),
});

export type AgentGraphState = typeof AgentStateAnnotation.State;
