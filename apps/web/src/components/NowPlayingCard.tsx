import {
  Disc3,
  ExternalLink,
  Lock,
  Pause,
  Play,
  Radio,
  SkipForward,
  Sparkles,
} from "lucide-react";
import type { PlaybackMode, RankedTrack } from "@ws/shared";
import type { WeatherThemeSpec } from "../themes/weatherThemes";

interface Props {
  track: RankedTrack;
  playedTrackIds: string[];
  maxSongsAllowed: number;
  remainingChanges: number;
  limitReached: boolean;
  playbackMode: PlaybackMode;
  playbackMessage?: string;
  changingSong: boolean;
  sdkReady: boolean;
  isPaused: boolean;
  onToggleSdkPlay: () => void;
  onNextSong: () => void;
  onFocusSearch: () => void;
  theme: WeatherThemeSpec;
}

export function NowPlayingCard({
  track,
  playedTrackIds,
  maxSongsAllowed,
  remainingChanges,
  limitReached,
  playbackMode,
  playbackMessage,
  changingSong,
  sdkReady,
  isPaused,
  onToggleSdkPlay,
  onNextSong,
  onFocusSearch,
  theme,
}: Props) {
  const playedCount = playedTrackIds.length;
  const usingLiveSdk = playbackMode === "web_sdk" && sdkReady;

  return (
    <section
      className="rounded-3xl p-6 backdrop-blur-xl transition-all duration-700 shadow-2xl"
      style={{
        backgroundColor: theme.cardBg,
        border: `1px solid ${theme.cardBorder}`,
        color: theme.textPrimary,
      }}
    >
      {/* Header Row: Now Playing Badge + 3-Song Meter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 items-end gap-0.5 px-1">
            <span
              className="eq-bar w-1 h-4 rounded-full"
              style={{ backgroundColor: theme.accent }}
            />
            <span
              className="eq-bar eq-bar-2 w-1 h-5 rounded-full"
              style={{ backgroundColor: theme.accent }}
            />
            <span
              className="eq-bar eq-bar-3 w-1 h-3 rounded-full"
              style={{ backgroundColor: theme.accent }}
            />
          </div>
          <span className="text-xs font-bold uppercase tracking-widest opacity-90">
            Now Playing via Spotify MCP
          </span>
        </div>

        {/* 3-Song Session Counter */}
        <div
          className="flex items-center gap-3 rounded-full px-3.5 py-1.5 text-xs font-semibold"
          style={{
            backgroundColor: limitReached ? "rgba(239, 68, 68, 0.22)" : theme.badgeBg,
            border: `1px solid ${limitReached ? "rgba(248, 113, 113, 0.45)" : theme.cardBorder}`,
          }}
        >
          <div className="flex items-center gap-1.5">
            {Array.from({ length: maxSongsAllowed }, (_, idx) => {
              const filled = idx < playedCount;
              return (
                <span
                  key={idx}
                  className="h-2.5 w-2.5 rounded-full transition-all duration-300"
                  style={{
                    backgroundColor: filled
                      ? limitReached
                        ? "#f87171"
                        : theme.accent
                      : "rgba(255,255,255,0.22)",
                  }}
                />
              );
            })}
          </div>
          <span>
            Songs Played: {playedCount} / {maxSongsAllowed}
            {!limitReached && ` · ${remainingChanges} change${remainingChanges === 1 ? "" : "s"} left`}
          </span>
        </div>
      </div>

      {/* Main Track Showcase */}
      <div className="mt-5 flex flex-col gap-5 md:flex-row md:items-center">
        <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl shadow-lg bg-black/30">
          {track.albumImageUrl ? (
            <img
              src={track.albumImageUrl}
              alt={track.albumName}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Disc3 className="h-12 w-12 opacity-60" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
            >
              <Sparkles className="h-3 w-3" />
              Weather Fit {track.weatherFitScore}%
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: theme.badgeBg }}
            >
              {track.languageTag}
            </span>
          </div>

          <h3 className="mt-2 truncate text-2xl font-bold tracking-tight">{track.name}</h3>
          <p className="truncate text-sm font-medium" style={{ color: theme.textSecondary }}>
            {track.artistNames.join(", ")} · {track.albumName}
          </p>
          <p className="mt-1.5 text-xs italic opacity-80">{track.weatherFitReason}</p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5 md:flex-col md:items-end">
          <div className="flex items-center gap-2">
            {usingLiveSdk && (
              <button
                type="button"
                onClick={onToggleSdkPlay}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:brightness-110 cursor-pointer"
                style={{ backgroundColor: theme.buttonBg }}
              >
                {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                {isPaused ? "Resume" : "Pause"}
              </button>
            )}

            <button
              type="button"
              disabled={limitReached || changingSong}
              onClick={onNextSong}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                backgroundColor: limitReached ? "rgba(255,255,255,0.12)" : theme.buttonBg,
                color: limitReached ? "#ffffff" : "#090d16",
              }}
            >
              {limitReached ? (
                <>
                  <Lock className="h-4 w-4" />
                  Limit Reached ({maxSongsAllowed}/{maxSongsAllowed})
                </>
              ) : (
                <>
                  <SkipForward className="h-4 w-4" />
                  {changingSong ? "Switching..." : "Change Song"}
                </>
              )}
            </button>
          </div>

          {track.externalUrl && (
            <a
              href={track.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium opacity-80 hover:opacity-100 underline-offset-2 hover:underline"
            >
              Open in Spotify
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Live Audio Player: Spotify Embed / Native Fallback Preview Audio / Connect SDK */}
      <div className="mt-5">
        {playbackMode === "audio_preview" && track.previewUrl ? (
          <div
            className="flex flex-col gap-2 rounded-2xl p-4"
            style={{
              backgroundColor: "rgba(0, 0, 0, 0.28)",
              border: `1px solid ${theme.cardBorder}`,
            }}
          >
            <audio
              key={track.id}
              controls
              autoPlay
              src={track.previewUrl}
              className="w-full h-10"
            />
            {playbackMessage && (
              <p className="text-xs text-amber-200/90">{playbackMessage}</p>
            )}
          </div>
        ) : playbackMode === "iframe_embed" && track.embedUrl ? (
          <div className="overflow-hidden rounded-2xl bg-black/25">
            <iframe
              key={track.id}
              title={`Spotify Player - ${track.name}`}
              src={track.embedUrl}
              width="100%"
              height="152"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="eager"
              className="border-0 block"
            />
          </div>
        ) : (
          <div
            className="flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-medium"
            style={{ backgroundColor: "rgba(16, 185, 129, 0.16)", border: "1px solid rgba(52, 211, 153, 0.35)" }}
          >
            <Radio className="h-4 w-4 text-emerald-300 animate-pulse" />
            <span>{playbackMessage || "Streaming live via Spotify Connect"}</span>
          </div>
        )}
      </div>

      {playbackMode === "iframe_embed" && playbackMessage && (
        <p className="mt-2.5 text-xs opacity-75">{playbackMessage}</p>
      )}

      {/* Limit Reached Callout */}
      {limitReached && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-rose-300 shrink-0" />
            <span>
              You&apos;ve played all <strong>{maxSongsAllowed} songs</strong> allowed in this
              session. Search a new location to reset the counter and explore a new weather vibe!
            </span>
          </div>
          <button
            type="button"
            onClick={onFocusSearch}
            className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold text-white hover:bg-white/25 transition cursor-pointer"
          >
            New Location
          </button>
        </div>
      )}
    </section>
  );
}
