"""Flatten Figma LED dot-matrix text into one image layer per letter, keeping each letter's opacity keyframes.

Finds shape layers whose only animation is the opacity of their top-level groups (one group per letter, each
dozens of dots), renders every group with lottie-ios (Rasterize) and swaps the shape layer for image layers with
the same parent, in/out points and per-letter opacity. Byte-identical letters share one image file.

usage: python3 flatten_led.py DIR [--min-paths N] [--scale K]
  --min-paths N   only shape layers with at least N vector paths (default 100)
  --scale K       render at K x the layer's own units (e.g. 0.75 for a 1440-unit precomp shown at 360 wide = 3x phone)
"""
import argparse, copy, json, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import lottiekit as K

ap = argparse.ArgumentParser()
ap.add_argument("dir")
ap.add_argument("--min-paths", type=int, default=100)
ap.add_argument("--scale", type=float, default=1.0)
args = ap.parse_args()
D, S = Path(args.dir), args.scale
p, a = K.load(D)
work = K.scratch()
MARGIN, BOX = 40, 400  # mini-comp canvas in layer units around each letter


def paths(s):
    return sum(paths(x["it"]) if x["ty"] == "gr" else x["ty"] in ("sh", "rc", "el", "sr") for x in s)


def static(v):
    return v is None or v.get("a", 0) == 0


targets, jobs = [], []
for pid, layers in K.layer_lists(a):
    for L in layers:
        if L.get("ty") != 4 or paths(L["shapes"]) < args.min_paths:
            continue
        ks = L["ks"]
        if not all(static(ks.get(k)) for k in ("p", "a", "s", "r", "o")) or L.get("masksProperties") or L.get("tt"):
            continue
        groups = L["shapes"]
        if not all(g["ty"] == "gr" and g["it"][-1]["ty"] == "tr" for g in groups):
            continue
        trs = [g["it"][-1] for g in groups]
        if any(K.animated(g["it"][:-1]) or any(not static(t.get(k)) for k in ("p", "a", "s", "r")) for g, t in zip(groups, trs)):
            continue
        assert ks["s"]["k"][:2] == [100, 100] and ks["r"]["k"] == 0, f"layer {L['nm']}: scaled/rotated shape layer"
        targets.append((layers, L))
        for gi, g in enumerate(groups):
            g = copy.deepcopy(g)
            tr = g["it"][-1]
            op = tr.get("o", {"a": 0, "k": 100})
            tr["o"] = {"a": 0, "k": 100}
            gx, gy = tr["p"]["k"][:2]
            ax, ay = tr["a"]["k"][:2]
            # letter's local top-left ~ (gx - ax, gy - ay); put it at MARGIN on the mini canvas
            T = ((MARGIN - (gx - ax)) * S, (MARGIN - (gy - ay)) * S)
            mini = {"v": a.get("v", "5.7.0"), "fr": a["fr"], "ip": 0, "op": 1, "w": round(BOX * S), "h": round(BOX * S), "assets": [],
                    "layers": [{"ind": 1, "ty": 4, "ip": 0, "op": 1, "st": 0, "shapes": [g],
                                "ks": {"p": {"a": 0, "k": list(T)}, "a": {"a": 0, "k": [0, 0]}, "s": {"a": 0, "k": [100 * S, 100 * S]},
                                       "r": {"a": 0, "k": 0}, "o": {"a": 0, "k": 100}}}]}
            f = work / f"L{len(jobs):03d}.json"
            f.write_text(json.dumps(mini))
            jobs.append((L, f, T, op))

if not jobs:
    sys.exit("no LED layers found")
out = subprocess.run([K.rasterize_bin(), *[str(j[1]) for j in jobs]], capture_output=True, text=True).stdout
bbox = {}
for line in out.splitlines():
    f = line.split()
    if f and f[0] == "BBOX":
        bbox[f[1]] = tuple(int(v) for v in f[2:6])
    elif f:
        sys.exit("rasterizer: " + line)

taken = {x["id"] for x in a["assets"]}
inds = {id(layers): max(x.get("ind", 0) for x in layers) for layers, _ in targets}
new_layers = {id(L): [] for _, L in targets}
n = 0
for L, f, T, op in jobs:
    bx, by, bw, bh = bbox[str(f)]
    while f"led_{n:03d}" in taken:
        n += 1
    aid = f"led_{n:03d}"; taken.add(aid)
    (D / "images" / f"{aid}.png").write_bytes(f.with_suffix(".png").read_bytes())
    K.add_image_asset(a, aid, bw, bh)
    # image pixel (u, v) = layer-local point ((bx + u - Tx) / S, (by + v - Ty) / S)
    ox, oy = (bx - T[0]) / S, (by - T[1]) / S
    sp, sa = L["ks"]["p"]["k"], L["ks"]["a"]["k"]
    lay = next(ls for ls, x in targets if x is L)
    inds[id(lay)] += 1
    nl = {"ind": inds[id(lay)], "ty": 2, "nm": f"{L.get('nm', '')}_led{len(new_layers[id(L)]):02d}", "refId": aid,
          "ip": L["ip"], "op": L["op"], "st": L.get("st", 0), "sr": 1, "ao": 0, "bm": 0,
          "ks": {"o": op, "r": {"a": 0, "k": 0}, "a": {"a": 0, "k": [0, 0]}, "s": {"a": 0, "k": [100 / S, 100 / S]},
                 "p": {"a": 0, "k": [round(sp[0] + ox - sa[0], 3), round(sp[1] + oy - sa[1], 3)]}}}
    if "parent" in L:
        nl["parent"] = L["parent"]
    new_layers[id(L)].append(nl)

for layers, L in targets:
    i = layers.index(L)
    layers[i:i + 1] = new_layers[id(L)]  # first group draws on top, as does the first layer
alias = K.dedupe_images(D, a)
K.drop_unused_assets(D, a)
K.save(p, a)
print(f"flattened {len(targets)} LED layers into {len(jobs)} letters; {len(alias)} duplicate images merged")
