# Weather-Reactive Spotify AI Agent — System Design Document

This design document explores the **MCP ecosystem, Weather & Spotify APIs (including 2026 Spotify Web API constraints)**, and defines a scalable **Node.js / TypeScript** architecture using **LangGraph**, **LangChain**, and **OpenAI** with a **weather-reactive UI** and a **3-song session playback cap**.

---

## 1. Requirements Summary

| Requirement | Design Coverage |
| :--- | :--- |
| **Weather lookup by shared location** | User enters a city/address (or shares browser GPS). Resolved via a **Weather MCP server** backed by Open-Meteo (zero API key) or optional OpenWeatherMap. |
| **Weather-filtered music curation** | OpenAI LLM translates live weather (condition, temperature, wind, humidity, day/night) **and the location's native language** (defaulting to English if not found) into mood, genres, tempo/energy filters, and targeted search queries. |
| **Native language awareness + English fallback** | Resolves native language from location country/region (e.g., Tokyo -> Japanese, Chennai -> Tamil, Mumbai -> Hindi/Marathi, Madrid -> Spanish). Queries Spotify in that language & market first; if the native language cannot be resolved or yields insufficient tracks, automatically falls back to **English**. |
| **Play songs via Spotify MCP** | LangGraph agent connects to a **Spotify MCP server** via `@langchain/mcp-adapters` to search, rank, and trigger playback. |
| **Top 5 popular artists & Top 5–10 songs** | Multi-query aggregation, weather-vibe filtering, deduplication, and popularity ranking yielding **up to 5 top artists** and **5–10 balanced tracks**. |
| **Dynamic weather-reactive UI** | The UI's color palette, gradients, ambient background animations (rain, snow, sunbeams, storm, fog, night sky), and glassmorphism accents automatically transform to match the entered location's weather. |
| **Sample UI with 3-song limit** | Users can play and change songs **up to 3 songs total per session** (enforced in both LangGraph state and UI). After 3 songs, song switching locks with a prompt to start a new location session. |
| **LangGraph + LangChain + OpenAI** | Built in **Node.js / TypeScript** using `@langchain/langgraph`, `@langchain/openai`, and `@langchain/mcp-adapters` behind a swappable LLM provider factory. |
| **Scalable architecture** | Stateless API tier, pluggable LangGraph checkpointer (Memory in dev, PostgreSQL in prod), Redis caching, and MCP servers portable from `stdio` (local) to **Streamable HTTP** (distributed microservices). |

---

## 2. MCP & API Ecosystem Exploration

### 2.1 Weather APIs & Weather MCP

| Provider | API Key Required? | Free Tier | Geocoding Included? | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| **Open-Meteo** | **No** | 10,000 req/day (non-commercial) | Yes (Open-Meteo Geocoding API) | **Primary Default** — zero friction, fast, rich WMO weather codes, day/night flag, temperature, humidity, wind. |
| **WeatherAPI.com** | Yes | 100,000 req/month | Yes (built-in city/IP lookup) | Good commercial alternative. |
| **OpenWeatherMap** | Yes | 1,000 calls/day (One Call 3.0) | Separate Geocoding API | Optional adapter via `WEATHER_PROVIDER=openweather`. |

**Weather MCP Server (Node.js / TypeScript)**:
- Built with `@modelcontextprotocol/sdk` (lightweight, ~150 lines of TypeScript).
- Exposes 2 focused tools:
  1. `weather_geocode_location(query)` — resolves city/place name to latitude, longitude, `country`, `country_code` (ISO 3166-1 alpha-2), `admin1` (state/province/region), timezone, and **resolved native language** (using a country + regional language map, e.g., `IN/Tamil Nadu -> Tamil`, `CA/Quebec -> French`, `JP -> Japanese`, with `en` / `English` default when unknown).
  2. `weather_get_current(latitude, longitude)` — returns temperature, feels-like, humidity, wind speed, WMO condition code, normalized weather category (`sunny`, `clear_night`, `rain`, `drizzle`, `thunderstorm`, `snow`, `cloudy`, `fog`), and local time.

---

### 2.2 Spotify Web API (2026 Constraints & Realities)

