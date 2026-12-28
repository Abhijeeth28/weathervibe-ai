import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  Globe,
  Moon,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import type { WeatherInfo, WeatherMusicProfile } from "@ws/shared";
import type { WeatherThemeSpec } from "../themes/weatherThemes";

interface Props {
  weather: WeatherInfo;
  vibeProfile?: WeatherMusicProfile;
  languageFallbackUsed: boolean;
  theme: WeatherThemeSpec;
}

function WeatherGlyph({ themeKey }: { themeKey: WeatherInfo["themeKey"] }) {
  const cls = "h-12 w-12 drop-shadow-md";
  switch (themeKey) {
    case "sunny":
      return <Sun className={`${cls} text-amber-200`} />;
    case "clear_night":
      return <Moon className={`${cls} text-indigo-200`} />;
    case "rain":
      return <CloudRain className={`${cls} text-sky-200`} />;
    case "drizzle":
      return <CloudDrizzle className={`${cls} text-cyan-200`} />;
    case "thunderstorm":
      return <CloudLightning className={`${cls} text-purple-200`} />;
    case "snow":
      return <CloudSnow className={`${cls} text-sky-100`} />;
    case "fog":
      return <CloudFog className={`${cls} text-slate-200`} />;
    case "cloudy":
    default:
      return <Cloud className={`${cls} text-slate-200`} />;
  }
}

export function WeatherHeroCard({
  weather,
  vibeProfile,
  languageFallbackUsed,
  theme,
}: Props) {
  return (
    <section
      className="rounded-3xl p-6 backdrop-blur-xl transition-all duration-700 shadow-2xl"
      style={{
        backgroundColor: theme.cardBg,
        border: `1px solid ${theme.cardBorder}`,
        color: theme.textPrimary,
      }}
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Location + Temperature */}
        <div className="flex items-center gap-5">
          <div
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: theme.accentSoft }}
          >
            <WeatherGlyph themeKey={weather.themeKey} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {weather.locationName}
                {weather.region ? `, ${weather.region}` : ""}
              </h2>
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider"
                style={{ backgroundColor: theme.badgeBg }}
              >
                {weather.country}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                {Math.round(weather.temperatureC)}°C
              </span>
              <span className="text-lg font-medium" style={{ color: theme.textSecondary }}>
                {weather.conditionLabel} · {weather.isDay ? "Daytime" : "Nighttime"}
              </span>
            </div>
          </div>
        </div>

        {/* Weather Telemetry + Language Pill */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
            style={{ backgroundColor: theme.badgeBg }}
          >
            <Thermometer className="h-4 w-4 opacity-80" />
            Feels {Math.round(weather.feelsLikeC)}°C
          </div>
          <div
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
            style={{ backgroundColor: theme.badgeBg }}
          >
            <Droplets className="h-4 w-4 opacity-80" />
            {weather.humidity}% humidity
          </div>
          <div
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
            style={{ backgroundColor: theme.badgeBg }}
          >
            <Wind className="h-4 w-4 opacity-80" />
            {Math.round(weather.windSpeedKmh)} km/h
          </div>
          <div
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{
              backgroundColor: theme.accentSoft,
              border: `1px solid ${theme.cardBorder}`,
            }}
            title="Native language resolved from location; defaults to English if unavailable"
          >
            <Globe className="h-4 w-4" style={{ color: theme.accent }} />
            {languageFallbackUsed
              ? `English (Fallback · ${weather.countryCode})`
              : `${weather.nativeLanguage.name} · ${weather.countryCode}`}
          </div>
        </div>
      </div>

      {/* AI Vibe Summary */}
      {vibeProfile && (
        <div
          className="mt-5 flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: "rgba(0, 0, 0, 0.22)",
            border: `1px solid ${theme.cardBorder}`,
          }}
        >
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" style={{ color: theme.accent }} />
            <p className="text-sm leading-relaxed" style={{ color: theme.textSecondary }}>
              <span className="font-semibold text-white">Weather Vibe: </span>
              {vibeProfile.moodSummary}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 shrink-0">
            {vibeProfile.genres.slice(0, 4).map((genre) => (
              <span
                key={genre}
                className="rounded-full px-2.5 py-1 text-[11px] font-medium capitalize"
                style={{ backgroundColor: theme.badgeBg }}
              >
                {genre}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
