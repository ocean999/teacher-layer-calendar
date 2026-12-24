// Pure Node.js high-DPI multi-platform icon generator for Teacher Layer Calendar
// Generates: desktop/assets/app-icon.png (256), tray-icon.png (32), app-icon.ico (16/32/48/64/256),
// shared/web/icon.svg, shared/web/icon-192.png, and Android mipmap-* ic_launcher.png (48..192).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');

function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function lerp(a, b, t) { return a + (b - a) * t; }

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay;
  const bax = bx - ax, bay = by - ay;
  const den = bax * bax + bay * bay || 1;
  const h = clamp01((pax * bax + pay * bay) / den);
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Clean bold geometric SDF for numerals '2' and '4' in canonical 256x256 icon coordinates
function sdDigit2(x, y) {
  // Centered around x ~ 94, y ~ 110..172
  const r = 7.4;
  // Top arc centered at (95, 128), radius 17
  const dx = x - 95, dy = y - 128;
  const ang = Math.atan2(dy, dx);
  const dArc = (ang <= 0.36 || ang >= 2.76)
    ? Math.abs(Math.hypot(dx, dy) - 17) - r
    : Math.min(
        Math.hypot(x - (95 + 17 * Math.cos(2.76)), y - (128 + 17 * Math.sin(2.76))) - r,
        Math.hypot(x - (95 + 17 * Math.cos(0.36)), y - (128 + 17 * Math.sin(0.36))) - r
      );
  const dDiag = sdSegment(x, y, 110.9, 134, 78, 166) - r;
  const dBase = sdSegment(x, y, 78, 166, 114, 166) - r;
  return Math.min(dArc, dDiag, dBase);
}

function sdDigit4(x, y) {
  // Centered around x ~ 156, y ~ 110..172
  const r = 7.4;
  const dVert = sdSegment(x, y, 164, 112, 164, 166) - r;
  const dDiag = sdSegment(x, y, 163, 113, 135, 150) - r;
  const dHorz = sdSegment(x, y, 135, 150, 179, 150) - r;
  return Math.min(dVert, dDiag, dHorz);
}

function blendOver(dst, sr, sg, sb, sa) {
  const a = clamp01(sa);
  if (a <= 0) return dst;
  const inv = 1 - a;
  const da = dst[3];
  const oa = a + da * inv;
  if (oa <= 0) return [0, 0, 0, 0];
  return [
    (sr * a + dst[0] * da * inv) / oa,
    (sg * a + dst[1] * da * inv) / oa,
    (sb * a + dst[2] * da * inv) / oa,
    oa,
  ];
}

