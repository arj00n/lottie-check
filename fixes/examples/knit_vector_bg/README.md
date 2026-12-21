# Vector knit background (xmas HM, Dec 2026)

Worked example, not a general tool. It replaced the xmas HM's 1080×1530 knit photo (one per theme) with vectors, so the dotLottie player (ThorVG) draws a frame in about 6 ms instead of 16 at 1179 px wide.

- `gen3.mjs` reads `../base/animations/xmas-hm.json` and the four `bg-*.png` from a v1 work dir.
  - It samples per-region colours, the stitch-row brightness profile, the motif grid and the bottom wave from the PNGs.
  - It writes a shape layer in place of layer 60 in each `<theme>_knit` precomp.
  - The options used for the shipped file weren't recorded; `node gen3.mjs OUTDIR '{"mode":"rows"}'` is the starting point.
- Per 12-unit stitch row it draws:
  - solid horizontal bands for the shading;
  - two 2-unit rows sharing one horizontal linear gradient, with a stop per pixel, for the staggered dark dashes that read as V stitches.

  Stripes are vertical gradients, motifs are small rects, and the wavy bottom band is one polygon with an x-gradient.
- After generating, run `../../thorvg/fix_translucent.py`, crop hidden full-size fills, and expand repeaters into plain `rc` groups. That took the file from 7.0 to 6.0 ms.
- `png.mjs` is a small pure-JS PNG reader (no npm deps).
