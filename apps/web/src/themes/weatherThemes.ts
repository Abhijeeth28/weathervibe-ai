import type { WeatherThemeKey } from "@ws/shared";

export type UiThemeKey = WeatherThemeKey | "default";

export interface WeatherThemeSpec {
  key: UiThemeKey;
  label: string;
  gradient: string;
  accent: string;
  accentSoft: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  badgeBg: string;
  buttonBg: string;
  buttonHover: string;
  isLight: boolean;
}

export const WEATHER_THEMES: Record<UiThemeKey, WeatherThemeSpec> = {
  default: {
    key: "default",
    label: "Atmospheric Studio",
    gradient: "linear-gradient(135deg, #0b1020 0%, #151b33 50%, #1c2745 100%)",
    accent: "#38bdf8",
    accentSoft: "rgba(56, 189, 248, 0.18)",
    cardBg: "rgba(15, 23, 42, 0.56)",
    cardBorder: "rgba(255, 255, 255, 0.14)",
    textPrimary: "#f8fafc",
    textSecondary: "rgba(226, 232, 240, 0.78)",
    badgeBg: "rgba(255, 255, 255, 0.12)",
    buttonBg: "#38bdf8",
    buttonHover: "#0ea5e9",
    isLight: false,
  },
  sunny: {
    key: "sunny",
    label: "Golden Sunshine",
    gradient: "linear-gradient(135deg, #0284c7 0%, #38bdf8 48%, #f59e0b 100%)",
    accent: "#fef08a",
    accentSoft: "rgba(254, 240, 138, 0.24)",
    cardBg: "rgba(15, 23, 42, 0.34)",
    cardBorder: "rgba(255, 255, 255, 0.26)",
    textPrimary: "#ffffff",
    textSecondary: "rgba(255, 255, 255, 0.86)",
    badgeBg: "rgba(255, 255, 255, 0.20)",
    buttonBg: "#fbbf24",
    buttonHover: "#f59e0b",
    isLight: false,
  },
  clear_night: {
    key: "clear_night",
    label: "Starry Night",
    gradient: "linear-gradient(135deg, #050816 0%, #0f172a 48%, #1e1b4b 100%)",
    accent: "#818cf8",
    accentSoft: "rgba(129, 140, 248, 0.22)",
    cardBg: "rgba(15, 23, 42, 0.62)",
    cardBorder: "rgba(165, 180, 252, 0.20)",
    textPrimary: "#f8fafc",
    textSecondary: "rgba(224, 231, 255, 0.78)",
    badgeBg: "rgba(129, 140, 248, 0.20)",
    buttonBg: "#818cf8",
    buttonHover: "#6366f1",
    isLight: false,
  },
  rain: {
    key: "rain",
    label: "Rainy Mood",
    gradient: "linear-gradient(135deg, #0f172a 0%, #1e3a5f 52%, #0f4c5c 100%)",
    accent: "#38bdf8",
    accentSoft: "rgba(56, 189, 248, 0.20)",
    cardBg: "rgba(15, 23, 42, 0.56)",
    cardBorder: "rgba(125, 211, 252, 0.22)",
    textPrimary: "#f0f9ff",
    textSecondary: "rgba(224, 242, 254, 0.78)",
    badgeBg: "rgba(56, 189, 248, 0.18)",
    buttonBg: "#38bdf8",
    buttonHover: "#0ea5e9",
    isLight: false,
  },
  drizzle: {
    key: "drizzle",
    label: "Soft Drizzle",
    gradient: "linear-gradient(135deg, #1e293b 0%, #334155 52%, #155e75 100%)",
    accent: "#67e8f9",
    accentSoft: "rgba(103, 232, 249, 0.20)",
    cardBg: "rgba(15, 23, 42, 0.52)",
    cardBorder: "rgba(165, 243, 252, 0.22)",
    textPrimary: "#ecfeff",
    textSecondary: "rgba(207, 250, 254, 0.80)",
    badgeBg: "rgba(103, 232, 249, 0.18)",
    buttonBg: "#22d3ee",
    buttonHover: "#06b6d4",
    isLight: false,
  },
  thunderstorm: {
    key: "thunderstorm",
    label: "Electric Storm",
    gradient: "linear-gradient(135deg, #090d16 0%, #1e1b4b 50%, #3b0764 100%)",
    accent: "#c084fc",
    accentSoft: "rgba(192, 132, 252, 0.22)",
    cardBg: "rgba(15, 10, 32, 0.66)",
    cardBorder: "rgba(192, 132, 252, 0.26)",
    textPrimary: "#faf5ff",
    textSecondary: "rgba(233, 213, 255, 0.78)",
    badgeBg: "rgba(192, 132, 252, 0.20)",
    buttonBg: "#a855f7",
    buttonHover: "#9333ea",
    isLight: false,
  },
  snow: {
    key: "snow",
    label: "Alpine Snowfall",
    gradient: "linear-gradient(135deg, #334155 0%, #64748b 45%, #bae6fd 100%)",
    accent: "#e0f2fe",
    accentSoft: "rgba(224, 242, 254, 0.25)",
    cardBg: "rgba(15, 23, 42, 0.44)",
    cardBorder: "rgba(224, 242, 254, 0.32)",
    textPrimary: "#ffffff",
    textSecondary: "rgba(241, 245, 249, 0.86)",
    badgeBg: "rgba(255, 255, 255, 0.20)",
    buttonBg: "#7dd3fc",
    buttonHover: "#38bdf8",
    isLight: false,
  },
  cloudy: {
    key: "cloudy",
    label: "Overcast Drift",
    gradient: "linear-gradient(135deg, #1e293b 0%, #475569 52%, #64748b 100%)",
    accent: "#cbd5e1",
    accentSoft: "rgba(203, 213, 225, 0.20)",
    cardBg: "rgba(15, 23, 42, 0.50)",
    cardBorder: "rgba(255, 255, 255, 0.18)",
    textPrimary: "#f8fafc",
    textSecondary: "rgba(226, 232, 240, 0.80)",
    badgeBg: "rgba(255, 255, 255, 0.14)",
    buttonBg: "#94a3b8",
    buttonHover: "#64748b",
    isLight: false,
  },
  fog: {
    key: "fog",
    label: "Misty Atmosphere",
    gradient: "linear-gradient(135deg, #1f2937 0%, #374151 50%, #6b7280 100%)",
    accent: "#d1d5db",
    accentSoft: "rgba(209, 213, 219, 0.20)",
    cardBg: "rgba(17, 24, 39, 0.52)",
    cardBorder: "rgba(255, 255, 255, 0.18)",
    textPrimary: "#f9fafb",
    textSecondary: "rgba(229, 231, 235, 0.80)",
    badgeBg: "rgba(255, 255, 255, 0.15)",
    buttonBg: "#9ca3af",
    buttonHover: "#6b7280",
    isLight: false,
  },
};