> **Important:** Spotify heavily tightened **Development Mode / Personal Tier** Web API rules in 2025–2026. Designing around these limits upfront prevents `403 Forbidden` failures in real environments.

| Spotify API Capability | 2026 Dev / Personal Tier Status | Architectural Mitigation |
| :--- | :--- | :--- |
| `GET /v1/recommendations` | **Deprecated / Restricted** | Replaced by LLM-driven weather-to-query generation + multi-query `GET /v1/search`. |
| `GET /v1/audio-features` | **Deprecated / Restricted** | LLM evaluates weather-to-vibe fit (energy, acousticness, valence, tempo) using genre/mood tags and track metadata. |
| `GET /v1/artists/{id}/related-artists` | **Restricted** | Replaced by multi-query artist search + optional Last.fm similarity. |
| `GET /v1/search` | **Available** (`limit` max **10**, default 5) | Execute 3–4 focused weather-filtered queries in parallel (`limit=10` each) to gather 20–40 candidate tracks, then deduplicate and rank. |
| `popularity` & `followers` fields | **May be omitted in Dev/Personal Mode** (available in Business/Extended tier) | Pluggable **Popularity Ranking Strategy**: uses Spotify `popularity` if present; otherwise falls back to **Last.fm API** (`artist.getInfo` / `track.getInfo` listener counts) or **Spotify search rank + LLM popularity/relevance re-ranking**. |
| `PUT /v1/me/player/play` (Connect API) | **Available — requires Spotify Premium** + active device | Supported natively via Spotify MCP + **Web Playback SDK** (turns browser tab into a Spotify Connect device), with automatic fallback to **Spotify IFrame Embed API** for Free/unauthenticated users. |
| Dev Mode user limit | Developer account must have **Spotify Premium**; single dev user for v1 | Single developer OAuth 2.0 PKCE token stored locally (`.spotify-token.json`), ignoring multi-user/account-tier branching for now, with automatic IFrame Embed fallback if no Spotify device is active. |

---

### 2.3 Spotify MCP Server Strategy (Direct Spotify Developer App — Zero Third-Party MCP Repos)

Rather than pulling in unmaintained third-party GitHub Spotify MCP repositories, we connect **directly to the official Spotify Web API** using your **Spotify Developer Dashboard app** (`SPOTIFY_CLIENT_ID` + OAuth 2.0 PKCE) wrapped in a lightweight, first-party TypeScript MCP server (`packages/mcp-spotify`, built directly on the official `@modelcontextprotocol/sdk`).

- **Why first-party MCP wrapper over your Spotify Developer App?**
  - **Zero third-party Spotify MCP dependencies**: Calls `https://api.spotify.com/v1/...` directly using your own Developer Dashboard app credentials and Redirect URI (`http://127.0.0.1:3001/api/auth/spotify/callback`).
  - **Full MCP protocol compliance**: Exposes clean MCP tools consumed by LangGraph via `@langchain/mcp-adapters` (`stdio` in dev, **Streamable HTTP** in scaled production).
  - **Why not Spotify's hosted pilot MCP?** Spotify's hosted MCP gateway (`mcp-gateway-external-pilot.spotify.net/mcp`) is currently a partner/consumer-client connector rather than an open endpoint bound to arbitrary Developer Dashboard apps. If Spotify opens a general-availability hosted MCP for Developer Dashboard apps later, switching is a 1-line URL config change in `mcpRegistry.ts`.

