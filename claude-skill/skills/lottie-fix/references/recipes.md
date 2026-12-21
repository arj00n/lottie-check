# Recipes, by symptom

Paths are relative to `~/lottie-check/fixes/`. `DIR` is a work dir.

## Won't open

### Hollow layers
- **Signs:** the lint error "layers are hollow", the iOS error `invalidInput … LayerModel.swift`, or the Android error `Unable to parse composition`.
- **Cause:** dotlottie-js 1.8.0 packed a Figma export and emptied its precomp layers. The data is gone from the `.lottie`, so the fix needs the exported Figma `.json`.
- **Fix:**
  1. Look for a `.json` with the same stem next to the file, in `~/Lotties/*/` and in `~/Downloads`.
  2. Check that it has the same canvas size and frame range.
  3. Pack it:
     ```bash
     python3 -I pack_lottie.py source.json fixed.lottie
     ```
- **No source JSON:** stop, and say the designer needs to re-export the JSON from Figma.

### Zip Android can't open
- **Signs:** the lint error "stored uncompressed with a data descriptor", or the Android error `ZipException: only DEFLATED entries can have EXT descriptor`.
- **Fix:** run `rezip_lottie.py in.lottie fixed.lottie`. Any full fix fixes this as well, because `lottie_work.py pack` writes a clean zip.

## Looks different on iOS and Android

### Static text: wrong font, or ₹ missing on iOS
- **Cause:** lottie-ios ignores Figma's embedded glyphs (`chars`) and draws with system fonts. Live text (`ty` 5) also forces iOS onto the slower Main Thread engine.
- **Fix: bake the text from Android.**
  1. Copy the work dir and set the canvas to 1400×400.
  2. Hold the text layer at position O = (20, 20), with no parent, anchor 0 and scale 100.
  3. Run `android_bake.py COPY --keep IND --fix-tracking -o t.png`.
  4. Turn the original layer into an image layer with anchor = −(BBOX − O). It keeps its parent and position.
- **Precomps:** scan them too, because CTA text often sits inside one. Use `--keep asset_8:2`.
- **`--fix-tracking`:** use it whenever `tr` ≠ 0. Figma writes letter spacing in a unit lottie-android reads far too wide, so the text wraps letter by letter.
- **Never bake text with Rasterize (lottie-ios):** it uses the wrong font and places the text too high.
- **Remove `fonts` and `chars`** once no live text is left. That is what moves iOS onto the Core Animation engine.

### Animated text (fading, scaling, masked)
1. On a copy, set the layer's transform to a fixed position O at the text's peak scale F, with no masks.
2. Bake it.
3. Turn the original into an image layer and keep its animation:
   - anchor = `a×F − (BBOX − O)`;
   - scale keyframes ÷ F;
   - mask vertices × F, shifted the same way.

### Pulsing button (a null scales a button)
1. Bake at the null's peak scale f with `--scale NULL=f`, so the button stays sharp.
2. Place it at `anchor + (BBOX − null position) × 100/f`, with layer scale `100×100/f`, parented to the null.

### Scrolling strip (a null scrolls a row of pills)
1. On a copy, widen the canvas to 3600 and hold the null's position at its first keyframe.
2. Bake all the strip's children into one image.
3. Replace them with one image layer parented to the null, at local position = `null anchor + BBOX − null position at frame 0`. The scroll keyframes stay on the null.

### Blend modes (`bm` ≠ 0: light beams, a table, hard-light leaves)
- **Cause:** iOS's Core Animation engine ignores blend modes.
- **Fix:** `bake_blend.py DIR IND`, working from the bottom up.
- **Move animated layers first.** Everything under the blend layer is frozen at frame 0, so first move any animated layers underneath (sparkles, pulsing ellipses) to above it. In `pipeline.sh`, those are the `MOVE_INDS` and `ABOVE_IND` arguments.

### Blur effects (`ef` with `ty` 29)
- **Cause:** only Android draws them.
- **Fix:** bake the layer with `android_bake.py --keep IND`. Blurs are soft, so an image at 1/3 resolution with layer scale 300 is fine.

### Blurred moving particles (snowfall, each flake blurred and matted)
- **Signs:** dozens of tiny precomps, each a shape with animated position, a blur on its wrapper precomp (`ef` with `ty` 29), and a copy of the same matte. In winter-specials that meant 37 flakes, 39 mattes, and 1.6–6.9 ms of Android draw cost.
- **What's wrong:** iOS draws the flakes sharp. Android draws them soft, but pays an offscreen pass for each one.
- **Fix:** run `fixes/examples/bake_blurred_particles.py` from your bake script, with `SNOW=<snowfall precomp id>`:
  - `SC=3` for a 360-wide export;
  - `SC=1` for a 1080-wide (3×) export.
