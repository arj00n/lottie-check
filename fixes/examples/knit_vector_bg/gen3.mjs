// usage: node gen2.mjs OUTDIR '{"mode":"strip"|"rep2","shape":"v4"|"v6","motifs":true,"bottom":true}'
import fs from 'fs'; import path from 'path'; import {readPNG} from './png.mjs';
const here=path.dirname(new URL(import.meta.url).pathname); const A=path.join(here,'..');
const out=process.argv[2]; const O=Object.assign({mode:'strip',shape:'v4',motifs:true,bottom:true,only:null,noChev:false},JSON.parse(process.argv[3]||'{}'));
const W=1080,T=12,NT=90;
const src=JSON.parse(fs.readFileSync(path.join(A,'base/animations/xmas-hm.json'),'utf8'));
// tile chevron loop starting & ending at TL (0,1.5), consistent orientation
const LOOP={
  v4:[[0,1.5],[0,6],[6,10.5],[12,6],[12,1.5],[6,4]],
  v6:[[0,1.5],[0,6],[6,10.5],[12,6],[12,1.5],[8,2],[6,4],[4,2]],
};
const loop=LOOP[O.shape];
// chevron membership for colour analysis (polygon test)
function pip(poly,x,y){let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)c=!c;}return c;}
const isMotif=(tx,ty)=>ty<=57&&ty%3===0&&tx>=(ty%6===0?0:4)&&((tx-(ty%6===0?0:4))%8===0);
const BANDS=[[0,438,'A'],[438,450,'S'],[450,462,'A'],[462,474,'S'],[474,696,'A'],[696,708,'S'],[708,720,'A'],[720,732,'S'],[732,1440,'B']];
function waveTable(im){const ys=[];for(let x=0;x<=W;x+=24){const xx=Math.min(x,W-1);const ref=(yy)=>{const o=(yy*W+xx)*4;return [im.data[o],im.data[o+1],im.data[o+2]];};
  const r0=ref(1395);let y=1400;while(y<1440){const c=ref(y);if(Math.abs(c[0]-r0[0])+Math.abs(c[1]-r0[1])+Math.abs(c[2]-r0[2])>90)break;y++;}ys.push([x,y]);}return ys;}
const waveAt=(tab,x)=>{for(let i=0;i<tab.length-1;i++)if(x>=tab[i][0]&&x<=tab[i+1][0]){const t=(x-tab[i][0])/(tab[i+1][0]-tab[i][0]);return tab[i][1]+t*(tab[i+1][1]-tab[i][1]);}return tab[tab.length-1][1];};
function analyse(im){
  const px=(x,y)=>{const o=(y*W+x)*4;return [im.data[o],im.data[o+1],im.data[o+2]];};
  const acc={}; const add=(k,c)=>{const a=acc[k]||(acc[k]=[0,0,0,0]);a[0]+=c[0];a[1]+=c[1];a[2]+=c[2];a[3]++;};
  const inside=new Uint8Array(T*T); for(let y=0;y<T;y++)for(let x=0;x<T;x++)inside[y*T+x]=pip(loop,x+.5,y+.5)?1:0;
  for(const [y0,y1,n] of BANDS){for(let y=y0;y<Math.min(y1,1404);y++)for(let x=0;x<W;x++){const tx=Math.floor(x/T),ty=Math.floor(y/T);const c=px(x,y);
    if(n==='A'&&isMotif(tx,ty)){add('M',c);continue;} add(n+(inside[(y%T)*T+(x%T)]?'L':'D'),c);}}
  const tab=waveTable(im);
  for(let x=0;x<W;x++){const wy=Math.ceil(waveAt(tab,x))+3;for(let y=wy;y<1490;y++)add(((x%24)<12)?'BotD':'BotL',px(x,y));}
  const m={};for(const k in acc){const a=acc[k];m[k]=[a[0]/a[3],a[1]/a[3],a[2]/a[3]];}
  const nm=[0,1,2].map(i=>(m.AL[i]*acc.AL[3]+m.AD[i]*acc.AD[3])/(acc.AL[3]+acc.AD[3]));
  m.alpha=1-(m.M[0]+m.M[1]+m.M[2])/(nm[0]+nm[1]+nm[2]); m.tab=tab; return m;}
