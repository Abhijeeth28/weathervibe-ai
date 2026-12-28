# WeatherVibe AI — Weather-Reactive Spotify MCP Agent

A scalable **Node.js / TypeScript** AI agent built with **LangGraph**, **LangChain**, **OpenAI**, and first-party **Weather + Spotify MCP servers** (`@modelcontextprotocol/sdk` + `@langchain/mcp-adapters`).

Enter any location to:
1. Fetch live weather and resolve the region's **native language** (automatically defaulting to **English** when unavailable or when fewer than 5 native tracks match).
2. Dynamically transform the UI palette & live Canvas weather backdrop (`sunny`, `clear_night`, `rain`, `drizzle`, `thunderstorm`, `snow`, `cloudy`, `fog`).
3. Curate the **Top 5 popular artists** and **Top 5–10 weather-filtered songs** via Spotify MCP.
4. Play songs directly to the user (Spotify Connect / Web Playback SDK when connected, with automatic Spotify IFrame Embed fallback) while allowing **up to 3 songs played per session** (initial song + up to 2 song changes).

See [DESIGN.md](./DESIGN.md) for full architecture diagrams and API details.

## Quick Start

### 1. Configure `.env`
Copy `.env.example` to `.env` and fill in:
- `OPENAI_API_KEY` — enables OpenAI (`gpt-4o-mini` by default) structured vibe & weather-fit ranking *(without it, the app still runs in smart heuristic fallback mode)*.
- `SPOTIFY_CLIENT_ID` & `SPOTIFY_CLIENT_SECRET` — from your [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
- `LASTFM_API_KEY` *(optional)* — Tier-2 popularity enrichment when Spotify Dev Mode omits `popularity`.

### 2. Add Redirect URI in Spotify Developer Dashboard
In your Spotify Developer Dashboard app settings, add this exact Redirect URI:
```text
http://127.0.0.1:3001/api/auth/spotify/callback
```

### 3. Install, Build & Run
```bash
npm install
npm run build
npm run dev
```

- **Sample UI**: `http://127.0.0.1:5173`
- **Fastify + LangGraph API**: `http://127.0.0.1:3001`
- **Tests**: `npm test`
