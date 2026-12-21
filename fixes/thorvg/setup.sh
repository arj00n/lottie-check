#!/bin/zsh
# Fetch the ThorVG/dotlottie-rs player core used by the Swish app's dotLottie player, for bench.mjs.
#
# Prod plays state-machine / dotLottie v2 files with @lottiefiles/dotlottie-react-native 0.13.0
# -> dotLottie-iOS 0.17 / dotlottie-android 0.18.0 -> dotlottie-rs (ThorVG software renderer, commit e5356051, Nov 2026).
# @lottiefiles/dotlottie-web 0.84.0 ships the same dotlottie-rs core compiled to WASM (13 commits apart), so its
# per-frame costs track prod's in ratio (WASM on a Mac; phones are slower in absolute terms).
#
# usage: setup.sh [VERSION]   (default 0.84.0) -> ~/.lottie-check/thorvg/{dlweb.mjs,dotlottie-player.wasm}
set -euo pipefail
VER=${1:-0.84.0}
OUT=${THORVG_DIR:-$HOME/.lottie-check/thorvg}
command -v node >/dev/null || { echo "needs Node 18+"; exit 1; }
mkdir -p "$OUT"; TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
( cd "$TMP" && npm pack "@lottiefiles/dotlottie-web@$VER" --silent >/dev/null && tar -xzf lottiefiles-dotlottie-web-*.tgz )
cp "$TMP/package/dist/dotlottie-player.wasm" "$OUT/"
# expose the core player class and its WASM loader (minified names in this build) for headless use
sed 's/export{ve as DotLottie,we as DotLottieWorker}/export{ve as DotLottie,we as DotLottieWorker,oe as __Core,H as __H}/' \
  "$TMP/package/dist/index.js" > "$OUT/dlweb.mjs"
grep -q '__Core' "$OUT/dlweb.mjs" || { echo "patch failed: export names changed in $VER; update the sed in setup.sh"; exit 1; }
echo "$VER" > "$OUT/VERSION"
echo "ThorVG bench ready in $OUT (dotlottie-web $VER)"
