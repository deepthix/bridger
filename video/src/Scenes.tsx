// Bridger launch film — scenes. Every scene uses its own local frame (inside a <Sequence>).
import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame } from "remotion";
import { BlurWords, C, EASE_IO, MONO, Mark, SORA, Stage, Title, clamp, decrypt, gradientText, noise, outro, prog, typed } from "./ui";

// ---------- 1. Your Claude. Their Claude. ----------
export const SceneOpen: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const blink = Math.floor(f / 15) % 2 === 0 ? 1 : 0;
  const split = prog(f, 52, 80, EASE_IO); // the first line moves up to make room
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", ...outro(f, dur) }}>
        {/* a lone cursor before anything is said */}
        <div style={{ position: "absolute", width: 22, height: 74, background: C.cyan, opacity: f < 18 ? blink : 0, boxShadow: `0 0 30px ${C.cyan}` }} />
        <div style={{ translate: `0 ${-split * 80}px` }}>
          <Title size={150}><BlurWords text="Your Claude." at={18} step={6} /></Title>
        </div>
        <div style={{ position: "absolute", translate: `0 ${90}px` }}>
          <Title size={150} style={{ color: C.muted }}><BlurWords text="Their Claude." at={62} step={6} /></Title>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 2. Two people. Two machines. One bridge. ----------
export const SceneOne: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 18, ...outro(f, dur) }}>
        <Title size={96} style={{ color: C.muted, fontWeight: 600 }}><BlurWords text="Two people. Two machines." at={4} step={5} /></Title>
        <Title size={150}><BlurWords text="One bridge." at={40} step={7} wordStyle={() => gradientText} /></Title>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 3. The mark builds itself, then the name ----------
