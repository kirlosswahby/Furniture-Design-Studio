import { finishById } from '../domain/appearance.js';
const cache = new Map();
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) =>
  a.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (b[i] - v) * t))));
function hash(x, y, seed) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y, seed, px, py) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    u = x - X,
    v = y - Y,
    s = u * u * (3 - 2 * u),
    t = v * v * (3 - 2 * v);
  const h = (x, y) => hash(((x % px) + px) % px, ((y % py) + py) % py, seed);
  const a = h(X, Y),
    b = h(X + 1, Y),
    c = h(X, Y + 1),
    d = h(X + 1, Y + 1);
  return (a + (b - a) * s) * (1 - t) + (c + (d - c) * s) * t;
}
/** Original deterministic texture generator: no downloaded images, logos or runtime network. */
export function texturePixels(id, width = 256, height = 768) {
  const f = finishById(id);
  if (!f) throw Error('خامة عرض غير معروفة.');
  const data = new Uint8ClampedArray(width * height * 4),
    base = rgb(f.base),
    dark = rgb(f.dark || f.base);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let c = base;
      if (f.kind === 'wood') {
        const u = x / width,
          v = y / height,
          seed = f.seed;
        // Long fibres, soft figure and sparse pores; scale has physical meaning in the renderer.
        const warp =
          (noise(u * 3, v * 2, seed, 3, 2) - 0.5) * 0.24 +
          (noise(u * 9, v * 4, seed + 1, 9, 4) - 0.5) * 0.045;
        const phase = (u + warp) * 43 + (noise(u * 4, v, seed + 2, 4, 1) - 0.5) * 2;
        const ring = Math.pow(0.5 + 0.5 * Math.sin(phase * Math.PI * 2), 12);
        const fine = noise((u + warp) * 280, v * 9, seed + 3, 280, 9),
          broad = noise(u * 7, v, seed + 4, 7, 1);
        const pores = Math.pow(noise((u + warp) * 540, v * 95, seed + 5, 540, 95), 8);
        const value = (ring * 0.34 + fine * 0.29 + broad * 0.5 + pores * 0.25) * f.contrast;
        c = mix(base, dark, value);
        const light = (noise(u * 45, v * 6, seed + 6, 45, 6) - 0.5) * 12;
        c = c.map((k) => Math.max(0, Math.min(255, k + light)));
      }
      const at = (y * width + x) * 4;
      data[at] = c[0];
      data[at + 1] = c[1];
      data[at + 2] = c[2];
      data[at + 3] = 255;
    }
  return { width, height, data };
}
export function finishTexture(id) {
  if (cache.has(id)) return cache.get(id);
  const p = texturePixels(id),
    canvas = document.createElement('canvas');
  canvas.width = p.width;
  canvas.height = p.height;
  canvas.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
  cache.set(id, canvas);
  return canvas;
}
export function drawFinishSample(canvas, id) {
  const ctx = canvas.getContext('2d'),
    f = finishById(id);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (f.kind === 'solid') {
    ctx.fillStyle = f.base;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else ctx.drawImage(finishTexture(id), 0, 0, 256, 430, 0, 0, canvas.width, canvas.height);
  const light = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  light.addColorStop(0, '#ffffff20');
  light.addColorStop(1, '#00000012');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}
