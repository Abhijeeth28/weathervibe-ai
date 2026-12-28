import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Loader2,
  LogOut,
  MapPin,
  Music,
  Search,
  Sparkles,
} from "lucide-react";
import type {
  AgentStepEvent,
  SessionStateResponse,
  WeatherInfo,
  WeatherMusicProfile,
} from "@ws/shared";
import { DynamicWeatherBackdrop } from "./components/DynamicWeatherBackdrop";
import { NowPlayingCard } from "./components/NowPlayingCard";
import { TopArtistsBar } from "./components/TopArtistsBar";
import { TrackList } from "./components/TrackList";
import { WeatherHeroCard } from "./components/WeatherHeroCard";
import { useSpotifySdk } from "./hooks/useSpotifySdk";
import { WEATHER_THEMES, type UiThemeKey } from "./themes/weatherThemes";

const PRESET_CITIES = [
  "Tokyo",
  "Mumbai",
  "Chennai",
  "Reykjavik",
  "Madrid",
  "Seattle",
  "Seoul",
  "London",
];

interface HealthInfo {
  openaiConfigured: boolean;
  spotifyUserConnected: boolean;
  maxSongsPerSession: number;
}

export default function App() {
  const [query, setQuery] = useState("");
  const [session, setSession] = useState<SessionStateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [changingSong, setChangingSong] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const themeKey: UiThemeKey = session?.weather?.themeKey ?? "default";
  const theme = WEATHER_THEMES[themeKey] ?? WEATHER_THEMES.default;

  const { deviceId, sdkReady, isPaused, togglePlay } = useSpotifySdk(
    Boolean(health?.spotifyUserConnected)
  );

  // Check API & Spotify auth status on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("spotify_error")) {
      setErrorMsg(`Spotify login error: ${params.get("spotify_error")}`);
    }
    if (params.has("spotify_connected") || params.has("spotify_error")) {
      window.history.replaceState({}, "", "/");
    }

    fetch("/api/health")
      .then((r) => r.json())
      .then((data: HealthInfo) => setHealth(data))
      .catch(() => {
        // API may still be starting
      });

    return () => {
      eventSourceRef.current?.close();
    };
  }, []);

  const startLocationSession = async (payload: {
    location?: string;
    latitude?: number;
    longitude?: number;
  }) => {
    eventSourceRef.current?.close();
    setErrorMsg(null);
    setSelectedArtistId(null);
    setLoading(true);

    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          ...(deviceId ? { deviceId } : {}),
        }),
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Failed to start session (HTTP ${res.status})`);
      }

      const data = (await res.json()) as {
        sessionId: string;
        streamUrl: string;
        session: SessionStateResponse;
      };

      setSession(data.session);

      // Subscribe to SSE for real-time weather theme morph + LangGraph steps
      const es = new EventSource(data.streamUrl);
      eventSourceRef.current = es;

      es.addEventListener("step", (evt) => {
        const parsed = JSON.parse((evt as MessageEvent).data) as { steps: AgentStepEvent[] };
        setSession((prev) => (prev ? { ...prev, agentSteps: parsed.steps } : prev));
      });

      es.addEventListener("weather_resolved", (evt) => {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          weather: WeatherInfo;
          steps: AgentStepEvent[];
        };
        setSession((prev) =>
          prev
            ? {
                ...prev,
                weather: parsed.weather,
                agentSteps: parsed.steps,
                languageFallbackUsed: parsed.weather.nativeLanguage.fallbackToEnglish,
              }
            : prev
        );
      });

      es.addEventListener("vibe_derived", (evt) => {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          vibeProfile: WeatherMusicProfile;
          llmMode: "openai" | "heuristic_fallback";
          steps: AgentStepEvent[];
        };
        setSession((prev) =>
          prev
            ? {
                ...prev,
                vibeProfile: parsed.vibeProfile,
                llmMode: parsed.llmMode,
                agentSteps: parsed.steps,
              }
            : prev
        );
      });

      es.addEventListener("session_ready", (evt) => {
        const finalState = JSON.parse((evt as MessageEvent).data) as SessionStateResponse;
        setSession(finalState);
        setLoading(false);
        es.close();
      });

      es.addEventListener("session_error", (evt) => {
        const failed = JSON.parse((evt as MessageEvent).data) as SessionStateResponse;
        setSession(failed);
        setErrorMsg(failed.error || "Agent encountered an error.");
        setLoading(false);
        es.close();
      });

      es.onerror = () => {
        es.close();
        setLoading(false);
      };
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not reach API server.");
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    void startLocationSession({ location: query.trim() });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Geolocation is not supported in this browser.");
      return;
    }
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setQuery("My Location");
        void startLocationSession({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        setErrorMsg("Location permission denied. Please type a city name instead.");
      }
    );
  };

  const handleChangeSong = async (opts: { trackId?: string; mode: "select" | "next" }) => {
    if (!session || changingSong) return;
    setChangingSong(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/sessions/${session.sessionId}/change-song`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...opts,
          ...(deviceId ? { deviceId } : {}),
        }),
      });

      const data = (await res.json()) as SessionStateResponse & {
        error?: string;
        session?: SessionStateResponse;
      };

      if (!res.ok) {
        if (data.session) setSession(data.session);
        setErrorMsg(data.error || "Unable to switch song.");
        return;
      }

      setSession(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to switch song.");
    } finally {
      setChangingSong(false);
    }
  };

  const handleSpotifyDisconnect = async () => {
    await fetch("/api/auth/spotify/logout", { method: "POST" });
    setHealth((prev) => (prev ? { ...prev, spotifyUserConnected: false } : prev));
  };

  return (
    <div className="relative min-h-screen text-white">
      <DynamicWeatherBackdrop themeKey={themeKey} />

      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 lg:py-10">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-2xl shadow-lg backdrop-blur-md"
              style={{ backgroundColor: theme.accentSoft, border: `1px solid ${theme.cardBorder}` }}
            >
              <Music className="h-5 w-5" style={{ color: theme.accent }} />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">WeatherVibe AI</h1>
              <p className="text-xs opacity-80">
                LangGraph · Weather MCP · Spotify MCP · {theme.label}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {health && !health.openaiConfigured && (
              <span
                className="rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-md"
                style={{
                  backgroundColor: "rgba(251, 191, 36, 0.2)",
                  border: "1px solid rgba(251, 191, 36, 0.4)",
                }}
                title="Add OPENAI_API_KEY in .env to enable GPT-4o-mini structured curation"
              >
                Smart Fallback Mode (Add OPENAI_API_KEY for GPT)
              </span>
            )}

            {health?.spotifyUserConnected ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-1.5 text-xs font-semibold text-emerald-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Spotify Connected {sdkReady ? "· Web SDK Ready" : ""}
                </span>
                <button
                  type="button"
                  onClick={handleSpotifyDisconnect}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20 transition cursor-pointer"
                  title="Disconnect Spotify dev account"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <a
                href="http://127.0.0.1:3001/api/auth/spotify/login"
                className="inline-flex items-center gap-2 rounded-full bg-[#1DB954] px-4 py-2 text-xs font-bold text-slate-950 shadow-lg hover:brightness-110 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Connect Spotify (Full Playback)
              </a>
            )}
          </div>
        </header>

        {/* Location Search Card */}
        <section
          className="rounded-3xl p-5 backdrop-blur-xl transition-all duration-700 shadow-2xl"
          style={{
            backgroundColor: theme.cardBg,
            border: `1px solid ${theme.cardBorder}`,
          }}
        >
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <MapPin className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 opacity-65" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter a city or location (e.g. Tokyo, Mumbai, Chennai, Seattle)..."
                className="w-full rounded-2xl bg-black/25 py-3.5 pl-12 pr-4 text-sm text-white placeholder-white/55 outline-none ring-1 ring-white/15 focus:ring-2 focus:ring-white/45 transition"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleUseMyLocation}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/12 px-4 py-3.5 text-sm font-semibold hover:bg-white/20 transition cursor-pointer disabled:opacity-50"
                title="Use your browser GPS location"
              >
                <Compass className="h-4 w-4" />
                <span className="hidden sm:inline">My Location</span>
              </button>

              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg transition hover:brightness-110 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: theme.buttonBg }}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Curating...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    Match Weather & Play
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick Location Chips */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span className="text-xs opacity-70">Try a vibe:</span>
            {PRESET_CITIES.map((city) => (
              <button
                key={city}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuery(city);
                  void startLocationSession({ location: city });
                }}
                className="rounded-full px-3 py-1 text-xs font-medium transition hover:bg-white/25 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: theme.badgeBg }}
              >
                {city}
              </button>
            ))}
          </div>
        </section>

        {/* Error Alert */}
        {errorMsg && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/40 px-4 py-3 text-sm text-rose-100 backdrop-blur-md">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Live LangGraph + MCP Pipeline Status */}
        {session && session.agentSteps.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {session.agentSteps.map((step) => (
              <div
                key={step.step}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-md"
                style={{
                  backgroundColor: theme.cardBg,
                  border: `1px solid ${theme.cardBorder}`,
                }}
                title={step.detail}
              >
                {step.status === "running" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: theme.accent }} />
                ) : step.status === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 text-rose-300" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                )}
                <span>{step.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Weather Hero Card (morphs UI theme as soon as weather resolves!) */}
        {session?.weather && (
          <WeatherHeroCard
            weather={session.weather}
            vibeProfile={session.vibeProfile}
            languageFallbackUsed={session.languageFallbackUsed}
            theme={theme}
          />
        )}

        {/* Now Playing + 3-Song Cap */}
        {session?.currentTrack && (
          <NowPlayingCard
            track={session.currentTrack}
            playedTrackIds={session.playedTrackIds}
            maxSongsAllowed={session.maxSongsAllowed}
            remainingChanges={session.remainingChanges}
            limitReached={session.limitReached}
            playbackMode={session.playbackMode}
            playbackMessage={session.playbackMessage}
            changingSong={changingSong}
            sdkReady={sdkReady}
            isPaused={isPaused}
            onToggleSdkPlay={togglePlay}
            onNextSong={() => void handleChangeSong({ mode: "next" })}
            onFocusSearch={() => searchInputRef.current?.focus()}
            theme={theme}
          />
        )}

        {/* Top 5 Popular Artists */}
        {session && session.topArtists.length > 0 && (
          <TopArtistsBar
            artists={session.topArtists}
            selectedArtistId={selectedArtistId}
            onSelectArtist={setSelectedArtistId}
            theme={theme}
          />
        )}

        {/* Top 5-10 Curated Weather Songs */}
        {session && session.topTracks.length > 0 && (
          <TrackList
            tracks={session.topTracks}
            currentTrackId={session.currentTrack?.id}
            playedTrackIds={session.playedTrackIds}
            limitReached={session.limitReached}
            changingSong={changingSong}
            filterArtistId={selectedArtistId}
            onSelectTrack={(trackId) =>
              void handleChangeSong({ trackId, mode: "select" })
            }
            theme={theme}
          />
        )}

        {/* Empty State */}
        {!session && !loading && (
          <div
            className="rounded-3xl p-10 text-center backdrop-blur-xl"
            style={{
              backgroundColor: theme.cardBg,
              border: `1px solid ${theme.cardBorder}`,
            }}
          >
            <Sparkles className="mx-auto h-10 w-10 mb-3" style={{ color: theme.accent }} />
            <h2 className="text-xl font-bold">Share any location to transform the vibe</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm opacity-80">
              Our LangGraph agent fetches live weather &amp; resolves the region&apos;s native
              language (defaulting to English when unavailable), morphs this UI to match the sky,
              curates the <strong>Top 5 popular artists</strong> and{" "}
              <strong>Top 5–10 weather-filtered songs</strong> via Spotify MCP, and lets you switch
              up to <strong>3 songs per session</strong>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
