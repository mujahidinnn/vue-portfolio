---
title: "Automatic Lip-Sync for Animated Podcast Videos, Whisper + ffmpeg"
description: How I make animated characters' mouths move with the words, using per-word timestamps from Whisper and rendering to 9:16 video with ffmpeg.
date: 2026-12-01
thumbnail: /blog/lip-sync-video-podcast-whisper-ffmpeg.webp
---

My automated podcast pipeline produces audio from multi-speaker TTS. Audio alone isn't very engaging for a short video, so I needed visuals. Two or three characters sit in a studio, and their mouths move while they talk. The catch is that everything has to be automatic. No animator, no After Effects, and the render has to fit on a CI runner with 2 cores.

The end result is a single Node script that takes the audio, finds the time of every word, maps letters to mouth shapes, then tells ffmpeg to assemble everything into a 1080x1920 video.

## The flow

```
Script (per line: speaker, text, emotion)
   │
   ▼
Multi-speaker TTS ──► a.wav
   │
   ▼
Whisper (per-word timestamps) ──► matched to script words
   │
   ▼
Insert gaps between turns + slightly slower tempo
   │
   ▼
Volume per 1/15 second + active letter ──► viseme (X/A/I/O/U/mid)
   │
   ▼
ffmpeg: character sprites + crop via sendcmd + subtitles ──► 9:16 MP4
```

## 1. Per-word timestamps from Whisper

I re-transcribe the TTS audio with `whisper-large-v3` (through the Groq API) using `timestamp_granularities[]=word`. There is one problem. In long files, word timestamps can drift by up to about 0.7 seconds. On short chunks the result is far more accurate. So I cut the audio roughly every 15 seconds, **right in the middle of a silent part** so no word gets cut.

```js
const sl = spawnSync("ffmpeg",
  ["-i", file, "-af", "silencedetect=noise=-35dB:d=0.15", "-f", "null", "-"],
  { encoding: "utf8" }).stderr;

const cuts = [0];
ss.forEach((a, i) => {
  const m = (a + (se[i] ?? total)) / 2;           // midpoint of the silence
  if (m - cuts.at(-1) >= 15 && total - m > 3) cuts.push(m);
});
```

Each chunk is sent separately, then its times are shifted back by the chunk offset.

Words from Whisper don't always match the script, especially for slang. So I match the two word sequences with **LCS** (dynamic programming). Two words count as the same if they are identical, one is a prefix of the other, or their Levenshtein distance is small.

```js
const same = (a, b) =>
  a === b ||
  (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) ||
  (a.length >= 4 && b.length >= 4 &&
    lev(a, b) <= Math.floor(Math.max(a.length, b.length) / 4));
```

Script words that find no match get interpolated times, divided proportionally by letter count between the two matched words. If fewer than 50% match, the Whisper result is thrown away and I fall back to an estimate from the silent gaps.

## 2. Gaps between speaking turns

Multi-speaker TTS audio tends to "cut in". The second person starts talking the moment the first one finishes. So at every line change I insert or trim silence. The gap length can be set from the script, and when it isn't given, it is guessed from the emotion and punctuation.

```js
const gapOf = (a, b) => {
  const g = raw(a, b);
  const sesudahPanjang = a.speaker !== b.speaker && a.text.split(/\s+/).length >= 14;
  return Math.min(0.9, Math.max(sesudahPanjang ? 0.45 : 0.3, g));
};
```

Cut points are taken only from silence (the `silencedetect` result) that touches the edge of the original clip, not from Whisper's estimate, so the start of a word doesn't get clipped. The audio is then reassembled with `atrim` + `apad` + `concat`, plus `atempo=0.93` so the tempo is more relaxed without changing the pitch. All word timestamps are remapped with the same function, so the mouths and subtitles stay in sync.

## 3. From words to mouth shapes

I use six *visemes*. `X` (mouth closed), `A`, `I` (E goes here too), `O`, `U`, and `mid` (half open). The video runs in 1/15 second windows. For each window, the script computes two things.

1. **Volume (RMS)** from the raw PCM. Below the 15th percentile counts as silence and the mouth is closed. Above the 40th percentile counts as loud, so the mouth may open wide.
2. **The letter being spoken**, which is the time position inside the active word (from Whisper) multiplied by the word length.

