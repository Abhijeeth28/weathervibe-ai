import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { resolveNativeLanguage, type WeatherInfo } from "@ws/shared";
import { mapWmoCode } from "./wmo.js";

interface OpenMeteoGeocodeResponse {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    timezone?: string;
  }>;
}

interface OpenMeteoForecastResponse {
  timezone?: string;
  current?: {
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    weather_code: number;
    wind_speed_10m: number;
  };
}

interface ReverseGeoResponse {
  address?: {
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
    country_code?: string;
  };
}

const server = new McpServer({
  name: "weather-mcp",
  version: "1.0.0",
});

server.tool(
  "weather_geocode_location",
  "Geocode a city or place name using Open-Meteo and resolve its region-aware native language (defaulting to English if unknown).",
  {
    query: z.string().min(1).describe("City or location name, e.g. 'Tokyo', 'Chennai', 'Seattle'"),
  },
  async ({ query }) => {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", query.trim());
    url.searchParams.set("count", "1");
    url.searchParams.set("language", "en");
    url.searchParams.set("format", "json");

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "weather-spotify-agent/1.0" },
    });

    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Open-Meteo geocoding error: HTTP ${res.status}` }],
      };
    }

    const data = (await res.json()) as OpenMeteoGeocodeResponse;
    const hit = data.results?.[0];

    if (!hit) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: JSON.stringify({
              error: `Location "${query}" not found. Try a city name like "Tokyo", "Mumbai", or "Seattle".`,
            }),
          },
        ],
      };
    }

    const countryCode = (hit.country_code ?? "").toUpperCase();
    const nativeLanguage = resolveNativeLanguage(countryCode, hit.admin1);

    const payload = {
      locationName: hit.name,
      region: hit.admin1,
      country: hit.country ?? "Unknown",
      countryCode: countryCode || "US",
      latitude: hit.latitude,
      longitude: hit.longitude,
      timezone: hit.timezone ?? "UTC",
      nativeLanguage,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(payload) }],
    };
  }
);

server.tool(
  "weather_reverse_geocode",
  "Reverse-geocode latitude and longitude into city, region, country, and native language.",
  {
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  },
  async ({ latitude, longitude }) => {
    try {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("lat", String(latitude));
      url.searchParams.set("lon", String(longitude));
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("accept-language", "en");

      const res = await fetch(url.toString(), {
        headers: { "User-Agent": "weather-spotify-agent/1.0" },
      });

      if (res.ok) {
        const geo = (await res.json()) as ReverseGeoResponse;
        const addr = geo.address ?? {};
        const countryCode = (addr.country_code ?? "").toUpperCase();
        const region = addr.state || undefined;
        const nativeLanguage = resolveNativeLanguage(countryCode, region);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                locationName: addr.city || addr.town || addr.village || "Your Location",
                region,
                country: addr.country || "Unknown",
                countryCode: countryCode || "US",
                latitude,
                longitude,
                timezone: "auto",
                nativeLanguage,
              }),
            },
          ],
        };
      }
    } catch {
      // Fallback below
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            locationName: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`,
            country: "Unknown",
            countryCode: "US",
            latitude,
            longitude,
            timezone: "auto",
            nativeLanguage: resolveNativeLanguage(),
          }),
        },
      ],
    };
  }
);

server.tool(
  "weather_get_current",
  "Fetch live current weather conditions from Open-Meteo for coordinates and normalize into a WeatherInfo object with UI theme key.",
  {
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    locationName: z.string().default("Selected Location"),
    region: z.string().optional(),
    country: z.string().default("Unknown"),
    countryCode: z.string().default("US"),
    timezone: z.string().default("auto"),
  },
  async ({
    latitude,
    longitude,
    locationName,
    region,
    country,
    countryCode,
    timezone,
  }) => {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m"
    );
    url.searchParams.set("timezone", "auto");

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "weather-spotify-agent/1.0" },
    });

    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Open-Meteo forecast error: HTTP ${res.status}` }],
      };
    }

    const data = (await res.json()) as OpenMeteoForecastResponse;
    const current = data.current;
    if (!current) {
      return {
        isError: true,
        content: [{ type: "text", text: "Open-Meteo returned no current weather data." }],
      };
    }

    const isDay = current.is_day === 1;
    const { conditionLabel, themeKey } = mapWmoCode(current.weather_code, isDay);
    const nativeLanguage = resolveNativeLanguage(countryCode, region);

    const weatherInfo: WeatherInfo = {
      locationName,
      region,
      country,
      countryCode: countryCode.toUpperCase(),
      latitude,
      longitude,
      temperatureC: Math.round(current.temperature_2m * 10) / 10,
      feelsLikeC: Math.round(current.apparent_temperature * 10) / 10,
      humidity: Math.round(current.relative_humidity_2m),
      windSpeedKmh: Math.round(current.wind_speed_10m * 10) / 10,
      conditionCode: current.weather_code,
      conditionLabel,
      themeKey,
      isDay,
      timezone: data.timezone ?? timezone,
      nativeLanguage,
    };

    return {
      content: [{ type: "text", text: JSON.stringify(weatherInfo) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[mcp-weather] Fatal error:", err);
  process.exit(1);
});
