"""Crop image assets to their non-transparent pixels and optionally store them at 1/K resolution.
Every image layer using the asset gets anchor (a - crop offset)/K and scale x K, so it draws in the same place.
Use integer K>1 only for soft art (glows, blurs, haze). A fractional K (e.g. 1.333) brings art exported at 4x the
point size down to 3x phone resolution; it suits sharp art too. Pure python PNG decode/crop (8-bit RGBA or palette, non-interlaced); sips only resizes (its --cropOffset 0 0 centre-crops).
usage: python3 trim_images.py DIR ASSET_ID[:K] ...     e.g. trim_images.py fix asset_1:2 asset_3:2 asset_2"""
import sys, os, math, zlib, struct, subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import lottiekit as K
def alpha_bbox(fn):
    d=open(fn,'rb').read(); i=8; idat=b''; trns=b''; plte=b''; rows=[]
    while i<len(d):
        n,t=struct.unpack('>I4s',d[i:i+8]); c=d[i+8:i+8+n]
        if t==b'IHDR': w,h,bd,ct,_,_,il=struct.unpack('>IIBBBBB',c)
        elif t==b'IDAT': idat+=c
        elif t==b'tRNS': trns=c
        elif t==b'PLTE': plte=c
        i+=12+n
    assert bd==8 and il==0 and ct in (3,6), (fn,bd,ct,il)
    bp=4 if ct==6 else 1; tr=list(trns)+[255]*(256-len(trns))
    raw=zlib.decompress(idat); st=w*bp; prev=bytearray(st); pos=0; x0,y0,x1,y1=w,h,-1,-1
    for y in range(h):
        ft=raw[pos]; line=bytearray(raw[pos+1:pos+1+st]); pos+=1+st
        for x in range(st):
            a=line[x-bp] if x>=bp else 0; b=prev[x]; c=prev[x-bp] if x>=bp else 0
            if ft==1: line[x]=(line[x]+a)&255
            elif ft==2: line[x]=(line[x]+b)&255
            elif ft==3: line[x]=(line[x]+(a+b)//2)&255
            elif ft==4:
                pa,pb,pc=abs(b-c),abs(a-c),abs(a+b-2*c); line[x]=(line[x]+(a if pa<=pb and pa<=pc else b if pb<=pc else c))&255
        al=line[3::4] if ct==6 else [tr[v] for v in line]
        if max(al):
            xs=[j for j,v in enumerate(al) if v]; x0=min(x0,xs[0]); x1=max(x1,xs[-1]); y0=min(y0,y); y1=y
        prev=line
        if ct==6: rows.append(bytes(line))
        else: rows.append(b''.join(plte[3*v:3*v+3]+bytes([tr[v]]) for v in line))
    return w,h,x0,y0,x1,y1,rows
def write_png(fn,w,h,rows):
    ch=lambda t,c: struct.pack('>I',len(c))+t+c+struct.pack('>I',zlib.crc32(t+c)&0xffffffff)
    raw=b''.join(b'\0'+r for r in rows)
    open(fn,'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',w,h,8,6,0,0,0))+ch(b'IDAT',zlib.compress(raw,9))+ch(b'IEND',b''))
def scale_prop(v,fx,fy):
    if v['a']:
        for k in v['k']:
            for key in ('s','e'):
                if key in k: k[key]=[k[key][0]*fx,k[key][1]*fy]+k[key][2:]
    else: v['k']=[v['k'][0]*fx,v['k'][1]*fy]+v['k'][2:]
D=sys.argv[1]; p,a=K.load(D); A={x['id']:x for x in a['assets'] if 'p' in x and 'layers' not in x}
for spec in sys.argv[2:]:
    aid,k=(spec.split(':')+['1'])[:2]; k=float(k); x=A[aid]; fn=f"{D}/images/{x['p']}"
    w,h,x0,y0,x1,y1,rows=alpha_bbox(fn); m=2*math.ceil(k)
    x0,y0=max(0,x0-m),max(0,y0-m); x1,y1=min(w-1,x1+m),min(h-1,y1+m)
    cw,ch=x1-x0+1,y1-y0+1
    if k==int(k): cw,ch=min(w-x0,cw+(-cw)%int(k)),min(h-y0,ch+(-ch)%int(k))   # whole multiple of k where it fits
    nw,nh=round(cw/k),round(ch/k); fx,fy=cw/nw,ch/nh
    write_png(fn,cw,ch,[r[4*x0:4*(x0+cw)] for r in rows[y0:y0+ch]])
    if k!=1: subprocess.run(['sips','-z',str(nh),str(nw),fn,'--out',fn],check=True,capture_output=True)
    x['w'],x['h']=nw,nh
    for _,Ls in K.layer_lists(a):
        for L in Ls:
            if L['ty']==2 and L.get('refId')==aid:
                assert not L.get('masksProperties'), L['nm']
                an=L['ks']['a']; assert not an['a'], L['nm']
                an['k']=[(an['k'][0]-x0)/fx,(an['k'][1]-y0)/fy]+an['k'][2:]; scale_prop(L['ks']['s'],fx,fy)
    print(aid,f'{w}x{h} -> crop {cw}x{ch} at {x0},{y0} -> {nw}x{nh}')
K.save(p,a)
