import { Crown, Music2 } from "lucide-react";
import type { RankedArtist } from "@ws/shared";
import type { WeatherThemeSpec } from "../themes/weatherThemes";

interface Props {
  artists: RankedArtist[];
  selectedArtistId: string | null;
  onSelectArtist: (artistId: string | null) => void;
  theme: WeatherThemeSpec;
}

export function TopArtistsBar({
  artists,
  selectedArtistId,
  onSelectArtist,
  theme,
}: Props) {
  if (artists.length === 0) return null;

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
          <Crown className="h-4 w-4" style={{ color: theme.accent }} />
          <h3 className="text-sm font-bold uppercase tracking-wider">
            Top {artists.length} Popular Artists for This Weather
          </h3>
        </div>
        {selectedArtistId && (
          <button
            type="button"
            onClick={() => onSelectArtist(null)}
            className="text-xs font-medium underline underline-offset-2 opacity-80 hover:opacity-100 cursor-pointer"
          >
            Show all songs
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {artists.map((artist, index) => {
          const isSelected = selectedArtistId === artist.id;
          return (
            <button
              key={artist.id}
              type="button"
              onClick={() => onSelectArtist(isSelected ? null : artist.id)}
              className="group flex flex-col items-center rounded-2xl p-3 text-center transition-all duration-200 cursor-pointer hover:-translate-y-0.5"
              style={{
                backgroundColor: isSelected ? theme.accentSoft : "rgba(0, 0, 0, 0.22)",
                border: `1px solid ${isSelected ? theme.accent : theme.cardBorder}`,
              }}
            >
              <div className="relative mb-2.5">
                <div className="h-16 w-16 overflow-hidden rounded-full bg-black/30 ring-2 ring-white/15">
                  {artist.imageUrl ? (
                    <img
                      src={artist.imageUrl}
                      alt={artist.name}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Music2 className="h-6 w-6 opacity-60" />
                    </div>
                  )}
                </div>
                <span
                  className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-slate-950 shadow"
                  style={{ backgroundColor: theme.accent }}
                >
                  #{index + 1}
                </span>
              </div>

              <span className="w-full truncate text-sm font-semibold">{artist.name}</span>
              <span className="mt-0.5 text-[11px] opacity-75">
                Popularity {artist.popularityScore} · {artist.trackCount} track
                {artist.trackCount === 1 ? "" : "s"}
              </span>
              {artist.genres[0] && (
                <span
                  className="mt-1.5 max-w-full truncate rounded-full px-2 py-0.5 text-[10px] capitalize"
                  style={{ backgroundColor: theme.badgeBg }}
                >
                  {artist.genres[0]}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
