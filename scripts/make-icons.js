// One-off dev script: generates icon-192.png and icon-512.png at the repo root.
// Pure Node (fs + zlib only); deterministic output; no dependencies.
// Run once with: node scripts/make-icons.js — the PNGs are committed, the app never runs this.

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// --- CRC32 (PNG chunk checksums) -------------------------------------------

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

// --- PNG encoding: signature + IHDR (8-bit RGB) + IDAT + IEND ----------------
// Per W3C PNG spec §5.6, compression method 0 is DEFLATE in the zlib format
// (RFC 1950: 2-byte header + deflate data + Adler-32), so deflateSync.

function encodePng(size, pixelAt) {
  // pixelAt(x, y) -> [r, g, b]; scanlines use filter byte 0 (None) per row.
  const stride = 1 + size * 3;
  const raw = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixelAt(x, y);
      const off = rowStart + 1 + x * 3;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);   // width
  ihdr.writeUInt32BE(size, 4);   // height
  ihdr[8] = 8;                   // bit depth
  ihdr[9] = 2;                   // color type: truecolor (RGB)
  ihdr[10] = 0;                 // compression method
  ihdr[11] = 0;                 // filter method
  ihdr[12] = 0;                 // interlace: none
  const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- Drawing -----------------------------------------------------------------

const BG = [0x2c, 0x3e, 0x50];     // #2c3e50
const WHITE = [0xff, 0xff, 0xff];
const GRAY = [0x8a, 0x97, 0xa5];   // #8a97a5

function insideRoundedRect(px, py, x0, y0, x1, y1, r) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  // Per-pixel distance check against the corner circles.
  const cx = px < x0 + r ? x0 + r : (px > x1 - r ? x1 - r : null);
  const cy = py < y0 + r ? y0 + r : (py > y1 - r ? y1 - r : null);
  if (cx !== null && cy !== null) {
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy <= r * r;
  }
  return true;
}

function makeIcon(size) {
  // White card: 25%–75% width, 15%–85% height, rounded corners.
  const rx0 = 0.25 * size;
  const rx1 = 0.75 * size;
  const ry0 = 0.15 * size;
  const ry1 = 0.85 * size;
  const radius = 0.10 * (rx1 - rx0);

  // Three gray "text lines" centered in the card: bar height and gap are each
  // 7% of the icon size; the last line is shorter, like a wrapped text block.
  const barH = 0.07 * size;
  const gap = 0.07 * size;
  const stackH = 3 * barH + 2 * gap;
  const top = 0.5 * size - stackH / 2;
  const pad = 0.05 * size;
  const bx0 = rx0 + pad;
  const bx1 = rx1 - pad;
  const bars = [
    { x0: bx0, x1: bx1, y0: top, y1: top + barH },
    { x0: bx0, x1: bx1, y0: top + barH + gap, y1: top + 2 * barH + gap },
    { x0: bx0, x1: bx0 + 0.6 * (bx1 - bx0), y0: top + 2 * (barH + gap), y1: top + 3 * barH + 2 * gap },
  ];

  return encodePng(size, (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    for (const b of bars) {
      if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) return GRAY;
    }
    if (insideRoundedRect(px, py, rx0, ry0, rx1, ry1, radius)) return WHITE;
    return BG;
  });
}

// --- Output --------------------------------------------------------------------

const root = path.join(__dirname, '..');
for (const size of [192, 512]) {
  const out = path.join(root, `icon-${size}.png`);
  fs.writeFileSync(out, makeIcon(size));
  console.log(`wrote ${out}`);
}
