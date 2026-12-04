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

## Anything else

Read the iOS and Android error text, inspect the JSON (assets, layers missing keys, unsupported features), and make the smallest change that makes the file pass. If you can't, say what is wrong and what the designer should change in Figma or After Effects.