**Spotify MCP Tools Exposed (`packages/mcp-spotify`)**:
1. `spotify_search_tracks(query, limit, market)` — searches tracks via `GET /v1/search?type=track`.
2. `spotify_search_artists(query, limit)` — searches artists via `GET /v1/search?type=artist`.
3. `spotify_get_artists_metadata(artistIds)` — fetches genres, images, and popularity/followers (with optional Last.fm enrichment).
4. `spotify_get_devices()` — lists active Spotify Connect devices for the dev account (including the browser's Web Playback SDK device).
5. `spotify_play_track(trackUri, deviceId)` — triggers `PUT /v1/me/player/play` on Spotify Connect.
6. `spotify_pause_playback(deviceId)` — pauses active playback.

---

### 2.4 Audio Playback Options in the Sample UI

| Playback Mode | Free Account? | Premium Account? | Custom UI Controls? | How It Works |
| :--- | :--- | :--- | :--- | :--- |
| **1. Spotify Web Playback SDK + Connect API (via MCP)** | No | **Yes (Full track)** | **100% Custom** | Browser tab registers as a Spotify Connect device (`device_id`). LangGraph calls `spotify_play_track(uri, device_id)` via Spotify MCP, and full audio streams directly inside the web UI. |
| **2. External Spotify Connect Device (via MCP)** | No | **Yes (Full track)** | Custom remote controls | LangGraph calls `spotify_play_track(uri)` via Spotify MCP to play on the user's open Spotify Desktop/Mobile app. |
| **3. Spotify IFrame Embed API (Universal Fallback)** | **Yes (30s preview / free tier)** | **Yes (Full track if logged into Spotify in browser)** | Spotify Embed player + our session switcher | Automatically activates when user is not logged into Spotify Premium or has no active device. Ensures the end-user can **always** hear and switch songs in the UI. |

---

## 3. Recommended Tech Stack (100% Node.js / TypeScript)

| Layer | Technology | Why |
| :--- | :--- | :--- |
| **Runtime & Language** | Node.js 22+ & TypeScript 5+ (npm workspaces) | Unified language across Backend, LangGraph Agent, MCP Servers, and Frontend; shared Zod schemas & types. |
| **Agent Orchestration** | `@langchain/langgraph` | Explicit cyclic/branching `StateGraph`, durable per-session checkpointing (`thread_id`), streaming node events. |
| **LLM Integration** | `@langchain/openai` (`gpt-4o-mini` default, `gpt-4o` optional) + `LLMFactory` | Uses OpenAI API now with structured JSON output (`withStructuredOutput(zodSchema)`); swappable to Anthropic/Gemini via 1 env var. |
| **MCP Client Bridge** | `@langchain/mcp-adapters` (`MultiServerMCPClient`) | Official LangChain.js adapter bridging MCP servers (`stdio` or Streamable HTTP) into LangChain tools. |
| **MCP Servers** | `@modelcontextprotocol/sdk` | Official TypeScript SDK for `mcp-weather` and `mcp-spotify`. |
| **Backend API** | Fastify (or Express) + SSE (`text/event-stream`) + Zod | Low-overhead async Node.js HTTP server streaming live agent reasoning steps and state updates to the UI. |
| **State & Caching** | Dev: `MemorySaver` + in-memory LRU cache. Prod: `@langchain/langgraph-checkpoint-postgres` + Redis | Enables horizontal scaling across stateless Node.js instances while keeping Spotify/Weather API calls fast and within rate limits. |
| **Frontend Sample UI** | React 19 + Vite + TypeScript + Tailwind CSS + Framer Motion / Canvas | Smooth dynamic weather theme transitions, animated weather particles, Spotify SDK / IFrame player, responsive layout. |

### Proposed Monorepo Structure

```text
weather-spotify-agent/
├── package.json                     # npm workspaces root
├── .env.example                     # OpenAI, Spotify, Last.fm, Redis/PG env vars
├── packages/
│   ├── shared/                      # Shared Zod schemas, WeatherTheme types, API DTOs
│   ├── mcp-weather/                 # Node.js Weather MCP Server (Open-Meteo + optional OWM)
│   └── mcp-spotify/                 # Node.js Spotify MCP Server (Search, Metadata, Playback)
├── apps/
│   ├── api/                         # Fastify Backend + LangGraph Agent + OAuth PKCE + SSE
│   │   └── src/
│   │       ├── agent/
│   │       │   ├── graph.ts         # LangGraph StateGraph definition
│   │       │   ├── state.ts         # Annotation.Root typed state
│   │       │   ├── nodes/           # weather, vibe, discovery, ranking, playback nodes
│   │       │   ├── llmFactory.ts    # Provider-agnostic ChatOpenAI factory
│   │       │   └── mcpRegistry.ts   # MultiServerMCPClient lifecycle manager
│   │       ├── routes/              # /api/sessions, /api/auth/spotify, /health
│   │       └── services/            # Cache, SessionStore, PopularityEnricher
│   └── web/                         # React + Vite Weather-Reactive UI
│       └── src/
│           ├── themes/              # Weather theme tokens & Canvas/CSS effects
│           ├── components/          # WeatherHero, DynamicBackdrop, PlayerCard, ArtistBar, TrackList
│           └── hooks/               # useWeatherSession, useSpotifyPlayer
└── docker-compose.yml               # Optional Postgres + Redis + API + MCP services for scale
```

---

## 4. High-Level System Architecture

```mermaid
flowchart TD
    User["End User (Browser)"] --> WebUI["React + Vite Weather-Reactive UI"]
    WebUI -->|"POST /api/sessions & SSE Stream"| API["Node.js API Gateway (Fastify)"]
    WebUI -->|"Web Playback SDK / IFrame Embed"| SpotifyAudio["Spotify Audio Stream"]

    API --> Graph["LangGraph StateGraph Orchestrator"]
    Graph --> LLM["LLM Factory (OpenAI ChatOpenAI)"]
    Graph --> Checkpointer["LangGraph Checkpointer (MemorySaver / PostgreSQL)"]
    Graph --> Cache["Cache Layer (LRU / Redis)"]
    Graph --> MCPClient["@langchain/mcp-adapters (MultiServerMCPClient)"]

    MCPClient -->|"stdio (dev) / Streamable HTTP (prod)"| WeatherMCP["Weather MCP Server"]
    MCPClient -->|"stdio (dev) / Streamable HTTP (prod)"| SpotifyMCP["Spotify MCP Server"]

    WeatherMCP --> OpenMeteo["Open-Meteo API (Geocoding + Forecast)"]
    SpotifyMCP --> SpotifyAPI["Spotify Web API (Search, Artists, Connect)"]
    SpotifyMCP -.->|"Optional Popularity Fallback"| LastFM["Last.fm API"]
```

---

## 5. LangGraph Agent Workflow & State Machine

Instead of an unpredictable open-ended ReAct loop (which burns tokens and latency), we use a **deterministic, tool-driven LangGraph `StateGraph`** where OpenAI handles reasoning/vibe extraction and MCP servers execute grounded tool calls.

```mermaid
flowchart TD
    Start(["START"]) --> Router{"Action Type?"}

    Router -->|"start_session (new location)"| FetchWeather["Node 1: fetch_weather (Weather MCP + Native Language)"]
    FetchWeather --> DeriveVibe["Node 2: derive_weather_vibe (OpenAI: Weather + Language Queries)"]
    DeriveVibe --> DiscoverMusic["Node 3: discover_tracks (Spotify MCP: Native Language First)"]
    DiscoverMusic --> LangCheck{"Found >= 5 Native Tracks?"}
    LangCheck -->|"Yes"| RankFilter["Node 4: rank_top_artists_and_songs (Top 5 Artists, 5-10 Songs)"]
    LangCheck -->|"No / Language Unknown"| FallbackEnglish["Node 3b: discover_english_fallback (Spotify MCP: English)"]
    FallbackEnglish --> RankFilter
    RankFilter --> PlayTrack["Node 5: execute_playback (Spotify MCP Play + 3-Song Guard)"]

    Router -->|"change_song (existing thread_id)"| CheckLimit{"playedTrackIds.length < 3?"}
    CheckLimit -->|"Yes"| PlayTrack
    CheckLimit -->|"No (Limit Reached)"| LimitBlocked["Node 6: return_limit_reached"]

    PlayTrack --> End(["END"])
    LimitBlocked --> End
```

### Core LangGraph State Schema (`Annotation.Root`)

```typescript
interface NativeLanguageInfo {
  code: string;                 // ISO 639-1, e.g. "ja", "hi", "ta", "es", "en"
  name: string;                 // e.g. "Japanese", "Hindi", "Tamil", "Spanish", "English"
  source: "region_map" | "country_map" | "llm_inferred" | "default_english";
  fallbackToEnglish: boolean;   // true if native language not found or < 5 native tracks returned
}

interface WeatherInfo {
  locationName: string;
  region?: string;              // e.g. "Tamil Nadu", "Quebec", "Tokyo"
  country: string;
  countryCode: string;          // ISO 3166-1 alpha-2, also used as Spotify market
  latitude: number;
  longitude: number;
  temperatureC: number;
  feelsLikeC: number;
  humidity: number;
  windSpeedKmh: number;
  conditionCode: number;
  conditionLabel: string;       // e.g. "Moderate Rain"
  themeKey: WeatherThemeKey;    // "sunny" | "clear_night" | "rain" | "storm" | "snow" | "cloudy" | "fog"
  isDay: boolean;
  nativeLanguage: NativeLanguageInfo;
}

interface WeatherMusicProfile {
  moodSummary: string;          // e.g. "Cozy, introspective lo-fi and acoustic indie for a rainy evening"
  genres: string[];             // e.g. ["indie folk", "lo-fi", "ambient pop"]
  energyLevel: "low" | "medium" | "high";
  targetLanguage: string;       // e.g. "Japanese" or "English"
  nativeSearchQueries: string[];   // 3-4 weather-filtered Spotify queries in/for native language
  englishFallbackQueries: string[]; // 3-4 English weather-filtered fallback queries
  uiAccentHint: string;
}

interface SessionState {
  sessionId: string;
  locationQuery: string;
  action: "start_session" | "change_song";
  requestedTrackId?: string;
  deviceId?: string;

  weather?: WeatherInfo;
  vibeProfile?: WeatherMusicProfile;
  topArtists: RankedArtist[];   // Max 5 popular artists
  topTracks: RankedTrack[];     // 5 to 10 weather-filtered tracks

  currentTrack?: RankedTrack;
  playedTrackIds: string[];     // Unique tracks played in this session
  maxSongsAllowed: number;      // Default: 3
  playbackMode: "spotify_connect" | "web_sdk" | "iframe_embed";
  limitReached: boolean;
  statusMessage: string;
}
```

---

## 6. Weather-Filtered Top 5 Artists & Top 5–10 Songs Algorithm

To satisfy *"if you get multiple songs, try to get the top 5 popular artists, top 5–10 songs, and filter with the weather"* reliably under Spotify's 2026 API rules:

1. **Location-to-Native-Language Resolution + Weather-to-Query Expansion (OpenAI Structured Output)**:
   - Resolves the location's native language via a deterministic **Region + Country Language Map** (e.g., `IN / Tamil Nadu -> Tamil`, `IN / Maharashtra -> Hindi / Marathi`, `JP -> Japanese`, `KR -> Korean`, `FR -> French`, `BR -> Portuguese`, `CA / Quebec -> French`). If no native language can be identified, `nativeLanguage` defaults immediately to **English (`en`)**.
   - OpenAI takes `conditionLabel`, `temperatureC`, `isDay`, `humidity`, `windSpeedKmh`, `locationName`, and `nativeLanguage` and generates:
     - **3–4 native-language weather search queries** (e.g., Rainy Mumbai -> `"monsoon hindi acoustic"`, `"barish bollywood chill"`, `"hindi lofi rain"`; Snowy Tokyo -> `"冬 バラード"`, `"japanese winter acoustic"`, `"j-pop snow chill"`).
     - **3–4 English fallback weather queries** (e.g., `"rainy night acoustic"`, `"cozy indie chill"`, `"lofi rain"`).
2. **Parallel Discovery via Spotify MCP (Native Language First + Automatic English Fallback)**:
   - Calls `spotify_search_tracks(query, limit=10, market=countryCode)` in parallel for the native-language queries (scoping to the local Spotify market while respecting Dev Mode `limit=10`).
   - **Automatic English Fallback**: If the native language was unknown/unmapped OR native queries yield fewer than **5 unique tracks**, LangGraph routes through `discover_english_fallback` using the English weather queries (`fallbackToEnglish = true`) and merges/replaces candidates so the user always gets a full 5–10 track playlist.
   - Deduplicates tracks by `track.id` and normalized `(title + primaryArtist)`.
3. **Weather & Language Relevance Filtering**:
   - OpenAI (`gpt-4o-mini`, fast structured batch call) scores each candidate's weather-mood fit (`0–10`) and confirms language alignment (native language or English fallback), filtering out off-vibe mismatches.
4. **Top 5 Popular Artists Selection**:
   - Groups surviving tracks by primary artist and computes an **Artist Popularity Score**:
     - **Tier 1 (Native Spotify)**: `artist.popularity` (0–100) + log-normalized `followers` when present.
     - **Tier 2 (Last.fm Enrichment)**: `artist.listeners` & `playcount` when Spotify Dev Mode omits `popularity`.
     - **Tier 3 (Zero-key Fallback)**: Aggregated Spotify search rank frequency + LLM popularity estimation.
   - Selects the **Top 5 distinct artists**.
5. **Top 5–10 Songs Selection**:
   - Ranks tracks belonging to those Top 5 artists (plus highest-scoring weather matches if fewer than 5 tracks exist) using a composite score:
     `Score = 0.55 * PopularityScore + 0.45 * WeatherFitScore`
   - Selects **5 to 10 tracks** with artist diversity cap (max 2 tracks per artist across the 5 artists = up to 10 songs!).
6. **Playback Trigger**:
   - Auto-selects Track #1 (`playedTrackIds = [track1.id]`, **1 of 3 played**) and calls `spotify_play_track` via Spotify MCP (or returns Web SDK / IFrame Embed playback payload).

---

## 7. Dynamic Weather-Reactive UI & 3-Song Playback UX

### 7.1 Weather-to-UI Theme Transformation Matrix

Whenever a user enters a location, the frontend transitions CSS custom properties (`transition: 800ms ease`) and swaps the live ambient canvas/SVG backdrop:

| Weather Theme (`themeKey`) | Palette & Background Gradient | Ambient Animated Effect | Card & Typography Feel |
| :--- | :--- | :--- | :--- |
| **`sunny`** (Clear Day) | Warm sky-blue to golden amber (`#38bdf8 -> #fbbf24`) | Soft radial sunbeams & floating light motes | Bright airy glass, warm gold accents |
| **`clear_night`** (Clear Night) | Deep midnight navy to indigo (`#0f172a -> #1e1b4b`) | Twinkling starfield & subtle moon glow | Sleek dark glass, soft silver-violet accents |
| **`rain` / `drizzle`** | Slate blue to stormy teal (`#1e293b -> #0f4c5c`) | Diagonal falling raindrop canvas streaks + subtle ripples | Frosted wet-glass cards, cyan accents |
| **`thunderstorm`** | Charcoal violet to deep ink (`#090d16 -> #2e1065`) | Heavy rain + occasional soft distant lightning flash | High-contrast neon-violet accents |
| **`snow`** | Crisp glacier blue to soft frost (`#cbd5e1 -> #e0f2fe`) | Gently drifting multi-depth snowflakes | Icy translucent glass, crisp slate typography |
| **`cloudy`** | Soft overcast steel to muted lavender (`#475569 -> #94a3b8`) | Slow drifting layered cloud silhouettes | Minimal matte glass, neutral slate accents |
| **`fog`** | Muted misty sage/grey (`#334155 -> #64748b`) | Slow horizontal mist/fog drift layers | Soft diffused blur cards |

### 7.2 3-Song Session Limit Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as Weather-Reactive UI
    participant API as Fastify API + LangGraph
    participant WMCP as Weather MCP
    participant SMCP as Spotify MCP

    User->>UI: Enter location ("Seattle")
    UI->>API: POST /api/sessions { location: "Seattle" }
    API->>WMCP: weather_geocode + weather_get_current
    WMCP-->>API: 11°C Moderate Rain (themeKey: "rain")
    API-->>UI: SSE event: weather_ready (UI morphs to Rain theme!)
    API->>SMCP: spotify_search_tracks (weather-filtered queries)
    SMCP-->>API: Candidate tracks + artist metadata
    API->>API: Rank Top 5 Artists & Top 5-10 Songs
    API->>SMCP: spotify_play_track (Track #1)
    API-->>UI: SSE event: ready (Now Playing #1, played: 1/3)

    User->>UI: Click "Change Song" (select Track #4)
    UI->>API: POST /api/sessions/:id/change-song { trackId: "track4" }
    API->>SMCP: spotify_play_track (Track #4)
    API-->>UI: 200 OK (Now Playing #4, played: 2/3, 1 change left)

    User->>UI: Click "Change Song" (select Track #7)
    UI->>API: POST /api/sessions/:id/change-song { trackId: "track7" }
    API->>SMCP: spotify_play_track (Track #7)
    API-->>UI: 200 OK (Now Playing #7, played: 3/3, limitReached: true)

    User->>UI: Attempts 4th song change
    UI-->>User: Controls locked ("3/3 songs played — enter a location for a new session")
```

### 7.3 Key Sample UI Components
1. **Location Search Bar**: City input + quick location chips (e.g., *Tokyo, Reykjavik, Mumbai, Seattle, Cairo*) + optional "Use My Location" GPS button.
2. **Agent Activity Ticker**: Live collapsible SSE status pill showing LangGraph steps (`Weather MCP -> OpenAI Vibe -> Spotify MCP -> Playing`).
3. **Weather Hero Card**: Displays location, temperature, feels-like, wind/humidity, condition icon, a **Language & Market badge** (e.g., `Japanese · JP` or `English (Default Fallback)`), and the AI's 1-sentence weather-to-music mood rationale.
4. **Now Playing Card + 3-Song Counter**:
   - Album art, track title, artist, weather-fit badge.
   - Visual **3-slot playback meter** (`Songs Played: 1 / 3`) + **"Next / Change Song"** button.
   - Embedded audio playback (Spotify Web Playback SDK when Premium connected; automatic Spotify IFrame Embed fallback otherwise).
5. **Top 5 Popular Artists Strip**: Circular artist avatars with rank badges & genre pills (clicking an artist highlights their tracks in the list below).
6. **Top 5–10 Curated Songs List**: Ranked track cards showing popularity/weather-fit tags and "Play" action (disabled once `3/3` limit is reached, with previously played tracks clearly marked).

---

## 8. REST & Streaming API Contract

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/sessions` | `POST` | Starts a new LangGraph session (`{ location, lat?, lon?, deviceId? }`). Returns `{ sessionId, streamUrl }`. |
| `/api/sessions/:id/stream` | `GET` (SSE) | Streams real-time LangGraph node events: `weather_resolved`, `vibe_derived`, `tracks_curated`, `playback_started`, `error`. |
| `/api/sessions/:id/change-song` | `POST` | Plays a different track (`{ trackId?, mode: "select" \| "next", deviceId? }`). Enforces `playedTrackIds.length < 3`; returns `409 Conflict` with `{ code: "SONG_LIMIT_REACHED" }` if exceeded. |
| `/api/sessions/:id` | `GET` | Fetches persisted session state from the LangGraph checkpointer (safe across page refreshes). |
| `/api/auth/spotify/login` | `GET` | One-time Spotify OAuth 2.0 PKCE login for the single dev account (optional — UI still works in Embed/Demo mode without login). |
| `/api/auth/spotify/callback` | `GET` | Exchanges OAuth code and persists the single dev account's access/refresh tokens locally (`.spotify-token.json`, auto-refreshed on expiry). |
| `/api/health` | `GET` | Checks API, OpenAI config, Weather MCP, and Spotify MCP health. |

---

## 9. Scalability, Reliability & Security

- **Horizontal API Scaling**: The Fastify API holds no local state in production. All LangGraph session states persist in PostgreSQL (`@langchain/langgraph-checkpoint-postgres`), and OAuth tokens + API caches live in Redis.
- **MCP Scaling**: Local dev runs MCP servers over `stdio` for zero-config ergonomics; production flips a single env config (`MCP_TRANSPORT=http`) to run `mcp-weather` and `mcp-spotify` as independently autoscaled **Streamable HTTP** MCP services.
- **Caching & Rate-Limit Protection**:
  - Weather responses cached in Redis by rounded `(lat, lon)` for **10 minutes**.
  - Spotify search & artist metadata cached by normalized query for **1 hour** (dramatically reducing Dev Mode rate-limit pressure).
  - LLM vibe mapping cached by `(themeKey, tempBucket, isDay)` when desired for ultra-low latency & OpenAI cost control.
- **Provider Portability**: `llmFactory.ts` abstracts model creation (`OPENAI_API_KEY`, `LLM_MODEL=gpt-4o-mini`) so switching providers or models later requires zero graph changes.
- **Single Dev User (v1) -> Multi-User Ready (v2)**: For v1, user types and multi-tenant auth are intentionally omitted—one developer Spotify OAuth token (`.spotify-token.json`) powers all requests. Because tokens are abstracted behind a `TokenStore` interface, scaling to multi-user later only requires swapping `FileTokenStore` for `RedisTokenStore(userId)`.
- **Security**:
  - OpenAI and Spotify client secrets stay strictly server-side (never exposed to the browser).
  - Spotify OAuth uses PKCE; the local dev token file is gitignored and auto-refreshed transparently inside the Spotify MCP auth layer.
  - Strict Zod input validation and rate limiting (`@fastify/rate-limit`) on `/api/sessions`.

---

## 10. Finalized Architectural Decisions

All key design choices have been confirmed:

| Decision Area | Confirmed Choice |
| :--- | :--- |
| **User Scope & Auth** | **Single dev user for v1** (ignore user types / multi-user auth for now). One local OAuth 2.0 PKCE token (`FileTokenStore`) abstracted behind a `TokenStore` interface for future multi-user scaling. |
| **Audio Playback Mode** | **Hybrid**: Spotify Connect / Web Playback SDK via MCP using the dev account, with automatic **Spotify IFrame Embed** fallback when no Spotify device is active or OAuth isn't linked yet. |
| **Spotify MCP Server** | **First-party TypeScript Spotify MCP** (`packages/mcp-spotify`) calling the official Spotify Web API directly with your **Spotify Developer Dashboard app** (`SPOTIFY_CLIENT_ID` via `.env`). Zero third-party GitHub Spotify MCP repos. |
| **Popularity Ranking Fallback** | **Tiered fallback**: native Spotify `popularity` if present -> optional **Last.fm API** (`listeners`/`playcount`) if `LASTFM_API_KEY` is configured -> Spotify search rank + OpenAI popularity & weather-vibe re-ranking. |
| **3-Song Session Limit** | **3 songs total per session**: initial weather-matched track = **1 / 3**, allowing up to **2 song changes** (enforced in LangGraph state and UI). |
| **Location-Based Native Language** | **Region + Country aware native language** resolution (e.g., Chennai -> Tamil, Tokyo -> Japanese, Madrid -> Spanish) with Spotify market scoping and **automatic fallback to English** if the native language is unknown or yields `< 5` tracks. |
| **Tech Stack & Weather** | **100% Node.js / TypeScript** monorepo (`@langchain/langgraph`, `@langchain/openai`, `@langchain/mcp-adapters`, `@modelcontextprotocol/sdk`, Fastify, React + Vite + Tailwind) + **Open-Meteo** Weather MCP (zero API key). |

---

## 11. Implementation Plan

1. **Monorepo & Shared Contracts (`packages/shared`)**: Initialize npm workspaces, TypeScript configs, shared Zod schemas for weather themes, ranked artists/tracks, and session state.
2. **Weather MCP Server (`packages/mcp-weather`)**: Implement Open-Meteo geocoding + current weather tools and WMO-to-theme normalization over MCP (`stdio` + Streamable HTTP support).
3. **Spotify MCP Server (`packages/mcp-spotify`)**: Implement Spotify Web API search, artist metadata, optional Last.fm popularity enrichment, device discovery, and Connect playback tools (plus clean demo/fallback catalog when Spotify credentials aren't configured yet).
4. **Backend API & LangGraph Orchestrator (`apps/api`)**: Build Fastify server, `LLMFactory` (OpenAI `ChatOpenAI`), `MultiServerMCPClient` registry, LangGraph `StateGraph` (weather -> vibe -> discovery -> top 5 artists / 5–10 tracks ranking -> playback with 3-song guard), SSE streaming, and Spotify OAuth PKCE routes.
5. **Weather-Reactive Sample UI (`apps/web`)**: Build React + Vite + Tailwind app with dynamic weather themes & animated backdrops (sunny, clear night, rain, thunderstorm, snow, cloudy, fog), live SSE agent progress bar, Now Playing player (Web Playback SDK + IFrame Embed fallback), `Songs Played: X / 3` counter & change controls, Top 5 Artists bar, and Top 5–10 Songs list.
6. **Verification & Documentation**: Add `.env.example`, `README.md`, unit/integration tests for ranking + 3-song limit enforcement, and verify the live app end-to-end.
