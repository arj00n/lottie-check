import fs from 'fs'; import zlib from 'zlib';
export function readPNG(path){
  const b=fs.readFileSync(path); let p=8; let W,H,ct,bd; const idat=[]; let plte=null, trns=null;
  while(p<b.length){const len=b.readUInt32BE(p); const ty=b.toString('ascii',p+4,p+8); const d=b.subarray(p+8,p+8+len);
    if(ty==='IHDR'){W=d.readUInt32BE(0);H=d.readUInt32BE(4);bd=d[8];ct=d[9]; if(d[12]) throw new Error('interlaced');}
    else if(ty==='IDAT') idat.push(d); else if(ty==='PLTE') plte=d; else if(ty==='tRNS') trns=d;
    p+=12+len;}
  if(bd!==8) throw new Error('bd '+bd);
  const ch={0:1,2:3,3:1,4:2,6:4}[ct]; const raw=zlib.inflateSync(Buffer.concat(idat)); const stride=W*ch; const out=Buffer.alloc(W*H*4); let prev=Buffer.alloc(stride); let q=0;
  for(let y=0;y<H;y++){const f=raw[q++]; const line=Buffer.from(raw.subarray(q,q+stride)); q+=stride;
    for(let i=0;i<stride;i++){const a=i>=ch?line[i-ch]:0, up=prev[i], c=i>=ch?prev[i-ch]:0; let v=line[i];
      if(f===1)v+=a; else if(f===2)v+=up; else if(f===3)v+=((a+up)>>1); else if(f===4){const pp=a+up-c,pa=Math.abs(pp-a),pb=Math.abs(pp-up),pc=Math.abs(pp-c); v+=(pa<=pb&&pa<=pc)?a:(pb<=pc?up:c);} line[i]=v&255;}
    for(let x=0;x<W;x++){let r,g,bb,al=255; if(ct===2){r=line[x*3];g=line[x*3+1];bb=line[x*3+2];} else if(ct===6){r=line[x*4];g=line[x*4+1];bb=line[x*4+2];al=line[x*4+3];} else if(ct===3){const i=line[x];r=plte[i*3];g=plte[i*3+1];bb=plte[i*3+2]; al=trns&&i<trns.length?trns[i]:255;} else if(ct===0){r=g=bb=line[x];} else {r=g=bb=line[x*2];al=line[x*2+1];}
      const o=(y*W+x)*4; out[o]=r;out[o+1]=g;out[o+2]=bb;out[o+3]=al;}
    prev=line;}
  return {W,H,data:out,ct};
}
export function writePNG(path,W,H,rgba){
  const raw=Buffer.alloc((W*4+1)*H); for(let y=0;y<H;y++){raw[y*(W*4+1)]=0; Buffer.from(rgba.buffer,rgba.byteOffset+y*W*4,W*4).copy(raw,y*(W*4+1)+1);}
  const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}
  const crc=b=>{let x=0xffffffff;for(const v of b)x=t[(x^v)&255]^(x>>>8);return (x^0xffffffff)>>>0;};
  const chunk=(ty,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(ty),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
  const ih=Buffer.alloc(13);ih.writeUInt32BE(W,0);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=6;
  fs.writeFileSync(path,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
}