const r2=v=>Math.round(v*4)/4;
const col=c=>({a:0,k:[+(c[0]/255).toFixed(4),+(c[1]/255).toFixed(4),+(c[2]/255).toFixed(4),1]});
const tr=(p=[0,0])=>({ty:'tr',p:{a:0,k:p},a:{a:0,k:[0,0]},s:{a:0,k:[100,100]},r:{a:0,k:0},o:{a:0,k:100}});
const shp=v=>({ty:'sh',ks:{a:0,k:{i:v.map(()=>[0,0]),o:v.map(()=>[0,0]),v:v.map(p=>[r2(p[0]),r2(p[1])]),c:true}}});
const fill=(c,op=100)=>({ty:'fl',c:col(c),o:{a:0,k:op},r:1});
const rep=(n,p)=>({ty:'rp',c:{a:0,k:n},o:{a:0,k:0},m:1,tr:{ty:'tr',p:{a:0,k:p},a:{a:0,k:[0,0]},s:{a:0,k:[100,100]},r:{a:0,k:0},so:{a:0,k:100},eo:{a:0,k:100}}});
const grp=(nm,it,p)=>({ty:'gr',nm,it:[...it,tr(p)]});
const rect=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
// one row strip, tiles right->left, single contour, horizontal bridges; clip y to [ya,yb] (tile coords)
function strip(ya=-1,yb=13){const v=[];for(let k=NT-1;k>=0;k--){for(const [x,y] of loop)v.push([k*T+x,Math.min(Math.max(y,ya),yb)]);}
  const res=[];for(const p of v){const l=res[res.length-1];if(!l||l[0]!==p[0]||l[1]!==p[1])res.push(p);}return res;}
function chevGroup(nm,c,row0,nrows,clip){ // rows row0..row0+nrows-1
  if(O.mode==='rows'){const ya=Math.max(O.ry0??2,clip?clip[0]:-9), yb=Math.min(O.ry1??9.5,clip?clip[1]:99); return grp(nm,[shp(rect(-2,ya,W+2,yb)),fill(c),rep(nrows,[0,T])],[0,row0*T]);}
  if(O.mode==='rowsm'){const ya=Math.max(O.ry0??2,clip?clip[0]:-9), yb=Math.min(O.ry1??9.5,clip?clip[1]:99); const rs=[];for(let r=nrows-1;r>=0;r--)rs.push(shp(rect(-2,r*T+ya,W+2,r*T+yb)));return grp(nm,[...rs,fill(c)],[0,row0*T]);}
  if(O.mode==='strip') return grp(nm,[shp(strip(...(clip||[]))),fill(c),rep(nrows,[0,T])],[0,row0*T]);
  // rep2: single tile loop, horizontal repeater right->left then vertical
  const tile=loop.map(([x,y])=>[x,clip?Math.min(Math.max(y,clip[0]),clip[1]):y]);
  const inner=grp(nm+' row',[shp(tile),fill(c),rep(NT,[-T,0])],[ (NT-1)*T,0]);
  return grp(nm,[inner,rep(nrows,[0,T])],[0,row0*T]);
}
function shadeModel(im){const L=(x,y)=>{const o=(y*W+x)*4;return .3*im.data[o]+.59*im.data[o+1]+.11*im.data[o+2];};
  // mean tile over rows 1..10 tiles (top band, skip motif cols by using tx%8 in 1..3,5..7)
  const t=Array.from({length:T},()=>new Float64Array(T)); let n=0;
  for(let ty=1;ty<30;ty++)for(let tx=0;tx<NT;tx++){if(isMotif(tx,ty))continue;n++;for(let y=0;y<T;y++)for(let x=0;x<T;x++)t[y][x]+=L(tx*T+x,ty*T+y);}
  for(let y=0;y<T;y++)for(let x=0;x<T;x++)t[y][x]/=n; let mx=0;for(const r of t)for(const v of r)mx=Math.max(mx,v);
  const a=(ys)=>Array.from({length:T},(_,x)=>1-ys.reduce((s,y)=>s+t[y][x],0)/ys.length/mx);
  return {up:a([2,3,4,5]),lo:a([6,7,8,9]),seam:a([10,11,0,1]).reduce((s,v)=>s+v,0)/T,mx};}
function gradFill(al){const xs=[];for(let k=0;k<NT;k++)for(const x of (O.gx||[0,3,6,9]))xs.push([k*T+x+.5,al[x]]);
  const N=xs.length;const k=[];for(const [x] of xs)k.push(+(x/W).toFixed(5),0,0,0);for(const [x,a] of xs)k.push(+(x/W).toFixed(5),+Math.max(0,a).toFixed(3));
  return {ty:'gf',o:{a:0,k:100},r:1,s:{a:0,k:[0,0]},e:{a:0,k:[W,0]},t:1,g:{p:N,k:{a:0,k}}};}
