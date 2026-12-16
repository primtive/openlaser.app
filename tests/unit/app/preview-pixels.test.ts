import { expect, test } from 'vitest';
import { previewPixels } from '$app/engraving/preview-pixels';
import type { Operation } from '$app/engraving/operations';

const operation = (runs: Operation['runs'], kind: Operation['kind'] = 'fill'): Operation => ({
  layer: 'Test',
  kind,
  speed: 100,
  frequency: 30,
  runs,
});

test('fills the gaps between scan rows and maps absolute percentage to neutral gray', () => {
  const runs = Array.from({ length: 4 }, (_, i) => {
    const y = i + 0.5;
    return [
      { points: [0, y, 2, y], power: 20, scanPitch: 1 },
      { points: [2, y, 4, y], power: 80, scanPitch: 1 },
    ];
  }).flat();
  const pixels = previewPixels([operation(runs)], 4, 4, 15, 13);
  for (let y = 0; y < 13; y++) {
    expect([...pixels.subarray((15 * y + 3) * 4, (15 * y + 3) * 4 + 4)]).toEqual([51, 51, 51, 255]);
    expect([...pixels.subarray((15 * y + 10) * 4, (15 * y + 10) * 4 + 4)]).toEqual([204, 204, 204, 255]);
  }
});

test('preserves unmarked regions and resolves overlap to the greater power', () => {
  const pixels = previewPixels(
    [
      operation([{ points: [0, 0.5, 2, 0.5], power: 50, scanPitch: 1 }], 'image'),
      operation([{ points: [0, 0.5, 1, 0.5], power: 25, scanPitch: 1 }], 'image'),
    ],
    3,
    1,
    3,
    1,
  );
  expect([...pixels]).toEqual([128, 128, 128, 255, 128, 128, 128, 255, 0, 0, 0, 255]);
});
