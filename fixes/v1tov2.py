"""v1 work dir (animations/, images/) + the ORIGINAL v2 .lottie -> v2 .lottie for the dotLottie player.
Keeps the original's manifest and state machines (s/) byte for byte; writes a/<id>.json with images under i/
(only the images the animation still uses).
usage: python3 -I v1tov2.py WORKDIR ORIGINAL_V2.lottie OUT.lottie"""
import json, os, sys, zipfile
work, orig, out = sys.argv[1:4]
zo = zipfile.ZipFile(orig)
man = json.loads(zo.read('manifest.json'))
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('manifest.json', zo.read('manifest.json'))
    for n in zo.namelist():
        if n.startswith('s/'): z.writestr(n, zo.read(n))
    used = set()
    for a in man['animations']:
        d = json.load(open(f"{work}/animations/{a['id']}.json"))
        for x in d['assets']:
            if 'p' in x and not x['p'].startswith('data:'): x['u'] = '/i/'; used.add(x['p'])
        z.writestr(f"a/{a['id']}.json", json.dumps(d, separators=(',', ':')))
    for f in sorted(used): z.write(f'{work}/images/{f}', f'i/{f}', compress_type=zipfile.ZIP_STORED)
print('wrote', out, os.path.getsize(out))
