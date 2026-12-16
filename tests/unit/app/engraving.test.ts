import { describe, expect, test } from 'vitest';
import { threeTone } from 'libopenlaser/cam';
import { clipSegment, prepareOperations } from '$app/engraving/operations';
import {
  layer,
  project,
  rectPath,
  vectorObject,
} from '../../../packages/libopenlaser/test/unit/cam/fixtures';
import reference from './three-tone.fixture.json';

describe('three-tone port', () => {
  test('matches Python engrave_dither on a grid with interior and edge pixels', () => {
    for (const { options, output } of reference.cases) {
      expect([
        ...threeTone(
          reference.source,
          reference.width,
          reference.height,
          options as Parameters<typeof threeTone>[3],
        ),
      ]).toEqual(output);
    }
  });
});

describe('card operations', () => {
  test('clips crossing segments while preserving direction', () => {
    expect(clipSegment(90, 10, -10, 10, 86, 54)).toEqual([86, 10, 0, 10]);
    expect(clipSegment(-5, -4, -2, -1, 86, 54)).toBeNull();
  });

  test('preserves layer type and order and clips only job output', () => {
    const layers = [layer({ id: 'f', mode: 'fill' }), layer({ id: 'l' })];
    const objects = layers.map((l) => vectorObject(l.id, l.id, [rectPath(-1, 10, 12, 10)]));
    const source = project(layers, objects);
    const result = prepareOperations(source, new Map());
    expect(result.operations.map((op) => op.kind)).toEqual(['fill', 'line']);
    expect(result.warnings).toContain('Objects outside the card are clipped.');
    expect(result.operations.every((op) => op.runs.every((run) => run.points.every((num) => num >= 0)))).toBe(
      true,
    );
    expect(source.objects).toEqual(objects);
  });
});
