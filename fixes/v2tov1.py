"""dotLottie v2 (a/, i/, s/) -> v1 work dir (manifest.json, animations/, images/) that the other fix tools and
lottie-ios 4.5 / lottie-android 6.5 understand. State machines (s/) are not copied; v1tov2.py puts them back.
usage: python3 -I v2tov1.py UNPACKED_V2_DIR OUT_WORKDIR      (unpack the .lottie with `unzip -d` first)"""
import json, os, shutil, sys
src, dst = sys.argv[1], sys.argv[2]
shutil.rmtree(dst, ignore_errors=True); os.makedirs(dst + '/animations'); os.makedirs(dst + '/images')
man = json.load(open(src + '/manifest.json'))
for a in man['animations']:
    d = json.load(open(f"{src}/a/{a['id']}.json"))
    for x in d['assets']:
        if 'p' in x and not x['p'].startswith('data:'): x['u'] = 'images/'
    json.dump(d, open(f"{dst}/animations/{a['id']}.json", 'w'), separators=(',', ':'))
for f in os.listdir(src + '/i') if os.path.isdir(src + '/i') else []: shutil.copy(f'{src}/i/{f}', f'{dst}/images/{f}')
json.dump({'version': '1.0', 'generator': 'v2tov1', 'animations': [{'id': a['id']} for a in man['animations']]}, open(dst + '/manifest.json', 'w'))
print('wrote', dst)
