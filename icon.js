/**
 * icon.js — 生成应用图标 build/icon.png（256×256）
 * 图形：蓝紫渐变圆角底 + 白色课表网格 + 一个红色冲突格子
 * 运行：node icon.js
 */
const { PNG } = require('pngjs');
const fs = require('fs');
const path = require('path');

const SIZE = 256;
const png = new PNG({ width: SIZE, height: SIZE });

function blendPx(x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (SIZE * y + x) << 2;
  const srcA = a / 255;
  const dstA = png.data[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  png.data[idx] = Math.round((r * srcA + png.data[idx] * dstA * (1 - srcA)) / outA);
  png.data[idx + 1] = Math.round((g * srcA + png.data[idx + 1] * dstA * (1 - srcA)) / outA);
  png.data[idx + 2] = Math.round((b * srcA + png.data[idx + 2] * dstA * (1 - srcA)) / outA);
  png.data[idx + 3] = Math.round(outA * 255);
}

function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const hw = (x1 - x0) / 2, hh = (y1 - y0) / 2;
  const dx = Math.max(Math.abs(x - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (hh - r), 0);
  return dx * dx + dy * dy <= r * r;
}

function fillRoundedRect(x0, y0, x1, y1, r, r2, g2, b2, a) {
  for (let y = Math.floor(y0); y <= y1; y++) {
    for (let x = Math.floor(x0); x <= x1; x++) {
      if (inRoundedRect(x + 0.5, y + 0.5, x0, y0, x1, y1, r)) blendPx(x, y, r2, g2, b2, a);
    }
  }
}

// 1. 渐变圆角底
for (let y = 0; y < SIZE; y++) {
  const t = y / SIZE;
  const r = Math.round(79 + 45 * t);   // #4f6ef7 → #7c5cf0
  const g = Math.round(110 - 18 * t);
  const b = Math.round(247 - 7 * t);
  for (let x = 0; x < SIZE; x++) {
    if (inRoundedRect(x + 0.5, y + 0.5, 10, 10, SIZE - 10, SIZE - 10, 56)) {
      blendPx(x, y, r, g, b, 255);
    }
  }
}

// 2. 白色课表网格
const GX = [48, 92, 136, 180, 208]; // 4 列竖线
const GY = [80, 118, 156, 194, 224]; // 4 行横线
const LW = 4;
for (const gx of GX) fillRoundedRect(gx - LW / 2, GY[0], gx + LW / 2, GY[GY.length - 1], 2, 255, 255, 255, 235);
for (const gy of GY) fillRoundedRect(GX[0], gy - LW / 2, GX[GX.length - 1], gy + LW / 2, 2, 255, 255, 255, 235);

// 3. 一个浅色课格（表头下第一个）+ 一个红色冲突课格
fillRoundedRect(GX[1] + 6, GY[0] + 6, GX[2] - 6, GY[1] - 6, 10, 255, 255, 255, 130);
fillRoundedRect(GX[2] + 6, GY[1] + 6, GX[3] - 6, GY[2] - 6, 10, 245, 90, 90, 255);
// 红色格子里的白色感叹号（竖条+圆点）
fillRoundedRect(156 - 3, 148, 156 + 3, 158, 2, 255, 255, 255, 255);
fillRoundedRect(155, 164, 157, 166, 2, 255, 255, 255, 255);

// 4. 右下角一个小白点装饰
fillRoundedRect(GX[3] + 16, GY[3] - 22, GX[4] - 16, GY[3] - 8, 7, 255, 255, 255, 200);

const out = path.join(__dirname, 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, PNG.sync.write(png));
console.log('图标已生成:', out);
