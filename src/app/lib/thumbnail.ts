/** Small SVG previews of a project for the recent projects list. */
import { multiply } from 'libopenlaser/geometry';
import { cardDimensions } from '../engraving/card';

import type { MachineProfile, Project } from 'libopenlaser/project';
import { escapeXml, hullBounds, objectToDisplay, pathsToSvgD, segmentCount } from './svg-paths';

/** Above this many segments, objects are drawn as outlines of their bounds to keep thumbnails small. */
const DETAIL_BUDGET = 4000;

export function projectThumbnail(
  project: Project,
  profile: Pick<MachineProfile, 'bedWidth' | 'bedHeight' | 'originCorner'>,
): string {
  const bed = { width: profile.bedWidth, height: profile.bedHeight, originCorner: profile.originCorner };
  const colors = new Map(project.layers.map((l) => [l.id, l.color]));
  const stroke = Math.max(bed.width, bed.height) / 120;
  let budget = DETAIL_BUDGET;
  const parts: string[] = [];
  for (const object of project.objects) {
    if (!object.visible) continue;
    const color = escapeXml(colors.get(object.layerId) ?? '#9BA1A6');
    const m = objectToDisplay(bed, object.transform);
    if (object.kind === 'vector' || object.kind === 'text') {
      const count = segmentCount(object.paths);
      if (count <= budget) {
        budget -= count;
        parts.push(
          `<path d="${pathsToSvgD(object.paths, m)}" fill="none" stroke="${color}" stroke-width="${stroke}"/>`,
        );
        continue;
      }
      const b = hullBounds(object.paths, m);
      if (b)
        parts.push(
          `<rect x="${b.minX}" y="${b.minY}" width="${b.maxX - b.minX}" height="${b.maxY - b.minY}" fill="none" stroke="${color}" stroke-width="${stroke}"/>`,
        );
    } else if (object.kind === 'image') {
      const corners = [
        { x: 0, y: 0 },
        { x: object.width, y: object.height },
      ];
      const b = hullBounds(
        [{ closed: false, start: corners[0], segments: [{ type: 'L', to: corners[1] }] }],
        m,
      );
      if (b)
        parts.push(
          `<rect x="${b.minX}" y="${b.minY}" width="${b.maxX - b.minX}" height="${b.maxY - b.minY}" fill="${color}" fill-opacity="0.5"/>`,
        );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bed.width} ${bed.height}"><rect width="${bed.width}" height="${bed.height}" fill="#16181B"/>${parts.join('')}</svg>`;
}

/** Render the actual artwork. Bitmap URLs are drawn as decoded assets so they work on local and
 * network projects and never depend on a nested resource loading inside an SVG image. */
export async function renderThumbnail(project: Project): Promise<Blob> {
  const { width, height } = cardDimensions(project);
  const bed = { width, height, originCorner: project.designCorner ?? 'bl' } as const;
  const canvas = document.createElement('canvas');
  const scale = 480 / Math.max(width, height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const layers = new Map(project.layers.map((layer) => [layer.id, layer]));
  const bitmaps = new Map<string, ImageBitmap>();
  try {
    for (const object of project.objects) {
      const layer = layers.get(object.layerId);
      if (!object.visible || layer?.visible === false) continue;
      const transform = objectToDisplay(bed, object.transform);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (object.kind === 'image') {
        const asset = project.assets[object.assetId];
        if (!asset) continue;
        let bitmap = bitmaps.get(asset.id);
        if (!bitmap) {
          try {
            bitmap = await createImageBitmap(asset.data);
          } catch {
            continue;
          }
          bitmaps.set(asset.id, bitmap);
        }
        ctx.transform(...multiply(transform, [1, 0, 0, -1, 0, object.height]));
        ctx.drawImage(bitmap, 0, 0, object.width, object.height);
      } else {
        const path = new Path2D(pathsToSvgD(object.paths, transform));
        ctx.strokeStyle = layer?.color ?? '#e7eaee';
        ctx.lineWidth = Math.max(width, height) / 180;
        if (object.kind === 'text' || layer?.mode === 'fill') {
          ctx.fillStyle = layer?.color ?? '#e7eaee';
          ctx.fill(path, 'evenodd');
        } else {
          ctx.stroke(path);
        }
      }
    }
  } finally {
    for (const bitmap of bitmaps.values()) bitmap.close();
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Thumbnail unavailable'))), 'image/png'),
  );
}
