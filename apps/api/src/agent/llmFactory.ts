import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import {
  WeatherMusicProfileSchema,
  type WeatherInfo,
  type WeatherMusicProfile,
} from "@ws/shared";
import { config } from "../config.js";

export interface TrackScoringInput {
  id: string;
  name: string;
  artistName: string;
  albumName: string;
  searchRank: number;
  spotifyPopularity?: number;
}

export interface TrackScoreResult {
  id: string;
  weatherFitScore: number; // 0-100
  estimatedPopularity: number; // 0-100
  weatherFitReason: string;
}

const TrackScoreBatchSchema = z.object({
  scores: z.array(
    z.object({
      id: z.string(),
      weatherFitScore: z.number().min(0).max(100),
      estimatedPopularity: z.number().min(0).max(100),
      weatherFitReason: z.string().max(120),
    })
  ),
});

/**
 * Provider-agnostic LLM factory.
 * Currently uses OpenAI via @langchain/openai; add Anthropic/Google branches here to swap providers.
 */
export function createChatModel(): ChatOpenAI | null {
  if (!config.openaiApiKey || config.openaiApiKey === "your_openai_api_key_here") {
    return null;
  }

  switch (config.llmProvider) {
    case "openai":
    default:
      return new ChatOpenAI({
        apiKey: config.openaiApiKey,
        model: config.llmModel,
        temperature: 0.4,
        maxRetries: 1,
        timeout: 12_000,
      });
  }
}

export function isOpenAiConfigured(): boolean {
  return Boolean(config.openaiApiKey && config.openaiApiKey !== "your_openai_api_key_here");
}

