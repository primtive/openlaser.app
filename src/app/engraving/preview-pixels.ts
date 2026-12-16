import type { Operation } from './operations';

// Avoid cracks at rounded boundaries between adjacent scan tracks.
const EPSILON = 1e-7;

/** Maps engraving power to visible coverage without changing the job coordinates. */
export function previewPixels(
  operations: readonly Operation[],
  cardWidth: number,
  cardHeight: number,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const sx = width / cardWidth;
  const sy = height / cardHeight;

  function expose(y: number, lo: number, hi: number, shade: number) {
    if (y < 0 || y >= height) return;
    const left = Math.max(0, Math.ceil(lo - 0.5 - EPSILON));
    const right = Math.min(width - 1, Math.floor(hi - 0.5 + EPSILON));
    for (let x = left; x <= right; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = Math.max(shade, rgba[i]);
    }
  }

  function stroke(x: number, y: number, endX: number, endY: number, shade: number) {
    const samples = Math.max(1, Math.ceil(Math.max(Math.abs(endX - x), Math.abs(endY - y))));
    for (let i = 0; i <= samples; i++) {
      const col = Math.min(width - 1, Math.floor(x + ((endX - x) * i) / samples));
      const row = Math.min(height - 1, Math.floor(y + ((endY - y) * i) / samples));
      expose(row, col, col + 1, shade);
    }
  }

  // Intersect each pixel row with the flat-ended strip between scan track midpoints.
  function strip(x: number, y: number, endX: number, endY: number, dx: number, dy: number, shade: number) {
    if (y === endY) {
      const half = Math.max(0.5, Math.abs(dy));
      const from = Math.max(0, Math.ceil(y - half - 0.5 - EPSILON));
      const to = Math.min(height - 1, Math.floor(y + half - 0.5 + EPSILON));
      for (let row = from; row <= to; row++) expose(row, Math.min(x, endX), Math.max(x, endX), shade);
      return;
    }
    if (x === endX) {
      const half = Math.max(0.5, Math.abs(dx));
      const from = Math.max(0, Math.ceil(Math.min(y, endY) - 0.5 - EPSILON));
      const to = Math.min(height - 1, Math.floor(Math.max(y, endY) - 0.5 + EPSILON));
      for (let row = from; row <= to; row++) expose(row, x - half, x + half, shade);
      return;
    }
    const xs = [x + dx, endX + dx, endX - dx, x - dx];
    const ys = [y + dy, endY + dy, endY - dy, y - dy];
    const from = Math.max(0, Math.ceil(Math.min(...ys) - 0.5 - EPSILON));
    const to = Math.min(height - 1, Math.floor(Math.max(...ys) - 0.5 + EPSILON));
    for (let row = from; row <= to; row++) {
      const center = row + 0.5;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        if (center < Math.min(ys[i], ys[next]) - EPSILON || center > Math.max(ys[i], ys[next]) + EPSILON)
          continue;
        const delta = ys[next] - ys[i];
        const at =
          Math.abs(delta) < EPSILON
            ? [xs[i], xs[next]]
            : [xs[i] + ((xs[next] - xs[i]) * (center - ys[i])) / delta];
        lo = Math.min(lo, ...at);
        hi = Math.max(hi, ...at);
      }
      expose(row, lo, hi, shade);
    }
  }

  for (const operation of operations) {
    for (const { power, points, scanPitch } of operation.runs) {
      const shade = Math.round((255 * Math.min(100, Math.max(0, power))) / 100);
      if (!shade) continue;
      for (let i = 2; i < points.length; i += 2) {
        const x = points[i - 2] * sx;
        const y = (cardHeight - points[i - 1]) * sy;
        const endX = points[i] * sx;
        const endY = (cardHeight - points[i + 1]) * sy;
        const vx = (endX - x) / sx;
        const vy = (endY - y) / sy;
        const length = Math.hypot(vx, vy);
        if (!scanPitch || !length || scanPitch * Math.min(sx, sy) < 0.9) {
          stroke(x, y, endX, endY, shade);
          continue;
        }
        const halfPitch = scanPitch / 2;
        strip(x, y, endX, endY, (-vy / length) * halfPitch * sx, (vx / length) * halfPitch * sy, shade);
      }
    }
  }
  return rgba;
}
