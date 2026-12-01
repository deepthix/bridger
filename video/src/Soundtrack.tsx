// Music bed + one-shot sound effects, placed on the global timeline (frames at 30 fps).
// Scene starts: open 0, one 120, logo 216, demo 306, five 711, crypto 831, cut 996, outro 1131.
import React from "react";
import { Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";

const MUSIC = "audio/music-1.mp3"; // Suno V6, energy from 2.5 s, breakdown ~34 s (= the cut), lift at 36 s

type Cue = { at: number; file: string; vol: number; len?: number };
// file = public/audio/<file>.mp3; `at` is shifted so the sound's peak lands on the picture beat
// (measured: whoosh peak 0.5 s, hit onset 0.3 s, cut peak 1.2 s, riser peak 0.8 s, packet peak 0.5 s).
export const CUES: Cue[] = [
  { at: 10, file: "sfx-whoosh-2", vol: 0.3 }, // "Your Claude." lands ~28
  { at: 55, file: "sfx-whoosh-1", vol: 0.25 }, // "Their Claude."
  { at: 155, file: "sfx-whoosh-2", vol: 0.35 }, // "One bridge."
  { at: 221, file: "sfx-hit-1", vol: 0.75 }, // the arch draws itself (logo)
  { at: 314, file: "sfx-typing-1", vol: 0.3, len: 30 }, // open a bridge with Lea
  { at: 376, file: "sfx-typing-2", vol: 0.25, len: 34 }, // join …
  { at: 434, file: "sfx-typing-1", vol: 0.3, len: 36 }, // @Lea the API …
  { at: 474, file: "sfx-packet-1", vol: 0.5 }, // cipher crosses the arch
  { at: 586, file: "sfx-typing-2", vol: 0.25, len: 34 }, // @Ruben done
  { at: 606, file: "sfx-packet-2", vol: 0.5 }, // reply crosses back
  { at: 750, file: "sfx-whoosh-1", vol: 0.3 }, // "Up to 5 agents."
  { at: 885, file: "sfx-glitch-1", vol: 0.45 }, // plain → cipher
  { at: 1000, file: "sfx-cut-2", vol: 0.8 }, // snip + shatter, peak on the flash (1036)
  { at: 1107, file: "sfx-riser-2", vol: 0.45 }, // resolves on the outro mark (1131)
];

console.log("[bridger-video] soundtrack", MUSIC, CUES.length, "sfx cues");

export const Soundtrack: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Audio
        src={staticFile(MUSIC)}
        volume={(f) => interpolate(f, [0, 20, durationInFrames - 45, durationInFrames], [0, 0.6, 0.6, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
      />
      {CUES.map((c, i) => (
        <Sequence key={i} from={c.at} durationInFrames={c.len ?? 120} name={`sfx ${c.file}`}>
          <Audio src={staticFile(`audio/${c.file}.mp3`)} volume={c.vol} />
        </Sequence>
      ))}
    </>
  );
};
