import {
  DEFAULT_IMAGE_SETTINGS,
  layerJobObjects,
  layerToolpath,
  objectBounds,
  outputLayers,
  type RasterSource,
} from 'libopenlaser/cam';
import type { Project } from 'libopenlaser/project';
import type { Vec2 } from 'libopenlaser/geometry';
import { cardDimensions } from './card';

export type Run = { points: number[]; power: number; scanPitch?: number };
export type Operation = {
  layer: string;
  kind: 'line' | 'fill' | 'image';
  speed: number;
  frequency: number;
  runs: Run[];
};

export function clipSegment(x: number, y: number, x2: number, y2: number, width: number, height: number) {
  const dx = x2 - x,
    dy = y2 - y;
  let lo = 0,
    hi = 1;
  for (const [p, q] of [
    [-dx, x],
    [dx, width - x],
    [-dy, y],
    [dy, height - y],
  ]) {
    if (!p) {
      if (q < 0) return null;
    } else if (p < 0) lo = Math.max(lo, q / p);
    else hi = Math.min(hi, q / p);
  }
  if (lo >= hi || (!dx && !dy)) return null;
  const clamped = (v: number, size: number) => Math.min(size, Math.max(0, v));
  return [
    clamped(x + dx * lo, width),
    clamped(y + dy * lo, height),
    clamped(x + dx * hi, width),
    clamped(y + dy * hi, height),
  ];
}

export function prepareOperations(project: Project, assets: Map<string, RasterSource>) {
  const { width, height, frequency, dpi } = cardDimensions(project);
  const corner = project.designCorner ?? 'bl';
  const operations: Operation[] = [];
  const warnings = new Set<string>();
  let position: Vec2 = { x: 0, y: 0 };
  for (const layer of outputLayers(project)) {
    const objects = layerJobObjects(project, layer);
    if (
      objects.some((item) => {
        const b = objectBounds(item);
        return b && (b.minX < 0 || b.minY < 0 || b.maxX > width || b.maxY > height);
      })
    )
      warnings.add('Objects outside the card are clipped.');
    if (objects.some((o) => (o.kind === 'image') !== (layer.mode === 'image')))
      warnings.add(`Incompatible objects on “${layer.name}” are skipped.`);
    const effectiveLayer =
      layer.mode === 'image'
        ? { ...layer, image: { ...DEFAULT_IMAGE_SETTINGS, ...layer.image, dpi } }
        : layer;
    const { toolpath, warnings: layerWarnings } = layerToolpath(effectiveLayer, objects, {
      assets,
      tolerance: 0.01,
      optimizeOrder: project.jobSettings.optimizeOrder,
      position,
    });
    for (const warning of layerWarnings) warnings.add(warning.message);
    if (!toolpath) continue;
    const runs: Run[] = [];
    for (const run of toolpath.runs) {
      let previous: Run | null = null;
      for (let i = 0; i + 3 < run.points.length; i += 2) {
        const power = typeof run.power === 'number' ? run.power : run.power[i / 2];
        if (!(power > 0)) {
          previous = null;
          continue;
        }
        const [x, y, x2, y2] = run.points.slice(i, i + 4);
        const points = clipSegment(x, y, x2, y2, width, height);
        if (!points) {
          previous = null;
          continue;
        }
        for (let j = 0; j < 4; j += 2) {
          if (corner.endsWith('r')) points[j] = width - points[j];
          if (corner.startsWith('t')) points[j + 1] = height - points[j + 1];
        }
        if (
          previous &&
          previous.points.length < 99_998 &&
          power === previous.power &&
          previous.points.at(-2) === points[0] &&
          previous.points.at(-1) === points[1]
        ) {
          previous.points.push(points[2], points[3]);
        } else {
          previous =
            run.scanPitch === undefined ? { power, points } : { power, points, scanPitch: run.scanPitch };
          runs.push(previous);
        }
        position = { x: x2, y: y2 };
      }
    }
    if (runs.length)
      operations.push({
        layer: layer.name,
        kind: layer.mode,
        speed: toolpath.feed / 60,
        frequency,
        runs,
      });
  }
  return { operations, warnings: [...warnings] };
}
