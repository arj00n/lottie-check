# lottie-check

Test `.lottie` / Lottie `.json` files against the players the Swish app ships, before uploading them.

## Install

### Prebuilt bundle (recommended, about 1 minute)

Unzip `lottie-check-macos.zip` anywhere and run:

```bash
lottie-check/install.sh
```

Needs macOS 13+ and nothing else on Apple Silicon. Intel Macs also need Java 17+; the installer gets it via Homebrew if it's there.

The installer:

1. Downloads Android's 200 MB runtime from Maven Central to `~/.lottie-check`, once, and verifies its checksum.
2. Self-tests on two lotties it generates: one valid, one broken. Both checkers must agree.
3. Adds the Finder Quick Action. Finder restarts once.

### From source (to change the tool)

Needs [Homebrew](https://brew.sh) and Xcode Command Line Tools. Clone this repo and run `./install.sh`. It installs Java 17 and the Android SDK via Homebrew (you may be asked to accept Google's SDK licence) and builds both checkers. Only a source checkout can use `--emulator`.

To build the bundle, run `./make-bundle.sh`. It writes `dist/lottie-check-macos.zip` (~145 MB) containing:

- a universal iOS checker (macOS 13+)
- the Robolectric check with its jars, running on plain `java`
- a trimmed Java 17 runtime for Apple Silicon

### Options (both)

- `--with-inbox` also watches `~/Lotties/inbox`.
- `--with-inbox --autofix` also lets [Claude Code](https://claude.com/claude-code) try to fix failing files, using your own Claude plan, capped at $2 per file.
- `--check-only` sets up and self-tests without touching Finder, launchd or Claude (for CI).
- `./uninstall.sh` removes everything the installer added to your Mac.

Re-run `install.sh` after updating.

## Three ways in

| How | When | What happens |
|---|---|---|
| **Finder:** right-click → Quick Actions → **Check Lottie** | One or more files, on demand | Notification with the outcome. The report opens (a summary page for several files). |
| **Inbox:** drop files into `~/Lotties/inbox` | Hands-off | Checked automatically, then moved to `passed/` or `needs-work/`. Claude tries a fix for each needs-work file into `fixed/`. |
| **Terminal:** `~/lottie-check/lottie-check FILE…` | Scripting, CI | Same checks. `--json` for machine output; exit 1 if any file fails. |

## What each file goes through

| Step | Cost | What runs | Mirrors Swish |
|---|---|---|---|
| Cache | ~0 s | Results keyed by file contents (`out/<name>-<hash>/result.json`) | An unchanged file is never re-tested (`--force` to override) |
| Lint | <0.1 s | Python | Hollow layers, zips Android can't open (Figma's own `.lottie` export), images missing from the zip, broken asset refs. Budgets: >250 vector paths, >16 mattes/masks drawn at once, or >24 MB of decoded images (AE banners: ~35 paths, ~2 mattes, ~8 MB) |
| iOS | ~1 s | `ios-harness/` on this Mac, lottie-ios **4.5.0**, Core Animation engine, Metal `CARenderer` | lottie-react-native 7.3.5 with a cached `file://`: `.lottie` → `LottieAnimationView(dotLottieUrl:)`, `.json` → `JSONDecoder` |
| Android | ~1 s/file, ~3 s per batch | lottie-android **6.5.2** under Robolectric (real parser, real Skia, no emulator), plus a draw-cost bench | The same parser `setAnimationFromUrl` ends in (`fromZipStreamSync` / `fromJsonInputStreamSync`) |

A typical new file takes 2–5 s and uses no tokens. Claude only runs on inbox files that fail or are over budget, capped at $2 each (`LOTTIE_FIX_BUDGET_USD`).

`--emulator` swaps Robolectric for the `lottie_check` emulator app. It loads the file over http like production and leaves it looping on screen. It's slower (about a minute to boot, ~2 GB of memory). Use it to watch a file play.

## Reading the draw cost

`draw cost per frame` is lottie-android's per-frame work: every frame is recorded into a display list, which is what the UI thread does on a phone, without GPU time. It runs on the M4, so only compare it with a known-good file. AE baseline `GourmetHMnoSKU.lottie`: p50 ≈ 0.03–0.1 ms. Don't judge smoothness by watching the emulator or by `dumpsys gfxinfo`: janky-frame % swung 0–37% between identical runs.

## Inbox

- Watched by the launchd agent `in.justswish.lottie-inbox` (template in `macos/`, installed in `~/Library/LaunchAgents`). Log: `~/Lotties/inbox.log`.
- Turn autofix on or off: re-run `./install.sh --with-inbox` with or without `--autofix`.
- Stop the watcher: `./uninstall.sh`, or `launchctl bootout gui/$(id -u)/in.justswish.lottie-inbox`.
- Fix know-how lives in the `lottie-fix` skill (`~/.claude/skills/lottie-fix/SKILL.md`). It also works in a normal Claude session ("fix this lottie").

## Fix tools (`fixes/`)

- `rezip_lottie.py in.lottie out.lottie`: rewrite a Figma `.lottie` zip that lottie-android can't open. The contents are unchanged.
- `pack_lottie.py in.json out.lottie`: pack a Figma JSON export. dotlottie-js 1.8.0 hollows Figma precomps, and lint flags that.
- `flatten_led_example.py`: flattens dot-matrix LED text into per-letter image layers using `bin/Rasterize` (`ios-harness/.build/release/Rasterize` in a source checkout).

The rest work on an unpacked work dir (`manifest.json`, `animations/`, `images/`):

- `lottie_work.py unpack in.lottie DIR` / `lottie_work.py pack DIR out.lottie`: unpack, or pack into a zip lottie-android can open.
- `flatten_shapes.py DIR [--min-paths N] [--scale K]`: replace static shape layers (Figma halftone textures, outlined art) with images rendered by lottie-ios. Static masks are baked in, and duplicate images are merged.
- `android_bake.py DIR --keep SPEC -o out.png [--scale SPEC=PCT] [--fix-tracking]`: render layers with lottie-android over black and white and recover a transparent PNG. Use it for Figma text (lottie-ios draws system fonts instead of the embedded glyphs) and blur effects (lottie-ios ignores them).
- `bake_blend.py DIR IND`: bake a blend-mode layer over its static backdrop into a normal image, for lottie-ios's Core Animation engine, which ignores blend modes.
- `squircle.py DIR [--smoothing 1.0]`: give the frame iOS continuous corners (Figma corner smoothing; 1.0 = 100%). Rebuilds rounded-rect masks and the canvas-sized background rectangle. Corner math ported from [figma-squircle](https://github.com/phamfoo/figma-squircle) (MIT).
- `clamp_opacity.py DIR`: clamp opacity keyframes above 100 (Figma easing overshoot) that flicker on device.
- `compress_images.py DIR`: drop unused assets, merge duplicates, pngquant + oxipng.
- `diff_frames.py OUT_A OUT_B [--cross]`: compare frame PNGs from two `out/` folders. `diff_frames.py a.png b.png heat.png` also writes a heatmap of the differing pixels.
- `flatten_led.py DIR [--scale K]`: turn LED dot-matrix text into one image per letter, keeping each letter's opacity keyframes.
- `trim_images.py DIR ASSET_ID[:K] ...`: crop images to their visible pixels and store them at 1/K resolution (3 for soft glows, 1.3333 for 4× art).
- `webp_images.py`, `scale_canvas.py`, `pipeline.sh`: keep WebP or PNG per image, scale a 1440 export to 1080, and run a whole fix.
- `lottiekit.py`: shared helpers. `swift/` holds the image tools; they're compiled on first use into `fixes/.bin/`, which needs the Xcode command line tools.

How and when to use each is in the `lottie-fix` skill.

## Claude skill (`lottie-fix`)

The fix process, recipes and gotchas are a Claude Code skill in `claude-skill/skills/lottie-fix/`. It's packaged as a plugin, so a teammate can install it in Claude Code with:

```
/plugin marketplace add arj00n/lottie-check
/plugin install lottie-fix@lottie-check
```

The skill drives the tools in `~/lottie-check`. If they're missing, it asks to clone the repo and run `./install.sh`. `./install.sh` also copies the skill to `~/.claude/skills/lottie-fix`, pointing it at this checkout.

## Keeping it in sync with Swish

When Swish bumps Lottie, update `ios-harness/Package.swift` (`exact:`) and `android/app/build.gradle.kts`, then bump `TOOL_VERSION` in `lottie-check` so cached results are redone. lottie-ios comes from Swish's `ios/Podfile.lock`. For lottie-android, the version that wins is the higher of the app's pin in `android/app/build.gradle` and lottie-react-native's own `android/build.gradle`.

## Setup notes (this Mac)

- Android SDK: Homebrew `android-commandlinetools`, JDK `openjdk@17`. Override with `ANDROID_SDK_ROOT` / `JAVA_HOME`.
- Java can't download the Gradle distribution here, so the wrapper zip was placed in `~/.gradle/wrapper/dists/gradle-8.14.3-bin/*/` with curl. Repeat that if the Gradle cache is ever wiped.
- The first Robolectric run downloads Android's runtime jar (~1 minute, once): to `~/.m2` from source, to `~/.lottie-check` from the bundle. Robolectric can't load it from a path with spaces.
