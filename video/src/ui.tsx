// Shared look for the Bridger launch film: Apple-keynote restraint (black, big type, blur-in), Night Terminal palette.
import React from "react";
import { Easing, interpolate, random, useCurrentFrame } from "remotion";
import { loadFont as loadSora } from "@remotion/google-fonts/Sora";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

export const { fontFamily: SORA } = loadSora("normal", { weights: ["400", "600", "700", "800"], subsets: ["latin"] });
export const { fontFamily: MONO } = loadMono("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });

export const C = {
  bg: "#000000",
  surface: "#11151D",
  border: "#232A38",
  amber: "#FFB224",
  cyan: "#4FD8E8",
  text: "#F2F4F8",
  muted: "#8B94A7",
  danger: "#FF5C5C",
  green: "#5BE49B",
};

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const EASE = Easing.bezier(0.16, 1, 0.3, 1); // Apple-like: fast in, long settle
export const EASE_IO = Easing.bezier(0.65, 0, 0.35, 1);

/** 0→1 progress between two frames with the house easing. */
export const prog = (f: number, a: number, b: number, easing = EASE) => interpolate(f, [a, b], [0, 1], { ...clamp, easing });

/** Words that arrive with a soft blur, one after another (keynote style). */
export const BlurWords: React.FC<{ text: string; at: number; step?: number; dur?: number; style?: React.CSSProperties; wordStyle?: (i: number) => React.CSSProperties }> = ({ text, at, step = 5, dur = 22, style, wordStyle }) => {
  const f = useCurrentFrame();
  const words = text.split(" ");
  return (
    <span style={style}>
      {words.map((w, i) => {
        const p = prog(f, at + i * step, at + i * step + dur);
        return (
          <span key={i} style={{ display: "inline-block", whiteSpace: "pre", opacity: p, filter: `blur(${(1 - p) * 16}px)`, translate: `0 ${(1 - p) * 28}px`, ...(wordStyle ? wordStyle(i) : {}) }}>
            {w}
            {i < words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </span>
  );
};

/** Fade + blur out of a whole scene near its end. */
export const outro = (f: number, end: number, len = 14) => {
  const p = prog(f, end - len, end, EASE_IO);
  return { opacity: 1 - p, filter: `blur(${p * 12}px)` } as React.CSSProperties;
};

export const Title: React.FC<{ children: React.ReactNode; size?: number; style?: React.CSSProperties }> = ({ children, size = 120, style }) => (
  <div style={{ fontFamily: SORA, fontWeight: 700, fontSize: size, letterSpacing: "-0.035em", lineHeight: 1.05, color: C.text, textAlign: "center", ...style }}>{children}</div>
);

export const gradientText: React.CSSProperties = {
  backgroundImage: `linear-gradient(90deg, ${C.amber} 0%, #FFD27A 45%, ${C.cyan} 100%)`,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};

/** Base64url noise of the same length: what the relay sees. Changes every few frames. */
const ALPH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const noise = (len: number, seed: string | number, f: number, every = 3) =>
  Array.from({ length: len }, (_, i) => ALPH[Math.floor(random(`${seed}-${i}-${Math.floor(f / every)}`) * ALPH.length)]).join("");

/** Text that resolves from cipher noise into plain text, left to right (p: 0 = all noise, 1 = all plain). */
export const decrypt = (plain: string, p: number, seed: string, f: number) => {
  const n = Math.round(plain.length * p);
  return plain.slice(0, n) + noise(plain.length - n, seed, f).slice(0, plain.length - n);
};

/** Characters typed so far. */
export const typed = (text: string, f: number, at: number, cps = 38) => text.slice(0, Math.max(0, Math.floor(((f - at) * cps) / 30)));

/** Soft studio backdrop: black with a faint cool glow, like a keynote stage. */
export const Stage: React.FC<{ children?: React.ReactNode; glow?: string }> = ({ children, glow = "rgba(79,216,232,0.07)" }) => (
  <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse 70% 60% at 50% 45%, ${glow} 0%, rgba(0,0,0,0) 70%), ${C.bg}`, overflow: "hidden" }}>{children}</div>
);

/** The Bridger mark, drawn as SVG so every part can animate. viewBox 0 0 980 980 (same as brand/logo). */
export const Mark: React.FC<{ size: number; brackets?: number; arch?: number; scissors?: number; cut?: number; style?: React.CSSProperties }> = ({ size, brackets = 1, arch = 1, scissors = 1, cut = 0, style }) => {
  const archLen = 620;
  return (
    <svg width={size} height={size} viewBox="0 0 980 980" style={{ overflow: "visible", ...style }}>
      <defs>
        <filter id="g" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="10" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {/* brackets slide in from the sides */}
      <g opacity={brackets} transform={`translate(${(1 - brackets) * -180} 0)`}>
        <path d="M185 380 H95 V658 H185" fill="none" stroke={C.cyan} strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g opacity={brackets} transform={`translate(${(1 - brackets) * 180} 0)`}>
        <path d="M795 380 H885 V658 H795" fill="none" stroke={C.cyan} strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {/* deck + arch, drawn from both ends toward the middle; `cut` pulls the halves apart */}
      <g filter="url(#g)">
        <g transform={`translate(${-cut * 60} ${cut * 40}) rotate(${-cut * 8} 300 490)`}>
          <path d="M132 492 H470 M470 518 C330 530 230 600 208 682" fill="none" stroke={C.amber} strokeWidth="40" strokeDasharray={archLen} strokeDashoffset={archLen * (1 - arch)} />
        </g>
        <g transform={`translate(${cut * 60} ${cut * 40}) rotate(${cut * 8} 680 490)`}>
          <path d="M848 492 H510 M510 518 C650 530 750 600 772 682" fill="none" stroke={C.amber} strokeWidth="40" strokeDasharray={archLen} strokeDashoffset={archLen * (1 - arch)} />
        </g>
      </g>
      {/* scissors drop in, dashed cut line */}
      <g opacity={scissors} transform={`translate(0 ${(1 - scissors) * -60})`}>
        <circle cx="440" cy="326" r="22" fill="none" stroke={C.cyan} strokeWidth="16" />
        <circle cx="535" cy="326" r="22" fill="none" stroke={C.cyan} strokeWidth="16" />
        <path d="M455 345 L515 425 M520 345 L460 425" stroke={C.cyan} strokeWidth="18" strokeLinecap="round" />
        <path d="M490 442 V560" stroke={C.cyan} strokeWidth="18" strokeDasharray="22 14" />
      </g>
    </svg>
  );
};
