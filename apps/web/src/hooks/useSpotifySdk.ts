import { useEffect, useRef, useState } from "react";

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  togglePlay: () => Promise<void>;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
  }
}

export function useSpotifySdk(connected: boolean) {
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);
  const [sdkReady, setSdkReady] = useState(false);
  const [isPaused, setIsPaused] = useState(true);
  const playerRef = useRef<SpotifyPlayerInstance | null>(null);

  useEffect(() => {
    if (!connected) {
      playerRef.current?.disconnect();
      playerRef.current = null;
      setDeviceId(undefined);
      setSdkReady(false);
      return;
    }

    let cancelled = false;

    const initPlayer = () => {
      if (cancelled || !window.Spotify || playerRef.current) return;

      const player = new window.Spotify.Player({
        name: "WeatherVibe AI Web Player",
        volume: 0.75,
        getOAuthToken: async (cb) => {
          try {
            const res = await fetch("/api/auth/spotify/token");
            if (!res.ok) return;
            const data = (await res.json()) as { accessToken?: string };
            if (data.accessToken) cb(data.accessToken);
          } catch {
            // ignore token fetch error
          }
        },
      });

      player.addListener("ready", (payload) => {
        const { device_id } = payload as { device_id: string };
        if (!cancelled) {
          setDeviceId(device_id);
          setSdkReady(true);
        }
      });

      player.addListener("not_ready", () => {
        if (!cancelled) {
          setSdkReady(false);
          setDeviceId(undefined);
        }
      });

      player.addListener("player_state_changed", (payload) => {
        const state = payload as { paused?: boolean } | null;
        if (!cancelled && state) {
          setIsPaused(Boolean(state.paused));
        }
      });

      playerRef.current = player;
      void player.connect();
    };

    if (window.Spotify) {
      initPlayer();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initPlayer;
      if (!document.getElementById("spotify-web-playback-sdk")) {
        const script = document.createElement("script");
        script.id = "spotify-web-playback-sdk";
        script.src = "https://sdk.scdn.co/spotify-player.js";
        script.async = true;
        document.body.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      playerRef.current?.disconnect();
      playerRef.current = null;
    };
  }, [connected]);

  const togglePlay = async () => {
    await playerRef.current?.togglePlay();
  };

  return { deviceId, sdkReady, isPaused, togglePlay };
}