- **What it does:**
  1. Renders every flake, blur included, with lottie-android on one grid.
  2. Swaps each shape for an image layer that keeps the flake's position keyframes.
  3. Draws all the flakes in one precomp under a single matte.
- **Result:** 3 mattes, about 0.2 ms, and flakes as soft on iOS as on Android.

### A precomp looks darker on Android while it fades
- **Cause:** lottie-android applies a precomp's opacity to each child separately, so stacked children show through each other.
- **Fix:**
  1. On a copy, hold the root fade at 100 and turn masks off.
  2. Flatten the static children into one image: `android_bake.py --keep asset_X:2,asset_X:3 --scale asset_X:1=MAXSCALE`.
  3. Parent the image to the animated null, at `anchor + (BBOX − position) × 100/MAXSCALE`, with scale `100×100/MAXSCALE`.

### Rounded frame needs iOS continuous corners
Run `squircle.py DIR --smoothing 1.0` before baking anything the frame clips.

### Opacity keyframes above 100 (Figma easing overshoot)
These can flicker on device. Run `clamp_opacity.py DIR`.

## Heavy

### Too many vector paths (lint: "heavy: N vector paths")
Find the comp with the most paths (the warning names it) and check what is animated inside it:
- **Static** (halftone textures, background patterns, outlined art): `flatten_shapes.py DIR --min-paths 100`. Add `--scale 3` for a 360-wide export.
- **LED dot-matrix text:** each letter is a shape group of a dozen or more dots, lit by a hold opacity keyframe on the group. Two lines of text come to 700–850 paths, and `flatten_shapes` skips them as animated.
  - Run `flatten_led.py DIR --scale K`, picking K so that it renders at 3× phone resolution. For a 1440-unit precomp shown at 360 wide, use 0.75.
  - Each letter keeps its timing. The precomp's flicker and the key-press bounce stay on their nulls.
  - In the go-hm headers this took 859 paths down to 33.
- **Whole groups that move:** flatten each group to an image layer that keeps the group's transform keyframes, its parent chain and its position.
- **Path animation, or animation inside a group:** don't flatten it.

### Heavy mattes and masks (lint: "up to N mattes/masks drawn at once")
- **Cause:** each one is an offscreen pass per frame on Android.
- **Safe fixes:**
  - delete matted layers whose opacity is 0 for the whole animation;
  - trim `ip`/`op` to the frames where a layer is actually visible.
- **Static matted art (a TV screen with 8 matted layers):**
  1. Bake the layers in the parent null's space at its rest pose (scale 100, rotation 0) at frame 0. Local position = `null anchor + BBOX − null world position`.
  2. Remove `tt`/`tp` from the host layer and delete the matte layers.
  3. If a layer is invisible at frame 0 (a flash), hold its opacity at 100 in the bake copy and keep the original opacity keyframes on the image layer.
- **Anything beyond that** is a designer change: report it.

### Heavy images (lint: "images decode to N MB")
- Downscale to at most 1× the on-canvas size at 3× phone resolution (asset `w`/`h` × layer scale × 3/points).
- Crop to the part a mask or the canvas leaves visible, shifting the layer position and the mask vertices by the crop offset.
- **1440-wide canvas:** run `scale_canvas.py DIR 1080` after baking and before compressing.
- **360-wide canvas over a 1440-unit precomp at 25% (4× art):** run `trim_images.py DIR ASSET:1.3333` on large sharp art (dot textures, flat shapes) that isn't scaled up in the animation. Leave alone photos that scale up (food at 130%) and LED dot grids, which can moiré.
- **Soft glows, rings, haze:** `trim_images.py DIR ASSET:3`. Glows that scale up to 200% are still fine at 1/3.
- **1× export (360 wide with 1× images):** it looks soft on 3× phones. Ask the designer to re-export at 3× or 4× before baking anything, because baked work has to be redone on a new export.

## File size (promo banners and heroes under 200 KB)

- **WebP or PNG per image:** `WEBP="85 100 15"` in the pipeline, or `"85 100 6"` to also try small food cut-outs.
  - Photos and the table go WebP at about half the size.
  - Flat art, strips, dot textures and soft beams stay PNG, because WebP makes them bigger.
  - Results so far: 176–192 KB, with at most 0.1% of pixels different.
- **WebP needs iOS 14+** in lottie-ios. It's fine on lottie-android 6.5.2.
- **Opaque full-bleed background:** bake the background photo and its solid gradient frame into one image, then encode it as WebP q85. At q72, blocks showed in the sky.
- **Soft blur or haze:** store it at 1/3 resolution with layer scale ×3, WebP q90, `alpha_q 100`. `alpha_q 60` caused banding.
- **Where the bytes go:** `unzip -lv fixed.lottie` shows them. The usual leftovers are one large texture and the JSON (keyframes).

## Lag on the dotLottie player (ThorVG): state machines, dotLottie v2

