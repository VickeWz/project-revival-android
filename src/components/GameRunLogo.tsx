import { cn } from "@/lib/utils";

// GameRun's logo, redrawn as vectors from the original 348 px artwork (ring radius 92.5, stroke 22.5,
// arrow at 45°). The same shapes are in public/favicon.svg, and the app icons and splash images in
// public/ and assets/ are rendered from them.
const RING = "M173.5 115.5V81A92.5 92.5 0 1 1 110.4 105.9L168.25 163.75";
const HEAD = "M183.75 138.25L198.25 193.75L142.75 179.25Z";
export const LOGO_BACKGROUND = "#0a0a1c";

/**
 * GameRun's logo. "icon" is the app icon (the white symbol on its dark rounded square) and looks the
 * same in both looks; "mark" is only the symbol, in the current text colour, for dark or coloured
 * surfaces. Give a label when the logo stands alone; null hides it from screen readers when the name
 * is written next to it.
 */
export function GameRunLogo({ variant = "icon", className, label = "GameRun" }: {
  variant?: "icon" | "mark";
  className?: string;
  label?: string | null;
}) {
  const color = variant === "icon" ? "#ffffff" : "currentColor";
  return (
    <svg
      viewBox={variant === "icon" ? "0 0 348 348" : "66 66 216 216"}
      className={cn("shrink-0", className)}
      role={label ? "img" : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {variant === "icon" && <rect width="348" height="348" rx="80" fill={LOGO_BACKGROUND} />}
      <path d={RING} fill="none" stroke={color} strokeWidth={22.5} strokeLinejoin="miter" strokeMiterlimit={10} />
      <path d={HEAD} fill={color} stroke={color} strokeWidth={4} strokeLinejoin="round" />
    </svg>
  );
}