function sampleCanonical(x, y, aa) {
  let col = [0, 0, 0, 0];
  const cov = (sd) => clamp01(0.5 - sd / aa);

  // Subtle drop/stack shadow beneath page
  const sdStack = sdRoundRect(x, y, 128, 136, 108, 106, 48);
  col = blendOver(col, 203, 213, 225, cov(sdStack));

  // Main white calendar page body (vertical soft gradient)
  const sdBody = sdRoundRect(x, y, 128, 126, 108, 106, 48);
  const bodyCov = cov(sdBody);
  if (bodyCov > 0) {
    const gt = clamp01((y - 20) / 212);
    const pr = lerp(255, 236, gt), pg = lerp(255, 242, gt), pb = lerp(255, 248, gt);
    col = blendOver(col, pr, pg, pb, bodyCov);

    // Subtle light slate border stroke inside edge
    const borderCov = clamp01(1 - Math.abs(sdBody + 2.2) / (2.2 + aa * 0.5)) * bodyCov;
    col = blendOver(col, 203, 213, 225, borderCov * 0.72);

    // Vibrant red calendar header band clipped to body
    const sdHdr = Math.max(sdBody, y - 92);
    const hdrCov = cov(sdHdr);
    if (hdrCov > 0) {
      const ht = clamp01((y - 20) / 72);
      const hr = lerp(255, 225, ht), hg = lerp(94, 29, ht), hb = lerp(87, 72, ht);
      col = blendOver(col, hr, hg, hb, hdrCov);
      // Soft top sheen on red header
      const sheenCov = clamp01(1 - Math.abs(y - 28) / 8) * hdrCov;
      col = blendOver(col, 255, 255, 255, sheenCov * 0.14);
    }

    // Punch-hole eyelets below the binder rings
    for (const rx of [83, 173]) {
      const dEye = Math.hypot(x - rx, y - 50) - 8.5;
      col = blendOver(col, 136, 19, 55, cov(dEye) * hdrCov);
    }

    // Bold numeral "24"
    const dNum = Math.min(sdDigit2(x, y), sdDigit4(x, y));
    col = blendOver(col, 15, 23, 42, cov(dNum) * bodyCov);

    // Dual-layer schedule bars: blue course layer + orange todo layer
    const dBlue = sdRoundRect(x, y, 98, 194, 52, 7.5, 7.5);
    col = blendOver(col, 0, 122, 255, cov(dBlue) * bodyCov);
    const dOrange = sdRoundRect(x, y, 154, 213, 56, 7.5, 7.5);
    col = blendOver(col, 255, 149, 0, cov(dOrange) * bodyCov);
  }

  // Two crisp binder rings extending above the card
  for (const rx of [83, 173]) {
    const dRingOuter = sdRoundRect(x, y, rx, 27, 11.5, 19.5, 11.5);
    const dRingInner = sdRoundRect(x, y, rx, 27, 7.2, 15.2, 7.2);
    col = blendOver(col, 153, 27, 27, cov(dRingOuter));
    col = blendOver(col, 248, 250, 252, cov(dRingInner));
  }

  return col;
}

function renderRgba(size) {
  const ss = size <= 48 ? 4 : (size <= 96 ? 3 : 2);
  const scale = 256 / size;
  const aa = Math.max(0.85, scale * 0.65);
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const cx = (px + (sx + 0.5) / ss) * scale;
          const cy = (py + (sy + 0.5) / ss) * scale;
          const c = sampleCanonical(cx, cy, aa);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const n = ss * ss;
      const outA = a / n;
      const idx = (py * size + px) * 4;
      if (outA > 0) {
        rgba[idx] = Math.min(255, Math.round((r / n) / outA));
        rgba[idx + 1] = Math.min(255, Math.round((g / n) / outA));
        rgba[idx + 2] = Math.min(255, Math.round((b / n) / outA));
        rgba[idx + 3] = Math.min(255, Math.round(outA * 255));
      }
    }
  }
  return rgba;
}

// CRC32 + PNG encoder
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// 32-bit BGRA DIB + 1-bit AND mask for classic Windows ICO sizes (16/32/48/64)
function encodeDibFrame(size, rgba) {
  const maskRowStride = Math.ceil(size / 32) * 4;
  const xorSize = size * size * 4;
  const andSize = maskRowStride * size;
  const buf = Buffer.alloc(40 + xorSize + andSize);
  buf.writeUInt32LE(40, 0); // biSize
  buf.writeInt32LE(size, 4); // biWidth
  buf.writeInt32LE(size * 2, 8); // biHeight (XOR + AND)
  buf.writeUInt16LE(1, 12); // biPlanes
  buf.writeUInt16LE(32, 14); // biBitCount
  buf.writeUInt32LE(0, 16); // BI_RGB
  buf.writeUInt32LE(xorSize + andSize, 20); // biSizeImage

  for (let y = 0; y < size; y++) {
    const dstY = size - 1 - y; // bottom-up
    for (let x = 0; x < size; x++) {
      const si = (y * size + x) * 4;
      const di = 40 + (dstY * size + x) * 4;
      buf[di] = rgba[si + 2]; // B
      buf[di + 1] = rgba[si + 1]; // G
      buf[di + 2] = rgba[si]; // R
      buf[di + 3] = rgba[si + 3]; // A
      if (rgba[si + 3] < 16) {
        const mi = 40 + xorSize + dstY * maskRowStride + (x >> 3);
        buf[mi] |= (0x80 >> (x & 7));
      }
    }
  }
  return buf;
}

function encodeIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICON
  header.writeUInt16LE(frames.length, 4);

  const dirs = [];
  let offset = 6 + frames.length * 16;
  for (const f of frames) {
    const dir = Buffer.alloc(16);
    dir[0] = f.size >= 256 ? 0 : f.size;
    dir[1] = f.size >= 256 ? 0 : f.size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(f.data.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirs.push(dir);
    offset += f.data.length;
  }
  return Buffer.concat([header, ...dirs, ...frames.map((f) => f.data)]);
}

function writeFile(rel, buf) {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf);
  console.log(`  ✓ ${rel} (${buf.length} bytes)`);
}

function main() {
  console.log('Generating high-DPI Dual-Layer Calendar icons...');
  const rgbaCache = new Map();
  const getRgba = (s) => {
    if (!rgbaCache.has(s)) rgbaCache.set(s, renderRgba(s));
    return rgbaCache.get(s);
  };

  const png256 = encodePng(256, getRgba(256));
  const png192 = encodePng(192, getRgba(192));
  const png144 = encodePng(144, getRgba(144));
  const png96 = encodePng(96, getRgba(96));
  const png72 = encodePng(72, getRgba(72));
  const png48 = encodePng(48, getRgba(48));
  const png32 = encodePng(32, getRgba(32));

  const icoBuf = encodeIco([
    { size: 16, data: encodeDibFrame(16, getRgba(16)) },
    { size: 32, data: encodeDibFrame(32, getRgba(32)) },
    { size: 48, data: encodeDibFrame(48, getRgba(48)) },
    { size: 64, data: encodeDibFrame(64, getRgba(64)) },
    { size: 256, data: png256 },
  ]);

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="hdr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FF5E57"/>
      <stop offset="100%" stop-color="#E11D48"/>
    </linearGradient>
    <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#EEF2F7"/>
    </linearGradient>
  </defs>
  <rect x="18" y="28" width="220" height="214" rx="50" fill="#CBD5E1"/>
  <rect x="18" y="20" width="220" height="212" rx="50" fill="url(#pg)" stroke="#E2E8F0" stroke-width="4"/>
  <path d="M18 70C18 42.4 40.4 20 68 20h120c27.6 0 50 22.4 50 50v20H18V70z" fill="url(#hdr)"/>
  <rect x="74" y="8" width="18" height="36" rx="9" fill="#F8FAFC" stroke="#991B1B" stroke-width="4"/>
  <rect x="164" y="8" width="18" height="36" rx="9" fill="#F8FAFC" stroke="#991B1B" stroke-width="4"/>
  <circle cx="83" cy="46" r="6" fill="#881337"/>
  <circle cx="173" cy="46" r="6" fill="#881337"/>
  <text x="128" y="168" text-anchor="middle" font-family="Arial,PingFang SC,Microsoft YaHei,sans-serif" font-size="84" font-weight="800" fill="#0F172A">24</text>
  <rect x="46" y="188" width="104" height="14" rx="7" fill="#007AFF"/>
  <rect x="98" y="208" width="112" height="14" rx="7" fill="#FF9500"/>
</svg>\n`;

  writeFile('desktop/assets/app-icon.png', png256);
  writeFile('desktop/assets/tray-icon.png', png32);
  writeFile('desktop/assets/app-icon.ico', icoBuf);
  writeFile('shared/web/icon.svg', Buffer.from(svgStr, 'utf8'));
  writeFile('shared/web/icon-192.png', png192);
  writeFile('android/app/src/main/res/mipmap-mdpi/ic_launcher.png', png48);
  writeFile('android/app/src/main/res/mipmap-hdpi/ic_launcher.png', png72);
  writeFile('android/app/src/main/res/mipmap-xhdpi/ic_launcher.png', png96);
  writeFile('android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png', png144);
  writeFile('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', png192);
  console.log('✅ All multi-platform calendar icons generated.');
}

main();