ThorVG's software renderer clears and redraws the whole buffer every frame. Measure first, then cut the biggest item. Don't assume vector count is the problem. In the xmas HM, 1,400 vectors cost about 1.7 ms of 16 ms, while one background photo cost about 10 ms.

1. **Measure each state.** Run this at 1179 (iPhone 15/16) and 996 (Android card) wide:
   ```bash
   node thorvg/bench.mjs FILE.lottie --w 1179 --runs 2
   ```
   It prints one line per marker segment, and state-machine states are segments. A 60 fps frame has 16.7 ms. These timings are WASM on a Mac, so phones are slower; judge with ratios.
2. **Find where the time goes by removing one thing at a time** (work in a v1 copy, rebuild with `v1tov2.py`, re-bench):
   - all content (floor: the buffer clear);
   - each big image;
   - each precomp;
   - the vector layers;
   - masks.

   Bench variants within a minute of each other, because timings drift about 0.4 ms between runs.
3. **Fix what you found,** using these measured costs (1179×1670 canvas):

   | What | Cost | Fix |
   |---|---|---|
   | Buffer clear | ~0.63 ns per canvas px (1.25 ms at 1179×1670) | None: it scales with screen area. This is the floor. |
   | Full-screen bitmap (photo, texture) | 4.4–5.5 ns per screen px, about 8–10 ms at full screen | See below. It can't be made cheap at arbitrary phone widths. |
   | Translucent layer or precomp holding more than one paint (animated or <100 opacity) | an offscreen pass per frame, 0.6 ms for a small chevron | `python3 -I thorvg/fix_translucent.py DIR` moves the opacity onto the single visible paint. Also delete 0%-opacity shapes and masks that cut nothing. |
   | Linear gradient fill | ~3.3 ns per covered px when the colour changes along x; nearly free when it changes only along y | Use vertical gradients for shading, and keep horizontal ones to thin rows |
   | Solid fills with horizontal edges | cheap (~0.3 ns/px) | Use for bands, stripes and bases |
   | Slanted or vertical edges | ~140 ns per edge, on every pixel row it crosses | Avoid dense patterns: a knit of 90 V-stitches per row costs 58–420 ms |
   | Repeater copies | each copy is a separate paint, and gradient tables rebuild per copy | Expand into one group of plain `rc` items (−0.1 ms), or merge gradient rows into one shape (8.4 → 7.15 ms) |
   | Hidden full-size fills under an opaque background | a full solid pass (~0.2 ms) | Crop them to where they show |

4. **For a full-screen background photo, pick a trade-off. Measured on the xmas HM at 1179 wide, from 15.9 ms:**
   - **Look identical, −22% (12.5 ms):**
     1. Split the bitmap at the last row the clip never reaches, so only the strip below it stays under the mask.
     2. Pre-rotate the big part 90° (layer r=90) so it takes ThorVG's cheaper texmap path, and move it outside the masked precomp.
     3. Encode it as opaque WebP, and crop the hidden white frame.
   - **Look close at phone size, −62% (6.0 ms):** redraw the texture as vectors.
     - Per stitch row: solid horizontal bands (shading), plus two thin rows filled with one horizontal gradient, with a stop every pixel (the staggered dark dashes that read as V stitches).
     - Stripes: vertical gradients. Motifs: small rects. The wavy band: one gradient polygon.
     - Close up it shows dashes, not V stitches. Show the user side-by-sides at phone size and zoomed before shipping.
     - Worked example: `examples/knit_vector_bg/`.
   - **App-side (not a lottie fix):** draw the background natively behind a transparent lottie. That gave 4.7× faster (3 ms). Render the backdrop with ThorVG itself (`bench.mjs --png`), or the stripes land a few px off.
5. **Verify:**
   - `--compare` against the original at 1179 for every state;
   - render PNGs (`--png --w 540`, plus a zoomed 1179 `--crop`) and look at them;
   - check that `s/*.json`, the manifest and `markers` are byte-identical to the original;
   - `--load` for load plus first frame.
6. **Explain the floor when you report:** the clear, plus the real foreground content, plus one solid pass for an opaque background, plus whatever texture the design needs at the costs above.

**What doesn't help on ThorVG** (measured):
- Flattening vectors to images: images cost about the same per pixel.
- Half-resolution images: cost is per screen pixel.
- Tiling images.
- JPG or WebP instead of PNG, except opaque WebP outside masks (−1 ms).
- Moving shapes out from under a clip.
- Removing overdraw under bands.
- Hidden states: layers outside the current segment cost nothing.
- The exact-1:1 image fast path only works at one canvas width.

## Anything else

Read the iOS and Android error text, inspect the JSON (assets, layers missing keys, unsupported features), and make the smallest change that makes the file pass. If you can't, say what is wrong and what the designer should change in Figma or After Effects.