// ---- gen3: knit impression with vertical row gradients + x-gradient slices ----
// O.slices: [[a,b],...] slice y-ranges within 12px row that get an x-varying gradient; O.xstep: px between x stops; O.alt: alternate-row phase (unused)
function prof(im,yFrom,yTo,phaseY,ya,yb,xs){ // mean colour over rows y in band [yFrom,yTo) with (y-phaseY)%12 in [ya,yb), per x-phase list xs (or null => mean over all x)
  const W2=W; const acc=(xs||[null]).map(()=>[0,0,0,0]);
  for(let y=yFrom;y<yTo;y++){const ry=((y-phaseY)%T+T)%T; if(ry<ya||ry>=yb)continue; if((y>=432&&y<480)||(y>=696&&y<732))continue; const ty=Math.floor(y/T);
    for(let x=0;x<W2;x++){const tx=Math.floor(x/T); if(y<732&&isMotif(tx,ty))continue; const o=(y*W+x)*4; let idx=0;
      if(xs){const px=x%T; idx=xs.indexOf(px); if(idx<0)continue;} const a=acc[idx]; a[0]+=im.data[o];a[1]+=im.data[o+1];a[2]+=im.data[o+2];a[3]++;}}
  return acc.map(a=>[a[0]/a[3],a[1]/a[3],a[2]/a[3]]);}
const gfill=(stops,s,e)=>{const k=[];for(const [t,c] of stops)k.push(+t.toFixed(5),+(c[0]/255).toFixed(3),+(c[1]/255).toFixed(3),+(c[2]/255).toFixed(3));return {ty:'gf',o:{a:0,k:100},r:1,s:{a:0,k:s},e:{a:0,k:e},t:1,g:{p:stops.length,k:{a:0,k}}};};
function rowBand(im,nm,yFrom,yTo,phaseY,row0Y,nrows,dy){ // vertical gradient rows + x slices, repeated
  dy=dy||1; const ys=[];for(let y=0;y<T;y+=dy)ys.push(y);
  const vstops=ys.map(y=>[(y+dy/2)/T,prof(im,yFrom,yTo,phaseY,y,y+dy,null)[0]]);
  let g;
  if(O.big){const st=[];for(let r=0;r<nrows;r++)for(const [t,c] of vstops)st.push([(r+t)/nrows,c]); g=[grp(nm+' rows',[shp(rect(-2,0,W+2,T*nrows)),gfill(st,[0,0],[0,T*nrows])],[0,row0Y])];}
  else if(O.bands){ g=[grp(nm+' base',[shp(rect(-2,0,W+2,T*nrows)),fill(prof(im,yFrom,yTo,phaseY,O.baseRows[0],O.baseRows[1],null)[0])],[0,row0Y])];
    for(const [ya,yb] of O.bands){const c=prof(im,yFrom,yTo,phaseY,Math.floor(ya),Math.ceil(yb),null)[0]; g.push(grp(nm+` band ${ya}-${yb}`,[shp(rect(-2,ya,W+2,yb)),fill(c),rep(nrows,[0,T])],[0,row0Y]));}}
  else if(O.solidrows){ // solid rects per tone: base = darkest, then stacked bands
    g=[grp(nm+' base',[shp(rect(-2,0,W+2,T*nrows)),fill(vstops.reduce((a,b)=>(a[1][0]+a[1][1]+a[1][2])<(b[1][0]+b[1][1]+b[1][2])?a:b)[1])],[0,row0Y])];
    O.solidrows.forEach(([ya,yb],bi)=>{const nx=O.solidrows[bi+1]; const mix=(p,q,wp,wq)=>p.map((v,i)=>(v*wp+q[i]*wq)/(wp+wq));
      const c= nx? mix(prof(im,yFrom,yTo,phaseY,ya,nx[0],null)[0],prof(im,yFrom,yTo,phaseY,nx[1],yb,null)[0],nx[0]-ya,yb-nx[1]) : prof(im,yFrom,yTo,phaseY,ya,yb,null)[0]; g.push(grp(nm+` band ${ya}-${yb}`,[shp(rect(-2,ya,W+2,yb)),fill(c),rep(nrows,[0,T])],[0,row0Y]));});
  }
  else {const items=[shp(rect(-2,0,W+2,T)),gfill(vstops,[0,0],[0,T])]; g=[grp(nm+' rows',[...items,rep(nrows,[0,T])],[0,row0Y])];}
  for(const [a,b] of (O.slices||[])){const xs=[];for(let x=0;x<T;x+=(O.xstep||2))xs.push(x);
    const cols=prof(im,yFrom,yTo,phaseY,a,b,xs.map(x=>x)); // per x-phase
    // stops centred at x+xstep/2? sample point colour at pixel x (use exact px) -> place stop at x+0.5
    const st=[];for(let k=0;k<NT;k++)xs.forEach((x,i)=>st.push([(k*T+x+0.5)/W,cols[i]]));
    if(O.mergeSlices){const rs=[];for(let r=nrows-1;r>=0;r--)rs.push(O.rc?{ty:'rc',d:1,p:{a:0,k:[W/2,r*T+(a+b)/2]},s:{a:0,k:[W,b-a]},r:{a:0,k:0}}:shp(rect(0,r*T+a,W,r*T+b))); g.push(grp(nm+` slice ${a}-${b}`,[...rs,gfill(st,[0,0],[W,0])],[0,row0Y]));}
    else g.push(grp(nm+` slice ${a}-${b}`,[shp(rect(-2,a,W+2,b)),gfill(st,[0,0],[W,0]),rep(nrows,[0,T])],[0,row0Y]));}
  return g;}
