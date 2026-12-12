// Draws the CommuteX mark (two overlapping circles on the accent tile, as in lib/core/design_system/components/brand_mark.dart)
// to PNG files, with no dependencies. Run:  node tools/make-icons.mjs
//
// Writes:
//   assets/icon/icon.png              1024x1024  full-bleed tile + mark (iOS and legacy Android launcher icon)
//   assets/icon/icon_foreground.png   1024x1024  mark only on transparent, sized for Android adaptive icons
//   store/play-icon-512.png            512x512   Google Play listing icon
//   frontend/public/icons/*.png                  installable web app icons
//   store/feature-graphic-1024x500.png           Google Play feature graphic (a plain placeholder: replace with designed art)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ACCENT = [0x0f, 0x8a, 0x65];
const WHITE = [255, 255, 255];
const SS = 4; // samples per pixel side

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Colour of one sample point. `u`,`v` are in a unit square. The mark is centred at (cx, cy) with the given scale
 * (1 = the size used in the app: it spans 66% of the tile's width). Returns [r,g,b,a] with a in 0..1.
 */
function sample(u, v, { tile, scale, cx, cy, bg }) {
  let px = bg ? [...bg, 1] : [0, 0, 0, 0];
  if (tile) px = [...ACCENT, 1];
  // Mark geometry from BrandMark: dot = 0.40, left centre x = 0.37, right centre x = 0.63, both at y = 0.5.
  const dx = (u - cx) / scale;
  const dy = (v - cy) / scale;
  const r = 0.2;
  const over = (c, a) => {
    const oa = a + px[3] * (1 - a);
    if (oa === 0) return;
    px = [0, 1, 2].map((i) => (c[i] * a + px[i] * px[3] * (1 - a)) / oa).concat(oa);
  };
  const inCircle = (x, y, rad) => x * x + y * y <= rad * rad;
  if (inCircle(dx + 0.13, dy, r)) over(WHITE, 1); // left, solid
  if (inCircle(dx - 0.13, dy, r)) {
    over(ACCENT, 1); // right circle's border (accent ring, 0.03 wide)
    if (inCircle(dx - 0.13, dy, r - 0.03)) {
      // translucent fill: show what is below (the tile, and the left circle where they overlap)
      over(WHITE, 0.45);
    }
  }
  return px;
}

function render(width, height, opts) {
  const out = Buffer.alloc(width * height * 4);
  const side = Math.min(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / side - (width - side) / (2 * side);
          const v = (y + (sy + 0.5) / SS) / side - (height - side) / (2 * side);
          const p = sample(u, v, { ...opts, cx: 0.5, cy: 0.5 });
          r += p[0] * p[3];
          g += p[1] * p[3];
          b += p[2] * p[3];
          a += p[3];
        }
      }
      const n = SS * SS;
      const i = (y * width + x) * 4;
      if (a > 0) {
        out[i] = Math.round(r / a);
        out[i + 1] = Math.round(g / a);
        out[i + 2] = Math.round(b / a);
      }
      out[i + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

function write(file, width, height, opts) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png(width, height, render(width, height, opts)));
  console.log('wrote', file);
}

write('assets/icon/icon.png', 1024, 1024, { tile: true, scale: 1 });
// Adaptive icons crop to a circle or squircle; flutter_launcher_icons already insets this by 16%.
write('assets/icon/icon_foreground.png', 1024, 1024, { tile: false, scale: 1 });
write('store/play-icon-512.png', 512, 512, { tile: true, scale: 1 });
write('store/feature-graphic-1024x500.png', 1024, 500, { tile: false, scale: 0.55, bg: ACCENT });
// Installable web app. The tile is full-bleed and the mark sits inside the maskable safe zone, so one drawing serves all.
for (const [name, size] of [
  ['icon-192', 192],
  ['icon-512', 512],
  ['apple-touch-icon', 180],
])
  write(`frontend/public/icons/${name}.png`, size, size, { tile: true, scale: 1 });
