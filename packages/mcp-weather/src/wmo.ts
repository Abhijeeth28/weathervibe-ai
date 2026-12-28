import type { WeatherThemeKey } from "@ws/shared";

interface WmoMapping {
  label: string;
  dayTheme: WeatherThemeKey;
  nightTheme: WeatherThemeKey;
}

const WMO_CODES: Record<number, WmoMapping> = {
  0: { label: "Clear Sky", dayTheme: "sunny", nightTheme: "clear_night" },
  1: { label: "Mainly Clear", dayTheme: "sunny", nightTheme: "clear_night" },
  2: { label: "Partly Cloudy", dayTheme: "cloudy", nightTheme: "clear_night" },
  3: { label: "Overcast", dayTheme: "cloudy", nightTheme: "cloudy" },
  45: { label: "Fog", dayTheme: "fog", nightTheme: "fog" },
  48: { label: "Depositing Rime Fog", dayTheme: "fog", nightTheme: "fog" },
  51: { label: "Light Drizzle", dayTheme: "drizzle", nightTheme: "drizzle" },
  53: { label: "Moderate Drizzle", dayTheme: "drizzle", nightTheme: "drizzle" },
  55: { label: "Dense Drizzle", dayTheme: "drizzle", nightTheme: "drizzle" },
  56: { label: "Freezing Drizzle", dayTheme: "drizzle", nightTheme: "drizzle" },
  57: { label: "Dense Freezing Drizzle", dayTheme: "drizzle", nightTheme: "drizzle" },
  61: { label: "Slight Rain", dayTheme: "rain", nightTheme: "rain" },
  63: { label: "Moderate Rain", dayTheme: "rain", nightTheme: "rain" },
  65: { label: "Heavy Rain", dayTheme: "rain", nightTheme: "rain" },
  66: { label: "Freezing Rain", dayTheme: "rain", nightTheme: "rain" },
  67: { label: "Heavy Freezing Rain", dayTheme: "rain", nightTheme: "rain" },
  71: { label: "Slight Snowfall", dayTheme: "snow", nightTheme: "snow" },
  73: { label: "Moderate Snowfall", dayTheme: "snow", nightTheme: "snow" },
  75: { label: "Heavy Snowfall", dayTheme: "snow", nightTheme: "snow" },
  77: { label: "Snow Grains", dayTheme: "snow", nightTheme: "snow" },
  80: { label: "Slight Rain Showers", dayTheme: "rain", nightTheme: "rain" },
  81: { label: "Moderate Rain Showers", dayTheme: "rain", nightTheme: "rain" },
  82: { label: "Violent Rain Showers", dayTheme: "thunderstorm", nightTheme: "thunderstorm" },
  85: { label: "Slight Snow Showers", dayTheme: "snow", nightTheme: "snow" },
  86: { label: "Heavy Snow Showers", dayTheme: "snow", nightTheme: "snow" },
  95: { label: "Thunderstorm", dayTheme: "thunderstorm", nightTheme: "thunderstorm" },
  96: { label: "Thunderstorm with Hail", dayTheme: "thunderstorm", nightTheme: "thunderstorm" },
  99: { label: "Severe Thunderstorm with Hail", dayTheme: "thunderstorm", nightTheme: "thunderstorm" },
};

export function mapWmoCode(
  code: number,
  isDay: boolean
): { conditionLabel: string; themeKey: WeatherThemeKey } {
  const entry = WMO_CODES[code];
  if (!entry) {
    return {
      conditionLabel: "Variable Weather",
      themeKey: isDay ? "cloudy" : "clear_night",
    };
  }
  return {
    conditionLabel: entry.label,
    themeKey: isDay ? entry.dayTheme : entry.nightTheme,
  };
}
