import { useEffect, useRef } from "react";
import { WEATHER_THEMES, type UiThemeKey } from "../themes/weatherThemes";

interface Props {
  themeKey: UiThemeKey;
}

export function DynamicWeatherBackdrop({ themeKey }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const theme = WEATHER_THEMES[themeKey] ?? WEATHER_THEMES.default;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      alpha: number;
      phase: number;
    }

    const count =
      themeKey === "rain" || themeKey === "thunderstorm"
        ? 150
        : themeKey === "drizzle"
          ? 85
          : themeKey === "snow"
            ? 110
            : themeKey === "clear_night" || themeKey === "default"
              ? 90
              : themeKey === "sunny"
                ? 45
                : 24;

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx:
        themeKey === "rain" || themeKey === "thunderstorm"
          ? -2.2 - Math.random() * 1.5
          : themeKey === "drizzle"
            ? -1.1
            : themeKey === "snow"
              ? (Math.random() - 0.5) * 0.8
              : themeKey === "cloudy" || themeKey === "fog"
                ? 0.25 + Math.random() * 0.45
                : (Math.random() - 0.5) * 0.3,
      vy:
        themeKey === "rain" || themeKey === "thunderstorm"
          ? 12 + Math.random() * 8
          : themeKey === "drizzle"
            ? 6 + Math.random() * 4
            : themeKey === "snow"
              ? 0.8 + Math.random() * 1.8
              : themeKey === "sunny"
                ? -0.25 - Math.random() * 0.35
                : 0,
      size:
        themeKey === "cloudy" || themeKey === "fog"
          ? 120 + Math.random() * 200
          : themeKey === "snow"
            ? 1.5 + Math.random() * 3.5
            : themeKey === "rain" || themeKey === "thunderstorm"
              ? 14 + Math.random() * 14
              : themeKey === "drizzle"
                ? 8 + Math.random() * 8
                : 1.2 + Math.random() * 2.2,
      alpha: 0.25 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    }));

    let flashAlpha = 0;
    let tick = 0;

    const draw = () => {
      tick += 0.016;
      ctx.clearRect(0, 0, width, height);

      // Sun glow for sunny theme
      if (themeKey === "sunny") {
        const grad = ctx.createRadialGradient(
          width * 0.85,
          height * 0.14,
          10,
          width * 0.85,
          height * 0.14,
          Math.max(width, height) * 0.45
        );
        grad.addColorStop(0, "rgba(254, 240, 138, 0.55)");
        grad.addColorStop(0.4, "rgba(251, 191, 36, 0.22)");
        grad.addColorStop(1, "rgba(251, 191, 36, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Moon glow for clear_night
      if (themeKey === "clear_night") {
        const grad = ctx.createRadialGradient(
          width * 0.84,
          height * 0.16,
          12,
          width * 0.84,
          height * 0.16,
          260
        );
        grad.addColorStop(0, "rgba(224, 231, 255, 0.35)");
        grad.addColorStop(0.5, "rgba(129, 140, 248, 0.12)");
        grad.addColorStop(1, "rgba(129, 140, 248, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      for (const p of particles) {
        if (themeKey === "rain" || themeKey === "drizzle" || themeKey === "thunderstorm") {
          ctx.strokeStyle =
            themeKey === "thunderstorm"
              ? `rgba(216, 180, 254, ${p.alpha * 0.55})`
              : `rgba(186, 230, 253, ${p.alpha * 0.55})`;
          ctx.lineWidth = themeKey === "drizzle" ? 1 : 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.4, p.y + p.size);
          ctx.stroke();

          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 30) {
            p.y = -20;
            p.x = Math.random() * (width + 120);
          }
          if (p.x < -40) p.x = width + 20;
        } else if (themeKey === "snow") {
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();

          p.x += p.vx + Math.sin(tick + p.phase) * 0.45;
          p.y += p.vy;
          if (p.y > height + 10) {
            p.y = -10;
            p.x = Math.random() * width;
          }
        } else if (themeKey === "cloudy" || themeKey === "fog") {
          const grad = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, p.size);
          const opacity = themeKey === "fog" ? 0.13 : 0.1;
          grad.addColorStop(0, `rgba(241, 245, 249, ${opacity})`);
          grad.addColorStop(1, "rgba(241, 245, 249, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();

          p.x += p.vx;
          if (p.x - p.size > width) {
            p.x = -p.size;
            p.y = Math.random() * height;
          }
        } else if (themeKey === "sunny") {
          const pulse = 0.5 + 0.5 * Math.sin(tick * 1.8 + p.phase);
          ctx.fillStyle = `rgba(254, 249, 195, ${p.alpha * pulse * 0.65})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.4, 0, Math.PI * 2);
          ctx.fill();

          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
        } else {
          // clear_night & default starfield
          const twinkle = 0.4 + 0.6 * Math.sin(tick * 2.2 + p.phase);
          ctx.fillStyle = `rgba(226, 232, 240, ${p.alpha * twinkle * 0.8})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle lightning flash in thunderstorm theme
      if (themeKey === "thunderstorm") {
        if (Math.random() < 0.004 && flashAlpha <= 0.01) {
          flashAlpha = 0.28;
        }
        if (flashAlpha > 0.005) {
          ctx.fillStyle = `rgba(233, 213, 255, ${flashAlpha})`;
          ctx.fillRect(0, 0, width, height);
          flashAlpha *= 0.86;
        }
      }

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
    };
  }, [themeKey]);

  return (
    <div
      className="fixed inset-0 -z-10 transition-all duration-1000 ease-in-out"
      style={{ background: theme.gradient }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="h-full w-full block" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/35" />
    </div>
  );
}
