import { Composition, Sequence, useVideoConfig } from "remotion";
import { Soundtrack } from "./Soundtrack";
import { SceneCrypto, SceneCut, SceneDemo, SceneFive, SceneLogo, SceneOne, SceneOpen, SceneOutro } from "./Scenes";

// Scene lengths in seconds (Apple-keynote pacing: short, one idea per scene).
const S = { open: 4, one: 3.2, logo: 3, demo: 13.5, five: 4, crypto: 5.5, cut: 4.5, outro: 5 };
const TOTAL = Object.values(S).reduce((a, b) => a + b, 0);

export const Launch: React.FC = () => {
  const { fps } = useVideoConfig();
  let t = 0;
  const at = (k: keyof typeof S) => { const from = Math.round(t * fps); t += S[k]; return { from, durationInFrames: Math.round(S[k] * fps) }; };
  const o = at("open"), n = at("one"), l = at("logo"), d = at("demo"), fv = at("five"), c = at("crypto"), x = at("cut"), e = at("outro");
  return (
    <div style={{ position: "absolute", inset: 0, background: "#000" }}>
      <Sequence name="Your Claude / Their Claude" {...o}><SceneOpen dur={o.durationInFrames} /></Sequence>
      <Sequence name="One bridge" {...n}><SceneOne dur={n.durationInFrames} /></Sequence>
      <Sequence name="Logo" {...l}><SceneLogo dur={l.durationInFrames} /></Sequence>
      <Sequence name="Demo" {...d}><SceneDemo dur={d.durationInFrames} /></Sequence>
      <Sequence name="Up to 5" {...fv}><SceneFive dur={fv.durationInFrames} /></Sequence>
      <Sequence name="Encrypted" {...c}><SceneCrypto dur={c.durationInFrames} /></Sequence>
      <Sequence name="Cut" {...x}><SceneCut dur={x.durationInFrames} /></Sequence>
      <Sequence name="Outro" {...e}><SceneOutro dur={e.durationInFrames} /></Sequence>
      <Soundtrack />
    </div>
  );
};

export const MyComposition = () => (
  <Composition id="BridgerLaunch" component={Launch} durationInFrames={Math.round(TOTAL * 30)} fps={30} width={1920} height={1080} />
);
