import { CheckCircle2, ListMusic, Lock, Play } from "lucide-react";
import type { RankedTrack } from "@ws/shared";
import type { WeatherThemeSpec } from "../themes/weatherThemes";

interface Props {
  tracks: RankedTrack[];
  currentTrackId?: string;
  playedTrackIds: string[];
  limitReached: boolean;
  changingSong: boolean;
  filterArtistId: string | null;
  onSelectTrack: (trackId: string) => void;
  theme: WeatherThemeSpec;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function TrackList({
  tracks,
  currentTrackId,
  playedTrackIds,
  limitReached,
  changingSong,
  filterArtistId,
  onSelectTrack,
  theme,
}: Props) {
  const visibleTracks = filterArtistId
    ? tracks.filter((t) => t.artistId === filterArtistId)
    : tracks;

  if (visibleTracks.length === 0) return null;

  return (
    <section
      className="rounded-3xl p-5 backdrop-blur-xl transition-all duration-700 shadow-xl"
      style={{
        backgroundColor: theme.cardBg,
        border: `1px solid ${theme.cardBorder}`,
        color: theme.textPrimary,
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ListMusic className="h-4 w-4" style={{ color: theme.accent }} />
          <h3 className="text-sm font-bold uppercase tracking-wider">
            Curated Weather Playlist ({visibleTracks.length} Songs)
          </h3>
        </div>
        <span className="text-xs opacity-75">
          {limitReached
            ? "Session limit reached (3/3 played)"
            : "Click any song to switch playback"}
        </span>
      </div>

      <div className="space-y-2">
        {visibleTracks.map((track, index) => {
          const isCurrent = track.id === currentTrackId;
          const wasPlayed = playedTrackIds.includes(track.id);
          const isLocked = limitReached && !wasPlayed;

          return (
            <div
              key={track.id}
              className="flex items-center gap-3.5 rounded-2xl p-3 transition-all duration-200"
              style={{
                backgroundColor: isCurrent ? theme.accentSoft : "rgba(0, 0, 0, 0.22)",
                border: `1px solid ${isCurrent ? theme.accent : "transparent"}`,
                opacity: isLocked ? 0.58 : 1,
              }}
            >
              <span className="w-6 text-center text-xs font-bold opacity-70">{index + 1}</span>

              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-black/30">
                {track.albumImageUrl && (
                  <img
                    src={track.albumImageUrl}
                    alt={track.albumName}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold">{track.name}</p>
                  {wasPlayed && !isCurrent && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Played
                    </span>
                  )}
                </div>
                <p className="truncate text-xs opacity-80">
                  {track.artistNames.join(", ")} · {track.albumName}
                </p>
                <p className="mt-0.5 truncate text-[11px] opacity-65">
                  {track.weatherFitReason}
                </p>
              </div>

              <div className="hidden sm:flex items-center gap-2 text-xs">
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: theme.badgeBg }}
                  title="Composite score (55% popularity + 45% weather fit)"
                >
                  Score {track.compositeScore}
                </span>
                <span className="w-10 text-right font-mono opacity-70">
                  {formatDuration(track.durationMs)}
                </span>
              </div>

              <button
                type="button"
                disabled={isCurrent || isLocked || changingSong}
                onClick={() => onSelectTrack(track.id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: isCurrent
                    ? "rgba(255,255,255,0.16)"
                    : isLocked
                      ? "rgba(255,255,255,0.08)"
                      : theme.buttonBg,
                  color: isCurrent || isLocked ? "#ffffff" : "#090d16",
                }}
              >
                {isCurrent ? (
                  "Playing"
                ) : isLocked ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Locked
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {wasPlayed ? "Replay" : "Play"}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