function build3(im,m){
  const g=[];
  // band A rows 0..60 (y 0..732), phase 0 ; band B rows 61..118
  g.push(...rowBand(im,'A',0,732,0,0,61,O.dy));
  g.push(...rowBand(im,'B',744,1404,0,732,59,O.dy));
  if(O.motifs){const sq=[];for(let ty=0;ty<=57;ty++)for(let tx=NT-1;tx>=0;tx--)if(isMotif(tx,ty)){const y0=ty*T;if(y0+T>438&&y0<474)continue;sq.push(rect(tx*T,y0,tx*T+T,y0+T));}
    g.push(grp('motifs',[...sq.map(shp),fill([0,0,0],Math.round(m.alpha*1000)/10)]));}
  // stripes: vertical gradient per stripe (12 px), profile from the image directly at that stripe
  for(const y0 of [438,462,696,720]){const st=[];for(let y=0;y<T;y++){let s=[0,0,0],n=0;for(let x=0;x<W;x++){const o=((y0+y)*W+x)*4;s[0]+=im.data[o];s[1]+=im.data[o+1];s[2]+=im.data[o+2];n++;}st.push([(y+.5)/T,s.map(v=>v/n)]);}
    g.push(grp('stripe '+y0,[shp(rect(-2,0,W+2,T)),gfill(st,[0,0],[0,T])],[0,y0]));}
  if(O.botgrad){const tab=m.tab;const top=tab.map(p=>[p[0],p[1]]);top[0][0]=-2;top[top.length-1][0]=W+2;
    const ph=[];for(let x=0;x<24;x+=(O.bstep||1)){let s=[0,0,0],n=0;for(let y=1442;y<1490;y++)for(let k=x;k<W;k+=24){const o=(y*W+k)*4;s[0]+=im.data[o];s[1]+=im.data[o+1];s[2]+=im.data[o+2];n++;}ph.push([x,s.map(v=>v/n)]);}
    const st=[];for(let k=0;k<W/24;k++)for(const [x,c] of ph)st.push([(k*24+x+0.5)/W,c]);
    g.push(grp('bottom grad',[shp([...top,[W+2,1496],[-2,1496]]),gfill(st,[0,0],[W,0])]));}
  else if(O.bottom){const tab=m.tab;const top=tab.map(p=>[p[0],p[1]]);top[0][0]=-2;top[top.length-1][0]=W+2;
    g.push(grp('bottom dark',[shp([...top,[W+2,1496],[-2,1496]]),fill(m.BotD)]));
    const q=[];for(let x=W-12;x>0;x-=24)q.push([[x,waveAt(tab,x)],[x+12,waveAt(tab,x+12)],[x+12,1496],[x,1496]]);
    g.push(grp('bottom light',[...q.map(shp),fill(m.BotL)]));}
  return g.reverse();}
const themes=['red','navy','green','pink'];
for(const t of themes){const im=readPNG(path.join(A,`base/images/bg-${t}.png`));const m=analyse(im);
  const comp=src.assets.find(a=>a.id===t+'_knit');const li=comp.layers.findIndex(l=>l.ind===60);const L=comp.layers[li];
  comp.layers[li]={ddd:0,ind:60,ty:4,nm:'bg vector '+t,sr:1,ks:L.ks,ao:0,shapes:build3(im,m),ip:L.ip,op:L.op,st:L.st||0,bm:0};}
src.assets=src.assets.filter(a=>!/^bg_/.test(a.id));
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,'animations'),{recursive:true});fs.mkdirSync(path.join(out,'images'),{recursive:true});
fs.copyFileSync(path.join(A,'base/images/img_1.png'),path.join(out,'images/img_1.png'));fs.copyFileSync(path.join(A,'base/manifest.json'),path.join(out,'manifest.json'));
const js=JSON.stringify(src);fs.writeFileSync(path.join(out,'animations/xmas-hm.json'),js);console.log('json bytes',js.length);