```js
const VOWEL = { a: 1, i: 2, e: 2, o: 3, u: 4 };
function viseme(letters, p, loud) {
  if ("mbp".includes(letters[p])) return 0;   // lips pressed together
  for (const d of [0, 1, -1, 2, -2]) {          // look for the nearest vowel
    const v = VOWEL[letters[p + d]];
    if (v) return loud || v !== 1 ? v : 5;      // a soft A → half open
  }
  return 5;
}
```

The consonants m/b/p force the lips together. Otherwise, the mouth follows the nearest vowel. There is one special case. Whisper's timestamp for the first word is sometimes late by more than 2 seconds. So I pull the start of a line back to the first sound detected after the previous line ended, at most 3 seconds back.

## 4. Open Peeps characters and sprites

The characters use Open Peeps (CC0), with an appearance configuration in the style of DiceBear's `open-peeps` options. Rendering happens locally from the React component package through `renderToStaticMarkup`, so no internet is needed. I hide the original mouth with a `clipPath` that punches a hole in the mouth area, then draw the viseme shapes myself as SVG at the same coordinates.

```js
const wrap = (fc) =>
  `<defs><clipPath id="nm"><path clip-rule="evenodd"
     d="M-400 -400H800V800H-400Z M40 196H244V280H40Z"/></clipPath></defs>
   <g clip-path="url(#nm)">${fc}</g>${MOUTH[state]}`;
```

Every combination (character × emotion × viseme) is rendered to PNG through resvg and cached by hash. Emotion only subtly changes the eyes and eyebrows, while the mouth stays under the viseme's control.

The part that matters most for performance. All those PNGs are **combined into one sprite sheet per character** with `hstack`/`vstack`. The columns hold the 6 visemes, then one idle column and one blink column. The rows are emotions. A character that isn't speaking is darkened slightly with `colorchannelmixer`.

## 5. Assembling the video with ffmpeg

Instead of producing thousands of frames, each character is just **one image input** that is *looped*, then `crop`ped to the right sprite cell. The crop position changes over time using `sendcmd` (the numbers below are only an example).

```
0.067 crop@c0 x 400, crop@c0 y 0;
0.133 crop@c0 x 800, crop@c0 y 0, crop@c1 x 2400, crop@c1 y 0;
```

A command line is written only when a cell changes, so the command file stays small. Other movement is just an expression in `overlay`. The body that is speaking bounces slightly, while the one that is quiet breathes gently.

```js
const y = `if(${S},${L.y}-abs(7*sin(t*8)),${L.y}+4*sin(t*1.7+${phase}))`;
`[${base}][c${ci}]overlay=x=${L.seats[w].x}:y='${y}':eval=frame[c${ci}out]`
```

The layer order is the studio background (SVG → PNG), the characters, a cutout of the desk + mic in front of the characters, then ASS subtitles with `PlayResX: 1080` / `PlayResY: 1920`. For certain moments, such as a call to comment or a strongly emotional line, there is a cut to a close-up, where the frame is `crop`ped to the face area, `scale`d to 1080x1920, then overlaid with `enable='between(t,...)'`. The render runs with `nice -n 15` and `-threads 2` at 30 fps.

## Results and lessons

- **Whisper on short chunks is far more precise.** Cutting in the middle of silence is the small change with the biggest impact on sync.
- **Volume and letters complement each other.** Volume decides when the mouth opens, letters decide its shape. Using only one of them makes it look like a puppet.
- **Sprites + `sendcmd` are much cheaper** than producing an image per frame. Each image only needs to be decoded once, so the render stays light on a GitHub Actions runner.
- **Always have a fallback.** Without Whisper, word timing is estimated from letter proportions. The result is less precise, but the video still gets made.

There is no AI-based lip-sync model here, only word timestamps, a bit of Indonesian phonetics, and an ffmpeg filter graph. For 2D cartoon characters, that turns out to be enough.

## Read also

- [Controlling GitHub Actions from Discord](/blog/discord-slash-command-github-actions)
- [workers.dev blocked and Node.js fails to fetch](/blog/workers-dev-diblokir-ipv6-node)