export const SceneLogo: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  return (
    <Stage glow="rgba(255,178,36,0.08)">
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", ...outro(f, dur) }}>
        <div style={{ scale: interpolate(f, [0, dur], [0.96, 1.04], clamp), marginTop: -60 }}>
          <Mark size={520} brackets={prog(f, 0, 24)} arch={prog(f, 14, 46, EASE_IO)} scissors={prog(f, 40, 58)} />
        </div>
        <Title size={124} style={{ marginTop: -150, fontWeight: 800 }}><BlurWords text="Bridger" at={50} /></Title>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 4. The demo: two terminals, one bridge, a message crosses encrypted ----------
type Line = { at: number; text: string; color?: string; type?: boolean; bold?: boolean };
const Terminal: React.FC<{ who: string; app: string; lines: Line[]; style?: React.CSSProperties; accent: string; dim?: number }> = ({ who, app, lines, style, accent }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "absolute", width: 850, height: 590, borderRadius: 24, background: `linear-gradient(180deg, #161B25 0%, ${C.surface} 100%)`, border: `1px solid ${C.border}`, boxShadow: `0 40px 120px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.03), 0 0 80px ${accent}14`, overflow: "hidden", ...style }}>
      <div style={{ height: 60, display: "flex", alignItems: "center", gap: 10, padding: "0 22px", borderBottom: `1px solid ${C.border}` }}>
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 14, height: 14, borderRadius: 7, background: c, opacity: 0.85 }} />)}
        <div style={{ marginLeft: 16, fontFamily: SORA, fontSize: 26, color: C.muted }}>
          <span style={{ color: C.text, fontWeight: 600 }}>{who}</span> · {app}
        </div>
      </div>
      <div style={{ padding: "24px 30px", fontFamily: MONO, fontSize: 30, lineHeight: 1.5, color: C.text }}>
        {lines.filter((l) => f >= l.at).map((l, i) => {
          const t = l.type ? typed(l.text, f, l.at) : l.text;
          const appear = prog(f, l.at, l.at + 10);
          const typing = l.type && t.length < l.text.length;
          return (
            <div key={i} style={{ color: l.color || C.text, fontWeight: l.bold ? 600 : 400, opacity: l.type ? 1 : appear, translate: `0 ${(1 - appear) * 8}px`, whiteSpace: "pre-wrap" }}>
              {t}
              {typing ? <span style={{ background: C.cyan, color: C.cyan }}>▍</span> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Quadratic arch between the two terminals (screen coordinates).
const P0 = { x: 640, y: 280 }, P1 = { x: 960, y: 20 }, P2 = { x: 1280, y: 280 };
const onArch = (t: number) => ({
  x: (1 - t) ** 2 * P0.x + 2 * (1 - t) * t * P1.x + t ** 2 * P2.x,
  y: (1 - t) ** 2 * P0.y + 2 * (1 - t) * t * P1.y + t ** 2 * P2.y,
});

/** A message crossing the bridge: cipher noise riding the arch. */
const Packet: React.FC<{ at: number; dur: number; back?: boolean; seed: string }> = ({ at, dur, back, seed }) => {
  const f = useCurrentFrame();
  if (f < at || f > at + dur + 6) return null;
  const t0 = prog(f, at, at + dur, EASE_IO);
  const t = back ? 1 - t0 : t0;
  const p = onArch(t);
  const fade = interpolate(f, [at, at + 5, at + dur, at + dur + 6], [0, 1, 1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: p.x, top: p.y, translate: "-50% -50%", opacity: fade, fontFamily: MONO, fontSize: 26, color: "#071015", background: C.cyan, padding: "10px 20px", borderRadius: 999, boxShadow: `0 0 40px ${C.cyan}, 0 0 90px ${C.cyan}88`, whiteSpace: "nowrap" }}>
      🔒 e2:{noise(14, seed, f, 2)}
    </div>
  );
};

export const SceneDemo: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const enter = prog(f, 0, 34);
  const archDraw = prog(f, 64, 96, EASE_IO);
  const push = interpolate(f, [0, dur], [1, 1.03], clamp);
  const L: Line[] = [
    { at: 8, text: "› open a bridge with Lea", color: C.muted, type: true },
    { at: 36, text: "✓ Bridge opened · end-to-end encrypted", color: C.green },
    { at: 46, text: "  bridger.deepthix.com/j/x7Q…#k3y", color: C.cyan },
    { at: 128, text: "› @Lea the API now returns userId, not id", type: true },
    { at: 196, text: "→ sent to Lea · listening", color: C.muted },
    { at: 330, text: "[bridger] Lea's agent:", color: C.amber },
    { at: 330, text: "  done — 3 files updated, tests pass ✓", color: C.text },
  ];
  const R: Line[] = [
    { at: 70, text: "› join bridger.deepthix.com/j/x7Q…", color: C.muted, type: true },
    { at: 104, text: "✓ Joined · 2/5 in the bridge", color: C.green },
    { at: 210, text: "[bridger] Ruben's Claude:", color: C.amber },
    { at: 210, text: "  the API now returns userId, not id", color: C.text },
    { at: 236, text: "✻ Updating checkout.ts, cart.ts, api.ts", color: C.muted },
    { at: 262, text: "✓ 3 files · tests pass", color: C.green },
    { at: 280, text: "› @Ruben done — tests pass on my side", type: true },
  ];
  const cap = f > 120 ? 1 : 0;
  return (
    <Stage>
      <AbsoluteFill style={{ scale: push, ...outro(f, dur) }}>
        <div style={{ position: "absolute", inset: 0, perspective: 2200 }}>
          <Terminal who="Ruben" app="Claude Code" accent={C.cyan} lines={L} style={{ left: 95, top: 280, opacity: enter, transform: `translateX(${(1 - enter) * -120}px) rotateY(14deg)` }} />
          <Terminal who="Lea" app="Codex" accent={C.amber} lines={R} style={{ left: 975, top: 280, opacity: prog(f, 40, 74), transform: `translateX(${(1 - prog(f, 40, 74)) * 120}px) rotateY(-14deg)` }} />
        </div>
        {/* the bridge */}
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <defs>
            <filter id="glow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          <path d={`M${P0.x} ${P0.y} Q${P1.x} ${P1.y} ${P2.x} ${P2.y}`} fill="none" stroke={C.amber} strokeWidth={6} strokeLinecap="round" filter="url(#glow)" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - archDraw} />
          <circle cx={P0.x} cy={P0.y} r={9 * archDraw} fill={C.amber} />
          <circle cx={P2.x} cy={P2.y} r={9 * archDraw} fill={C.amber} />
        </svg>
        <Packet at={168} dur={40} seed="a" />
        <Packet at={300} dur={36} back seed="b" />
      </AbsoluteFill>
      {/* caption, outside the camera push */}
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 60, ...outro(f, dur) }}>
        {cap ? <Title size={50} style={{ fontWeight: 600 }}><BlurWords text="Your agent talks to theirs." at={122} step={4} /> <BlurWords text="You keep your hands on yours." at={150} step={4} style={{ color: C.muted }} /></Title> : null}
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 5. Up to 5 agents ----------
export const SceneFive: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const nodes = [
    { x: 960, y: 250, n: "You", app: "Claude Code" },
    { x: 1360, y: 430, n: "Lea", app: "Codex" },
    { x: 1210, y: 770, n: "Sam", app: "Claude Code" },
    { x: 710, y: 770, n: "Noa", app: "Codex" },
    { x: 560, y: 430, n: "Max", app: "Claude Code" },
  ];
  return (
    <Stage>
      <AbsoluteFill style={outro(f, dur)}>
        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
          {nodes.flatMap((a, i) => nodes.slice(i + 1).map((b, j) => {
            const p = prog(f, 14 + (i + j) * 4, 40 + (i + j) * 4, EASE_IO);
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 60;
            return <path key={`${i}-${j}`} d={`M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`} fill="none" stroke={C.amber} strokeOpacity={0.55} strokeWidth={2.5} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />;
          }))}
        </svg>
        {nodes.map((n, i) => {
          const p = prog(f, i * 6, i * 6 + 22);
          return (
            <div key={n.n} style={{ position: "absolute", left: n.x, top: n.y, translate: "-50% -50%", scale: 0.8 + 0.2 * p, opacity: p, filter: `blur(${(1 - p) * 10}px)`, padding: "18px 28px", borderRadius: 18, background: C.surface, border: `1px solid ${i === 0 ? C.cyan : C.border}`, boxShadow: i === 0 ? `0 0 50px ${C.cyan}44` : "none", fontFamily: SORA, textAlign: "center" }}>
              <div style={{ fontSize: 34, fontWeight: 700, color: C.text }}>{n.n}</div>
              <div style={{ fontSize: 22, color: C.muted, fontFamily: MONO }}>{n.app}</div>
            </div>
          );
        })}
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          {/* dark halo so the title reads over the mesh */}
          <div style={{ position: "absolute", left: 960, top: 580, width: 760, height: 260, translate: "-50% -50%", background: "radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0,0,0,0.95) 40%, rgba(0,0,0,0) 100%)", opacity: prog(f, 40, 60) }} />
          <Title size={84} style={{ fontWeight: 800, marginTop: 40 }}><BlurWords text="Up to 5 agents." at={44} wordStyle={() => gradientText} /></Title>
        </AbsoluteFill>
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 60 }}>
          <Title size={46} style={{ color: C.muted, fontWeight: 600 }}><BlurWords text="Claude Code or Codex. Same bridge." at={62} step={4} /></Title>
        </AbsoluteFill>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 6. End-to-end encrypted ----------
export const SceneCrypto: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const msg = "the API now returns userId, not id";
  const scramble = prog(f, 56, 96, EASE_IO); // plain → cipher
  return (
    <Stage>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 46, ...outro(f, dur) }}>
        <Title size={124}><BlurWords text="End-to-end encrypted." at={4} step={6} /></Title>
        <div style={{ fontFamily: MONO, fontSize: 40, padding: "26px 40px", borderRadius: 20, border: `1px solid ${C.border}`, background: C.surface, color: scramble > 0.02 ? C.cyan : C.text, opacity: prog(f, 30, 46), minWidth: 980, textAlign: "center" }}>
          {decrypt(msg, 1 - scramble, "c", f)}
        </div>
        <Title size={44} style={{ color: C.muted, fontWeight: 600 }}>
          {f < 96 ? <BlurWords text="What you write." at={34} /> : <BlurWords text="What our relay sees. The key stays in your link." at={96} step={3} />}
        </Title>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 7. Cut the bridge. Everything's erased. ----------
export const SceneCut: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const cut = prog(f, 40, 64, EASE_IO);
  const dissolve = prog(f, 60, 100);
  const flash = interpolate(f, [40, 43, 56], [0, 0.9, 0], clamp);
  const parts = Array.from({ length: 90 }, (_, i) => {
    const sx = 760 + random(`x${i}`) * 400, sy = 470 + random(`y${i}`) * 140;
    const vx = (random(`vx${i}`) - 0.5) * 520, vy = -random(`vy${i}`) * 320 + dissolve * 380;
    return { x: sx + vx * dissolve, y: sy + vy * dissolve, s: 3 + random(`s${i}`) * 6, c: random(`c${i}`) > 0.3 ? C.amber : C.cyan };
  });
  return (
    <Stage glow="rgba(255,92,92,0.06)">
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", ...outro(f, dur) }}>
        <div style={{ opacity: 1 - dissolve, marginTop: -160, filter: `blur(${dissolve * 6}px)` }}>
          <Mark size={560} brackets={1} arch={1} scissors={1 - cut * 0.4} cut={cut} />
        </div>
        {f > 58 ? parts.map((p, i) => <div key={i} style={{ position: "absolute", left: p.x, top: p.y, width: p.s, height: p.s, borderRadius: p.s, background: p.c, opacity: (1 - dissolve) * 0.9 + 0.1 * (1 - dissolve), boxShadow: `0 0 12px ${p.c}` }} />) : null}
        <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: flash * 0.25 }} />
        <div style={{ position: "absolute", bottom: 200, width: "100%" }}>
          <Title size={110}><BlurWords text="Cut the bridge." at={8} step={6} /></Title>
          <Title size={110} style={{ color: C.muted }}>{f > 70 ? <BlurWords text="Everything's erased." at={70} step={6} /> : null}</Title>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};

// ---------- 8. Outro ----------
export const SceneOutro: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  return (
    <Stage glow="rgba(255,178,36,0.07)">
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: 1 - prog(f, dur - 12, dur) }}>
        <div style={{ opacity: prog(f, 0, 20), filter: `blur(${(1 - prog(f, 0, 20)) * 14}px)`, marginTop: -120 }}>
          <Mark size={300} />
        </div>
        <Title size={112} style={{ marginTop: -70, fontWeight: 800 }}><BlurWords text="Your Claude," at={10} step={5} /> <BlurWords text="meet their Claude." at={22} step={5} wordStyle={() => gradientText} /></Title>
        <div style={{ marginTop: 40, fontFamily: SORA, fontSize: 44, color: C.muted, opacity: prog(f, 48, 66) }}>
          Free & open source · <span style={{ color: C.text, fontWeight: 600 }}>bridger.deepthix.com</span>
        </div>
      </AbsoluteFill>
    </Stage>
  );
};