function buildHeuristicVibeProfile(weather: WeatherInfo): WeatherMusicProfile {
  const langName = weather.nativeLanguage.name;
  const isEnglish = weather.nativeLanguage.code === "en";

  const themeDescriptors: Record<
    WeatherInfo["themeKey"],
    {
      mood: string;
      genres: string[];
      energy: "low" | "medium" | "high";
      enQueries: string[];
      nativeSeeds: string[];
      accent: string;
    }
  > = {
    sunny: {
      mood: `Bright, feel-good ${langName} grooves for a sunny ${weather.temperatureC}°C day in ${weather.locationName}.`,
      genres: ["sunshine pop", "indie pop", "feel good", "acoustic"],
      energy: "high",
      enQueries: ["sunny day pop hits", "feel good summer indie", "warm acoustic sunshine"],
      nativeSeeds: ["summer pop", "happy hits", "sunny chill"],
      accent: "#f59e0b",
    },
    clear_night: {
      mood: `Smooth nocturnal ${langName} melodies for a clear ${weather.temperatureC}°C night in ${weather.locationName}.`,
      genres: ["night drive", "synthpop", "chill r&b", "dream pop"],
      energy: "medium",
      enQueries: ["midnight chill pop", "late night drive indie", "starry night acoustic"],
      nativeSeeds: ["night drive", "midnight chill", "night ballads"],
      accent: "#818cf8",
    },
    rain: {
      mood: `Cozy, reflective ${langName} tracks tailored for ${weather.conditionLabel.toLowerCase()} in ${weather.locationName}.`,
      genres: ["rainy acoustic", "indie folk", "lo-fi chill", "soft pop"],
      energy: "low",
      enQueries: ["rainy day acoustic hits", "cozy rain indie chill", "melancholy soft pop"],
      nativeSeeds: ["rainy songs", "monsoon chill", "rain acoustic"],
      accent: "#38bdf8",
    },
    drizzle: {
      mood: `Gentle, warm ${langName} acoustic & indie vibes for light drizzle in ${weather.locationName}.`,
      genres: ["indie acoustic", "coffeehouse", "chill pop", "soft folk"],
      energy: "low",
      enQueries: ["drizzle coffeehouse acoustic", "soft indie rainy day", "chill acoustic hits"],
      nativeSeeds: ["acoustic chill", "soft rain songs", "indie mellow"],
      accent: "#67e8f9",
    },
    thunderstorm: {
      mood: `Atmospheric, cinematic ${langName} tracks matching the dramatic storm in ${weather.locationName}.`,
      genres: ["alternative rock", "cinematic pop", "dark indie", "moody r&b"],
      energy: "medium",
      enQueries: ["stormy night alternative", "dramatic moody pop hits", "thunderstorm chill"],
      nativeSeeds: ["stormy rock", "moody ballads", "dark indie"],
      accent: "#a855f7",
    },
    snow: {
      mood: `Crisp, heartwarming ${langName} winter ballads for snowfall at ${weather.temperatureC}°C in ${weather.locationName}.`,
      genres: ["winter acoustic", "indie folk", "piano ballad", "cozy pop"],
      energy: "low",
      enQueries: ["winter snow acoustic hits", "cozy snowy indie folk", "warm piano ballads"],
      nativeSeeds: ["winter ballad", "snow songs", "cozy winter"],
      accent: "#93c5fd",
    },
    cloudy: {
      mood: `Laid-back, breezy ${langName} indie and pop for overcast skies in ${weather.locationName}.`,
      genres: ["indie pop", "chill pop", "soft rock", "lo-fi"],
      energy: "medium",
      enQueries: ["cloudy day indie pop", "overcast chill hits", "breezy afternoon acoustic"],
      nativeSeeds: ["chill indie", "cloudy afternoon", "soft pop"],
      accent: "#94a3b8",
    },
    fog: {
      mood: `Dreamy, ambient ${langName} soundscapes for misty, foggy weather in ${weather.locationName}.`,
      genres: ["dream pop", "ambient indie", "chill acoustic", "slow pop"],
      energy: "low",
      enQueries: ["misty morning dream pop", "foggy ambient indie", "calm acoustic morning"],
      nativeSeeds: ["dreamy ballads", "ambient chill", "morning acoustic"],
      accent: "#cbd5e1",
    },
  };

  const preset = themeDescriptors[weather.themeKey];
  const nativeQueries = isEnglish
    ? preset.enQueries
    : preset.nativeSeeds.map((seed) => `${langName} ${seed}`);

  return {
    moodSummary: preset.mood,
    genres: preset.genres,
    energyLevel: preset.energy,
    targetLanguage: langName,
    nativeSearchQueries: nativeQueries,
    englishFallbackQueries: preset.enQueries,
    uiAccentHint: preset.accent,
  };
}

export async function deriveWeatherMusicProfile(weather: WeatherInfo): Promise<{
  profile: WeatherMusicProfile;
  llmMode: "openai" | "heuristic_fallback";
}> {
  const model = createChatModel();
  if (!model) {
    return {
      profile: buildHeuristicVibeProfile(weather),
      llmMode: "heuristic_fallback",
    };
  }

  try {
    const structured = model.withStructuredOutput(WeatherMusicProfileSchema);
    const result = await structured.invoke([
      {
        role: "system",
        content: [
          "You are an expert music curator AI for a weather-reactive Spotify player.",
          "Given live weather and a location's native language, craft concise Spotify track search queries that match BOTH the weather mood AND the location's native language.",
          "Rules:",
          "- nativeSearchQueries: 3 to 4 short Spotify search queries (2-5 words each) targeting popular songs in the location's native language matching the weather vibe (e.g., for rainy Mumbai/Hindi -> 'barish hindi acoustic', 'monsoon bollywood chill', 'rainy hindi lofi'; for snowy Tokyo/Japanese -> '冬 バラード', 'japanese winter chill', 'j-pop snow acoustic'; for Chennai/Tamil -> 'tamil rain melody', 'tamil monsoon songs', 'tamil chill acoustic').",
          "- If nativeLanguage is English, nativeSearchQueries should be great English weather-matched queries.",
          "- englishFallbackQueries: ALWAYS provide 3 to 4 strong English weather-matched Spotify queries in case native-language search returns too few songs.",
          "- Keep queries natural and broad enough to return real popular tracks on Spotify.",
        ].join("\n"),
      },
      {
        role: "user",
        content: JSON.stringify({
          locationName: weather.locationName,
          region: weather.region,
          country: weather.country,
          countryCode: weather.countryCode,
          temperatureC: weather.temperatureC,
          feelsLikeC: weather.feelsLikeC,
          humidity: weather.humidity,
          windSpeedKmh: weather.windSpeedKmh,
          conditionLabel: weather.conditionLabel,
          themeKey: weather.themeKey,
          isDay: weather.isDay,
          nativeLanguage: weather.nativeLanguage,
        }),
      },
    ]);

    return {
      profile: result,
      llmMode: "openai",
    };
  } catch (err) {
    console.warn("[llmFactory] OpenAI deriveWeatherMusicProfile failed, using heuristic fallback:", err);
    return {
      profile: buildHeuristicVibeProfile(weather),
      llmMode: "heuristic_fallback",
    };
  }
}

