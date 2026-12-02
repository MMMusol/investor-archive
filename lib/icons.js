// 站标图标：构建时按站标几何（朱色方印 · 内框 · 中心小方）直接生成 PNG 与 ICO。
// 这样仓库里不存放任何二进制文件，改色或改形只需改这里的几个数字。
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const MARK = [0xa3, 0x36, 0x1f];
const PAPER = [0xfc, 0xfb, 0xf8];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// 在 32×32 的设计网格中取样：返回该点颜色或 null（透明）
function sampleMark(u, v) {
  const r = 3;
  const inRound = (() => {
    if (u < 0 || v < 0 || u > 32 || v > 32) return false;
    const cx = Math.min(Math.max(u, r), 32 - r), cy = Math.min(Math.max(v, r), 32 - r);
    return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
  })();
  if (!inRound) return null;
  const inFrame = u >= 5 && u <= 27 && v >= 5 && v <= 27 && !(u > 7 && u < 25 && v > 7 && v < 25);
  const inCore = u >= 12 && u <= 20 && v >= 12 && v <= 20;
  return inFrame || inCore ? PAPER : MARK;
}

// scale：印在画布中所占比例；background：画布底色（null 为透明）
function renderMark(size, { scale = 1, background = null } = {}) {
  const S = 4; // 4×4 超采样抗锯齿
  const markPx = size * scale, off = (size - markPx) / 2;
  return encodePng(size, (x, y) => {
    let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const px = x + (i + 0.5) / S, py = y + (j + 0.5) / S;
      const c = sampleMark(((px - off) / markPx) * 32, ((py - off) / markPx) * 32) || background;
      if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
    }
    const n = S * S, cov = a / 255;
    return cov ? [Math.round(r / cov), Math.round(g / cov), Math.round(b / cov), Math.round(a / n)] : [0, 0, 0, 0];
  });
}

function encodeIco(pngs) {
  const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size; dir[o + 1] = size >= 256 ? 0 : size;
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

export function writeIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const touch = (size) => renderMark(size, { scale: 0.62, background: PAPER });
  fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), touch(180));
  fs.writeFileSync(path.join(outDir, "icon-512.png"), touch(512));
  fs.writeFileSync(path.join(outDir, "favicon.ico"), encodeIco([16, 32, 48].map((s) => ({ size: s, data: renderMark(s) }))));
}
