"""winter-specials: bake each blurred snowflake (Android-only blur) into an image that keeps the flake's position
keyframes, then draw all flakes under one shared matte instead of one copy each. Runs in the pipeline WORK dir.

env: SNOW  the snowfall precomp asset id (layers: matte (td), flake (tt), matte, flake, ...)   default asset_86
     SC    render scale: 3 for a 360-wide (1x) export, 1 for a 1080-wide (3x) export           default 3
lottie-android draws blur in device pixels with Skia sigma = 0.577*r + 0.5 (r = blurriness/2), unscaled by the
layer matrix, so at SC>1 the blurriness becomes SC*b + (SC-1)*1.732 to stay as soft as the design."""
import copy, json, os, shutil, struct, subprocess, sys, zlib
from pathlib import Path
F = Path('/Users/arjunvijayakumar/lottie-check/fixes')
sys.path.insert(0, str(F)); import lottiekit as K
ns = {}; exec((F / 'trim_images.py').read_text().split('def scale_prop')[0].split('import lottiekit as K')[1], {**globals()}, ns)
alpha_bbox, write_png = ns['alpha_bbox'], ns['write_png']

SNOW, SC, CELL, COLS, HOLD = os.environ.get('SNOW', 'asset_86'), float(os.environ.get('SC', 3)), 150, 8, 60
p, a = K.load('fix'); A = {x['id']: x for x in a['assets']}
flakes = [L for L in A[SNOW]['layers'] if not L.get('td')]
info = []  # (flake layer, wrapper layer, inner asset, shape layer, cell centre)
for i, L in enumerate(flakes):
    wrap = A[L['refId']]['layers'][0]; inner = A[wrap['refId']]; sh = inner['layers'][1]
    assert wrap['ef'][0]['ty'] == 29 and sh['ty'] == 4
    info.append((L, wrap, inner, sh, (CELL * (i % COLS) + CELL // 2, CELL * (i // COLS) + CELL // 2)))

# grid comp: every flake's wrapper precomp at 3x, its shape held still in the middle of the precomp
g = shutil.copytree('fix', 'grid', dirs_exist_ok=True); gp, ga = K.load('grid'); GA = {x['id']: x for x in ga['assets']}
ga['w'], ga['h'] = CELL * COLS, CELL * (-(-len(info) // COLS)); ga['layers'] = []
for i, (L, wrap, inner, sh, c) in enumerate(info):
    GA[inner['id']]['layers'][1]['ks']['p'] = {'a': 0, 'k': [HOLD, HOLD]}
    for e in GA[L['refId']]['layers'][0]['ef'][0]['ef']:
        if e['nm'] == 'Blurriness': e['v']['k'] = e['v']['k'] * SC + (SC - 1) * 1.732
    ga['layers'].append({'ddd': 0, 'ind': i + 1, 'ty': 0, 'refId': L['refId'], 'w': L['w'], 'h': L['h'], 'ip': 0, 'op': ga['op'], 'st': 0, 'sr': 1, 'ao': 0, 'bm': 0,
                         'ks': {'o': {'a': 0, 'k': 100}, 'r': {'a': 0, 'k': 0}, 'p': {'a': 0, 'k': list(c)}, 'a': {'a': 0, 'k': [HOLD, HOLD]}, 's': {'a': 0, 'k': [100 * SC, 100 * SC]}}})
K.save(gp, ga)
out = subprocess.run([sys.executable, '-I', str(F / 'android_bake.py'), 'grid', '--keep', ','.join(str(i + 1) for i in range(len(info))), '-o', 'bake/flakes.png'],
                     check=True, capture_output=True, text=True).stdout
bx, by = [int(v) for v in out.split('BBOX')[1].split()[:2]]
w, h, *_, rows = alpha_bbox('bake/flakes.png')
W, H = ga['w'], ga['h']  # paste the cropped bake onto the full grid canvas
full = [bytearray(4 * W) for _ in range(H)]
for j, r in enumerate(rows):
    full[by + j][4 * bx:4 * bx + len(r)] = r
rows, bx, by = full, 0, 0

for i, (L, wrap, inner, sh, (cx, cy)) in enumerate(info):
    # this flake's cell in the baked PNG, then its alpha bbox
    x0, y0 = cx - CELL // 2 - bx, cy - CELL // 2 - by
    cell = [bytes(r[4 * x0:4 * (x0 + CELL)]) for r in rows[y0:y0 + CELL]]
    ox, oy = x0, y0
    ys = [j for j, r in enumerate(cell) if any(r[3::4])]; xs = [j for j in range(len(cell[0]) // 4) if any(r[4 * j + 3] for r in cell)]
    assert ys and xs and 0 < xs[0] and xs[-1] < len(cell[0]) // 4 - 1 and 0 < ys[0] and ys[-1] < len(cell) - 1, f'flake {i} touches its cell'
    cw, ch = xs[-1] - xs[0] + 1, ys[-1] - ys[0] + 1
    aid = f'flake_{i:02d}'
    write_png(f'fix/images/{aid}.png', cw, ch, [r[4 * xs[0]:4 * (xs[0] + cw)] for r in cell[ys[0]:ys[0] + ch]])
    K.add_image_asset(a, aid, cw, ch)
    # crop pixel (u, v) sits at canvas (bx + ox + xs0 + u, ...); image anchor = cell centre in crop pixels
    ax, ay = cx - (bx + ox + xs[0]), cy - (by + oy + ys[0])
    ks = copy.deepcopy(sh['ks']); ks['a'] = {'a': 0, 'k': [ax, ay]}; ks['s'] = {'a': 0, 'k': [100 / SC, 100 / SC]}
    img = {'ddd': 0, 'ind': sh['ind'], 'ty': 2, 'nm': sh['nm'] + '_baked', 'refId': aid, 'parent': sh['parent'], 'sr': 1, 'ao': 0, 'bm': 0,
           'ip': sh['ip'], 'op': sh['op'], 'st': sh.get('st', 0), 'ks': ks}
    inner['layers'][1] = img
    wrap.pop('ef', None)

# one matte for all flakes: [mask (td), precomp of every flake (tt)]
mask = next(L for L in A[SNOW]['layers'] if L.get('td'))
a['assets'].append({'id': 'snow_flakes', 'nm': 'flakes', 'fr': a['fr'], 'layers': [dict({k: v for k, v in L.items() if k != 'tt'}, ind=j + 1) for j, L in enumerate(flakes)]})
A[SNOW]['layers'] = [dict(mask, ind=1), {'ddd': 0, 'ind': 2, 'ty': 0, 'nm': 'Flakes', 'refId': 'snow_flakes', 'tt': 1, 'w': flakes[0]['w'], 'h': flakes[0]['h'],
                     'ip': flakes[0]['ip'], 'op': flakes[0]['op'], 'st': 0, 'sr': 1, 'ao': 0, 'bm': 0, 'ks': copy.deepcopy(flakes[0]['ks'])}]
K.drop_unused_assets('fix', a)
K.save(p, a)
shutil.rmtree('grid')
print(f'baked {len(info)} flakes, 1 matte')
