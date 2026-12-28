import { z } from "zod";

export const WeatherThemeKeySchema = z.enum([
  "sunny",
  "clear_night",
  "rain",
  "drizzle",
  "thunderstorm",
  "snow",
  "cloudy",
  "fog",
]);

export type WeatherThemeKey = z.infer<typeof WeatherThemeKeySchema>;

export const NativeLanguageSchema = z.object({
  code: z.string(),
  name: z.string(),
  source: z.enum(["region_map", "country_map", "default_english"]),
  fallbackToEnglish: z.boolean(),
});

export type NativeLanguageInfo = z.infer<typeof NativeLanguageSchema>;

export const WeatherInfoSchema = z.object({
  locationName: z.string(),
  region: z.string().optional(),
  country: z.string(),
  countryCode: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  temperatureC: z.number(),
  feelsLikeC: z.number(),
  humidity: z.number(),
  windSpeedKmh: z.number(),
  conditionCode: z.number(),
  conditionLabel: z.string(),
  themeKey: WeatherThemeKeySchema,
  isDay: z.boolean(),
  timezone: z.string(),
  nativeLanguage: NativeLanguageSchema,
});

export type WeatherInfo = z.infer<typeof WeatherInfoSchema>;

export const WeatherMusicProfileSchema = z.object({
  moodSummary: z.string(),
  genres: z.array(z.string()).min(1).max(6),
  energyLevel: z.enum(["low", "medium", "high"]),
  targetLanguage: z.string(),
  nativeSearchQueries: z.array(z.string()).min(1).max(5),
  englishFallbackQueries: z.array(z.string()).min(1).max(5),
  uiAccentHint: z.string(),
});

export type WeatherMusicProfile = z.infer<typeof WeatherMusicProfileSchema>;

export const RankedArtistSchema = z.object({
  id: z.string(),
  name: z.string(),
  imageUrl: z.string().optional(),
  genres: z.array(z.string()),
  popularityScore: z.number(),
  popularitySource: z.enum(["spotify", "lastfm", "hybrid_rank"]),
  externalUrl: z.string().optional(),
  trackCount: z.number().int().min(1),
});

export type RankedArtist = z.infer<typeof RankedArtistSchema>;

export const RankedTrackSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  artistId: z.string(),
  artistName: z.string(),
  artistNames: z.array(z.string()),
  albumName: z.string(),
  albumImageUrl: z.string().optional(),
  durationMs: z.number(),
  previewUrl: z.string().nullable().optional(),
  embedUrl: z.string(),
  externalUrl: z.string().optional(),
  popularityScore: z.number(),
  weatherFitScore: z.number(),
  compositeScore: z.number(),
  weatherFitReason: z.string(),
  languageTag: z.string(),
});

export type RankedTrack = z.infer<typeof RankedTrackSchema>;

export const AgentStepEventSchema = z.object({
  step: z.string(),
  label: z.string(),
  status: z.enum(["running", "completed", "skipped", "error"]),
  timestamp: z.string(),
  detail: z.string().optional(),
});

export type AgentStepEvent = z.infer<typeof AgentStepEventSchema>;

export const PlaybackModeSchema = z.enum([
  "spotify_connect",
  "web_sdk",
  "iframe_embed",
  "audio_preview",
]);

export type PlaybackMode = z.infer<typeof PlaybackModeSchema>;

export const SessionStateResponseSchema = z.object({
  sessionId: z.string(),
  locationQuery: z.string(),
  status: z.enum(["running", "ready", "error"]),
  weather: WeatherInfoSchema.optional(),
  vibeProfile: WeatherMusicProfileSchema.optional(),
  topArtists: z.array(RankedArtistSchema),
  topTracks: z.array(RankedTrackSchema),
  currentTrack: RankedTrackSchema.optional(),
  playedTrackIds: z.array(z.string()),
  maxSongsAllowed: z.number().int().min(1),
  remainingChanges: z.number().int().min(0),
  limitReached: z.boolean(),
  playbackMode: PlaybackModeSchema,
  playbackMessage: z.string().optional(),
  languageFallbackUsed: z.boolean(),
  llmMode: z.enum(["openai", "heuristic_fallback"]),
  agentSteps: z.array(AgentStepEventSchema),
  error: z.string().optional(),
  updatedAt: z.string(),
});

export type SessionStateResponse = z.infer<typeof SessionStateResponseSchema>;

export const StartSessionRequestSchema = z
  .object({
    location: z.string().trim().min(1).max(160).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    deviceId: z.string().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.location) ||
      (typeof data.latitude === "number" && typeof data.longitude === "number"),
    {
      message: "Provide either a location name or latitude and longitude.",
    }
  );

export type StartSessionRequest = z.infer<typeof StartSessionRequestSchema>;

export const ChangeSongRequestSchema = z.object({
  trackId: z.string().min(1).optional(),
  mode: z.enum(["select", "next"]).default("select"),
  deviceId: z.string().optional(),
});

export type ChangeSongRequest = z.infer<typeof ChangeSongRequestSchema>;
