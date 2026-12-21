# Tools

All fix tools are in `~/lottie-check/fixes/`, and each has a usage line at the top. They work on a **work dir**: an unpacked `.lottie` containing `manifest.json`, `animations/*.json` and `images/`. Run them with `python3 -I`.

| Tool | What it does |
|---|---|
| `lottie_work.py unpack/pack` | Unpacks a `.lottie` into a work dir and packs it back. Packing writes a zip lottie-android can open. |
| `rezip_lottie.py in out` | Rewrites a Figma `.lottie` zip without changing its contents. Use it for the "before" baseline. |
| `pack_lottie.py source.json out.lottie` | Packs an exported Figma `.json` into a `.lottie`. This is the fix for hollow layers. |
| `layer_summary.py DIR` | Prints one line per layer: index, type, parent, what is animated, masks, mattes, blend mode, and text with its tracking. Read this first. |
| `android_bake.py DIR --keep A,B -o out.png` | Renders the chosen layers at frame 0 with lottie-android and prints `BBOX x y w h`. Parents and mattes come along automatically. Options: `--fix-tracking`, `--scale IND=PCT`. To pick layers inside a precomp, use `asset_X:IND`. |
| `bake_blend.py DIR IND` | Bakes a blend-mode layer over what is under it. iOS's Core Animation engine ignores blend modes. |
| `flatten_shapes.py DIR --min-paths 100` | Replaces static vector-heavy layers, such as halftone textures and outlined art, with images. Add `--scale 3` for a 360-wide export. |
| `flatten_led.py DIR --scale K` | Turns LED dot-matrix text into one image layer per letter. Each letter is one shape group lit by its own opacity keyframes, and each keeps those keyframes. |
| `trim_images.py DIR ASSET_ID[:K] ...` | Crops images to their visible pixels and stores them at 1/K resolution, fixing up every layer that uses them. Use K=3 for soft glows, or K=1.3333 to bring 4× art down to 3×. |
| `clamp_opacity.py DIR` | Clamps opacity keyframes to 0–100. Figma's easing overshoot can make them flicker. |
| `compress_images.py DIR` | Drops unused images, merges duplicates, and runs pngquant and oxipng. |
| `webp_images.py DIR Q ALPHA_Q MIN_KB` | For each image of at least MIN_KB, keeps WebP or compressed PNG, whichever is smaller. |
| `scale_canvas.py DIR 1080` | Scales a larger export (for example 1440 wide) down to 1080 wide, resampling the images to stay 1:1. |
| `squircle.py DIR --smoothing 1.0` | Gives rounded frames iOS continuous corners. |
| `pipeline.sh WORK BAKE "MOVE" ABOVE "BLENDS"` | Runs a whole fix in one go (see the process in SKILL.md). |
| `examples/bake_promo_banner.py` | A real per-banner bake script for `pipeline.sh`. Copy it and renumber it. |
| `examples/bake_blurred_particles.py` | Bakes blurred, matted particles (snowfall) into one image per particle under a single shared matte. Set it up with the env vars `SNOW=asset_id` and `SC=3`, or `SC=1` for a 3× export. |
| `diff_frames.py A B [--cross]` | Compares the frame PNGs in two lottie-check `out/` folders. Without `--cross` it compares fix vs original; with `--cross`, iOS vs Android. |
| `diff_frames.py a.png b.png heat.png` | Compares two frames and writes a heatmap: the differing pixels in red over a dimmed `b`. It also prints `off bbox x y w h`. |
| `~/lottie-check/bin/Rasterize mini.json ...` | Renders frame 0 of each mini comp with lottie-ios and prints `BBOX path x y w h`. In a source checkout it lives at `ios-harness/.build/release/Rasterize`. |
| `v2tov1.py UNPACKED_V2 WORK` | Turns an unpacked dotLottie v2 (`a/`, `i/`) into a v1 work dir the other tools understand. |
| `v1tov2.py WORK ORIGINAL.lottie OUT.lottie` | Rebuilds a v2 file from a work dir, copying the original's manifest and state machines byte for byte. |
| `thorvg/setup.sh` | Fetches the dotLottie player core (dotlottie-web 0.84.0, the same dotlottie-rs/ThorVG as prod dotlottie-react-native 0.13.0) into `~/.lottie-check/thorvg`. Run it once. |
| `thorvg/bench.mjs FILE --w 1179 [--seg "a\|b"] [--runs 2]` | ThorVG per-frame ms per marker segment, headless. `--compare B.lottie` diffs pixels (mean /255, % off by >40); `--png out.png --frame N [--crop x,y,w,h]` renders a frame; `--load` times load plus first frame. |
| `thorvg/fix_translucent.py DIR` | Moves animated or <100 opacity off layers and single-layer precomps onto their one visible paint, removing ThorVG offscreen passes. |
| `examples/knit_vector_bg/` | The generator behind the xmas HM's vector knit background (bands, x-gradient dash rows, motifs, stripes, wave band), as a worked example. |
| `lottiekit.py` | Shared helpers: `load`/`save`, `layer_lists`, `image_layer()`, `add_image_asset()`, `dedupe_images`, `drop_unused_assets`. |

The Swift helpers in `fixes/swift/` compile on first use into `fixes/.bin/`, which needs the Xcode command line tools.

## Reading lottie-check JSON

```bash
~/lottie-check/lottie-check FILE --no-open --json --force --frames 0,30,60,...,359
```

- The output is a **list**; read `[0]`.
- `status` is pass, warn or fail.
- `out` is the folder of frame PNGs.
- `lint` has `errors`, `warnings` and `info` (vector paths, images, decoded MB).
- `ios.detail` should end in `engine=Core Animation`. `Main Thread` means live text or something unsupported is still in the file.
- `android.notes` holds the draw cost per frame. A fixed banner's p50 is about 0.1–0.3 ms; raw Figma banners run 4–8 ms.
- `android.error` holds the Android error, if there is one.
- Each frame passed to `--frames` must be below `op`. The flag needs a value.