export async function scoreTracksForWeather(
  weather: WeatherInfo,
  vibe: WeatherMusicProfile,
  candidates: TrackScoringInput[]
): Promise<Map<string, TrackScoreResult>> {
  const map = new Map<string, TrackScoreResult>();
  if (candidates.length === 0) return map;

  const model = createChatModel();
  if (!model) {
    for (const c of candidates) {
      const rankScore = Math.max(45, 95 - (c.searchRank - 1) * 5);
      map.set(c.id, {
        id: c.id,
        weatherFitScore: Math.min(96, Math.max(60, 88 - Math.floor(c.searchRank * 2))),
        estimatedPopularity: c.spotifyPopularity ?? rankScore,
        weatherFitReason: `Matches ${weather.conditionLabel.toLowerCase()} ${vibe.energyLevel}-energy mood in ${weather.locationName}.`,
      });
    }
    return map;
  }

  try {
    const structured = model.withStructuredOutput(TrackScoreBatchSchema);
    const trimmed = candidates.slice(0, 28);
    const result = await structured.invoke([
      {
        role: "system",
        content: [
          "You score Spotify tracks for how well they fit the live weather mood and target language, and estimate mainstream artist/track popularity (0-100) when Spotify omits popularity.",
          "Return one score entry for EVERY input track id.",
          "weatherFitScore: 0-100 (higher = better match to weather condition, temperature, day/night, and target language).",
          "estimatedPopularity: 0-100 (use your knowledge of how well-known the artist/song is; major hit artists 80-98, well-known 65-79, niche 40-64).",
          "weatherFitReason: crisp 6-14 word phrase explaining why this track fits the weather.",
        ].join("\n"),
      },
      {
        role: "user",
        content: JSON.stringify({
          weather: {
            location: weather.locationName,
            condition: weather.conditionLabel,
            tempC: weather.temperatureC,
            isDay: weather.isDay,
            language: vibe.targetLanguage,
          },
          moodSummary: vibe.moodSummary,
          energyLevel: vibe.energyLevel,
          tracks: trimmed,
        }),
      },
    ]);

    for (const item of result.scores) {
      map.set(item.id, item);
    }
  } catch (err) {
    console.warn("[llmFactory] OpenAI scoreTracksForWeather failed, using heuristic scores:", err);
  }

  // Ensure every candidate has a score
  for (const c of candidates) {
    if (!map.has(c.id)) {
      const rankScore = Math.max(45, 92 - (c.searchRank - 1) * 5);
      map.set(c.id, {
        id: c.id,
        weatherFitScore: 76,
        estimatedPopularity: c.spotifyPopularity ?? rankScore,
        weatherFitReason: `Curated for ${weather.conditionLabel.toLowerCase()} vibes in ${weather.locationName}.`,
      });
    }
  }

  return map;
}
