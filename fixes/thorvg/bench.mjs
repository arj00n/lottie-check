// ThorVG (dotlottie-rs) bench: the renderer behind the Swish app's dotLottie player. Run setup.sh once first.
//   node bench.mjs FILE.lottie [--w 1179] [--seg "red|pink"] [--runs 1]       per-frame render ms per marker segment
//   node bench.mjs FILE.lottie --w 540 --png out.png --frame 120 [--crop x,y,w,h]
//   node bench.mjs A.lottie --compare B.lottie [--w 1179] [--frames 0,120,...]  mean abs diff /255, % pixels off by >40
//   node bench.mjs FILE.lottie --load                                          load + first frame ms (median of 5)
// --w is the canvas width in device px (default 3x the animation width); height keeps the aspect.
// Typical widths: 1179 (iPhone 15/16), 1290 (Pro Max), 996 (Android full-width card with margins).
// Times are WASM on this Mac: compare variants, don't quote them as phone ms.
import fs from 'fs'; import os from 'os'; import zlib from 'zlib';
const dir = process.env.THORVG_DIR || `${os.homedir()}/.lottie-check/thorvg`;
if (!fs.existsSync(`${dir}/dlweb.mjs`)) { console.error(`run ${new URL('./setup.sh', import.meta.url).pathname} first`); process.exit(2); }
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => String(u).endsWith('.wasm')
  ? new Response(fs.readFileSync(`${dir}/dotlottie-player.wasm`), { headers: { 'Content-Type': 'application/wasm' } }) : realFetch(u, o);
const mod = await import(`file://${dir}/dlweb.mjs`);
mod.DotLottie.setWasmUrl(`file://${dir}/dotlottie-player.wasm`);
await mod.__H().load();
const args = process.argv.slice(2); const file = args[0];
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const has = k => args.includes('--' + k);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
function open(path, W, H) {  // the core needs a target before load, then the real size
  const c = new mod.__Core(); c.setup_sw_target(360, 360);
  if (!c.load_dotlottie_data(new Uint8Array(fs.readFileSync(path)))) throw new Error('load failed: ' + path);
  for (let e; (e = c.poll_event()) != null;) if (e.type === 'LoadError') throw new Error('LoadError: ' + path);
  const s = c.animation_size(); const bw = s[0] ?? s.width, bh = s[1] ?? s.height;
  W = W || (opt('w') ? +opt('w') : bw * 3); H = H || Math.round(bh * W / bw);
  if (!c.setup_sw_target(W, H)) throw new Error('setup_sw_target');
  return { c, W, H };
}
if (has('load')) {
  const data = fs.readFileSync(file); const ts = [];
  for (let i = 0; i < 5; i++) { const t0 = performance.now(); const { c } = open(file, 1179, 1670); c.set_frame(0); c.render(); ts.push(performance.now() - t0); }
  console.log(`load + first frame: median ${pct(ts, .5).toFixed(1)} ms (${data.length} bytes)`); process.exit(0);
}
let { c: core, W, H } = open(file);
if (opt('png')) {
  core.set_frame(+(opt('frame') || 0)); core.render(); let buf = core.get_pixel_buffer();
  if (opt('crop')) { const [cx, cy, cw, ch] = opt('crop').split(',').map(Number); const nb = new Uint8Array(cw * ch * 4);
    for (let y = 0; y < ch; y++) nb.set(buf.subarray(((cy + y) * W + cx) * 4, ((cy + y) * W + cx + cw) * 4), y * cw * 4); buf = nb; W = cw; H = ch; }
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) Buffer.from(buf.buffer, buf.byteOffset + y * W * 4, W * 4).copy(raw, y * (W * 4 + 1) + 1);
  const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let x = 0xffffffff; for (const v of b) x = T[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6;
  fs.writeFileSync(opt('png'), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log(`wrote ${opt('png')} ${W}x${H} frame ${opt('frame') || 0}`); process.exit(0);
}
if (opt('compare')) {
  const { c: b } = open(opt('compare'), W, H); let worst = 0;
  const frames = opt('frames') ? opt('frames').split(',').map(Number) : [0, Math.floor(core.total_frames() / 3), Math.floor(2 * core.total_frames() / 3)];
  for (const f of frames) {
    core.set_frame(f); core.render(); const A = new Uint8Array(core.get_pixel_buffer());
    b.set_frame(f); b.render(); const B = b.get_pixel_buffer(); let sum = 0, off = 0;
    for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]), Math.abs(A[i + 3] - B[i + 3])); sum += d; if (d > 40) off++; }
    worst = Math.max(worst, sum / (W * H)); console.log(`f${f}: mean ${(sum / (W * H)).toFixed(2)}/255, off>40 ${(100 * off / (W * H)).toFixed(3)}%`);
  }
  console.log(`WORST mean ${worst.toFixed(2)}/255`); process.exit(0);
}
let marks = (core.markers() || []).map(m => [m.name, m.start ?? m.time, m.end ?? (m.time + m.duration)]);
if (!marks.length) marks = [['all', 0, core.total_frames() - 1]];
if (opt('seg')) marks = marks.filter(m => opt('seg').split('|').includes(m[0]));
const runs = +(opt('runs') || 1); const all = [];
for (const [n, a, b] of marks) {
  const t = [];
  for (let r = 0; r < runs; r++) for (let f = Math.ceil(a); f < b; f++) { const t0 = performance.now(); core.set_frame(f); core.render(); t.push(performance.now() - t0); }
  all.push(...t); console.log(`${n} [${a}-${b}] @${W}x${H}: p50=${pct(t, .5).toFixed(2)}ms p90=${pct(t, .9).toFixed(2)}ms max=${Math.max(...t).toFixed(2)}ms`);
}
console.log(`ALL p50=${pct(all, .5).toFixed(2)}ms`);
