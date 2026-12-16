const kernels = {
  stucki: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2],
    [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]],
  'floyd-steinberg': [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]],
};

/** Matches engrave_dither.py on a grayscale grid. Values encode exposure, with zero meaning off. */
export function threeTone(source: ArrayLike<number>, width: number, height: number,
  options: { mid?: number; midTone?: number; method?: keyof typeof kernels; polarity?: 'black-off' | 'white-off' } = {},
): Uint8Array {
  const { mid = 128, method = 'stucki', polarity = 'black-off' } = options;
  const midpoint = options.midTone ?? (polarity === 'black-off' ? mid : 255 - mid);
  if (!Number.isInteger(mid) || mid < 1 || mid > 254 || !(midpoint > 0 && midpoint < 255))
    throw new RangeError('Invalid intermediate tone');
  const codes = polarity === 'black-off' ? [0, mid, 255] : [255, mid, 0];
  const kernel = kernels[method];
  const output = new Uint8Array(source.length);
  const errors = Array.from({ length: 3 }, () => new Float64Array(width));
  for (let y = 0; y < height; y++) {
    const direction = y % 2 === 0 ? 1 : -1;
    for (let col = 0; col < width; col++) {
      const x = direction === 1 ? col : width - 1 - col;
      const i = y * width + x;
      const value = source[i] + errors[0][x];
      const index = value < midpoint / 2 ? 0 : value < (midpoint + 255) / 2 ? 1 : 2;
      output[i] = codes[index];
      const error = value - [0, midpoint, 255][index];
      if (!error) continue;
      let total = 0;
      for (const [dx, dy, weight] of kernel) {
        const next = x + dx * direction;
        if (next >= 0 && next < width && y + dy < height) total += weight;
      }
      if (!total) continue;
      const share = error / total;
      for (const [dx, dy, weight] of kernel) {
        const next = x + dx * direction;
        if (next >= 0 && next < width && y + dy < height) errors[dy][next] += share * weight;
      }
    }
    const used = errors.shift()!;
    used.fill(0);
    errors.push(used);
  }
  return output;
}
