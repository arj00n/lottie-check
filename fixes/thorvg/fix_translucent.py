"""Remove ThorVG offscreen passes caused by translucent layers (dotLottie / ThorVG player).

ThorVG draws a layer (or precomp) whose opacity is animated or below 100 into an offscreen buffer when it holds more
than one paint, every frame. A pulsing "SWITCH SWEATER >>" chevron cost 0.6 ms/frame at 1179 px this way, because its
layer also held an invisible (0% fill) rect and a mask. When the layer really has only ONE visible paint, moving the
opacity onto that fill/stroke draws the same pixels with no offscreen pass.

For each translucent layer L:
  - precomp L whose asset is used once and holds exactly one drawable layer D (D opacity 100): handle D with L's opacity
  - shape layer D: drop groups whose only paints are 0% (static), then if exactly one visible paint P remains (P opacity
    static 100, no animated or <100 group opacity on its path, no trim/repeater/merge): P.o := opacity, layer o := 100
Prints what it changed; verify with thorvg/bench.mjs --compare (expect mean 0.00).
usage: python3 -I fix_translucent.py WORKDIR"""
import copy, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lottiekit as K

PAINTS = ('fl', 'st', 'gf', 'gs')
MODS = ('tm', 'rp', 'mm', 'rd', 'pb', 'tw', 'op', 'zz')
p, a = K.load(sys.argv[1]); A = {x['id']: x for x in a['assets']}
refcount = {}
for _, ls in K.layer_lists(a):
    for l in ls:
        if l['ty'] == 0: refcount[l['refId']] = refcount.get(l['refId'], 0) + 1
translucent = lambda o: bool(o.get('a')) or o.get('k', 100) != 100
static0 = lambda o: not o.get('a') and o.get('k', 100) == 0

def visible_paints(items, path_ok=True):
    """-> list of paint dicts, or None if a modifier / translucent group makes a single-paint move unsafe."""
    out = []
    for i in items:
        if i['ty'] in MODS: return None
        if i['ty'] == 'gr':
            tr = next((t for t in i['it'] if t['ty'] == 'tr'), {})
            sub = visible_paints(i['it'])
            if sub is None: return None
            if sub and translucent(tr.get('o', {'a': 0, 'k': 100})): return None
            out += sub
        elif i['ty'] in PAINTS and not static0(i['o']):
            out.append(i)
    return out

def drop_invisible(items):
    keep = []
    for i in items:
        if i['ty'] == 'gr':
            ps = [x for x in i['it'] if x['ty'] in PAINTS]; subs = [x for x in i['it'] if x['ty'] == 'gr']
            if ps and not subs and all(static0(x['o']) for x in ps): continue
            i['it'] = drop_invisible(i['it'])
        keep.append(i)
    return keep

def move(D, O):
    if D['ty'] != 4 or D.get('tt') or D.get('td') or D.get('ef'): return False
    shapes = drop_invisible(copy.deepcopy(D['shapes'])); vp = visible_paints(shapes)
    if not vp or len(vp) != 1 or translucent(vp[0]['o']): return False
    vp[0]['o'] = copy.deepcopy(O); D['shapes'] = shapes; return True

n = 0
for aid, ls in K.layer_lists(a):
    for L in ls:
        O = L['ks'].get('o', {'a': 0, 'k': 100})
        if not translucent(O): continue
        if L['ty'] == 0:
            if refcount.get(L['refId'], 0) != 1 or L.get('tm') or L.get('st', 0) != 0 or L.get('sr', 1) != 1: continue
            draw = [x for x in A[L['refId']]['layers'] if x['ty'] != 3]
            if len(draw) == 1 and not translucent(draw[0]['ks'].get('o', {'a': 0, 'k': 100})) and move(draw[0], O):
                L['ks']['o'] = {'a': 0, 'k': 100}; n += 1
                print(f"{aid or 'root'}:{L['ind']} precomp {L['refId']}: opacity moved onto its only paint (layer {draw[0]['ind']})")
        elif L['ty'] == 4:
            single = len([g for g in L['shapes'] if g['ty'] == 'gr']) > 1 or L.get('masksProperties')
            if single and move(L, O):
                L['ks']['o'] = {'a': 0, 'k': 100}; n += 1
                print(f"{aid or 'root'}:{L['ind']} shape layer: opacity moved onto its only paint")
K.save(p, a)
print(f'{n} translucent layer(s) fixed')
