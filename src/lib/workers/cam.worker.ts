/// <reference lib="webworker" />
import { ditherPreview, type RasterSource } from 'libopenlaser/cam';
import { decodeImage } from 'libopenlaser/import';
import { prepareOperations } from '$app/engraving/operations';
import { cardDimensions } from '$app/engraving/card';
import type { WorkerRequest, WorkerResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'dither') {
      const result = ditherPreview(
        await decodeImage(data.blob),
        data.settings,
        data.layer,
        data.widthMm,
        data.heightMm,
      );
      self.postMessage({ id: data.id, ok: true, result } satisfies WorkerResponse, [result.burn.buffer]);
      return;
    }
    const { project } = data;
    const sources = new Map<string, RasterSource>();
    const ids = new Set(project.objects.flatMap((o) => (o.kind === 'image' && o.visible ? [o.assetId] : [])));
    for (const id of ids) {
      const asset = project.assets[id];
      if (asset) sources.set(id, await decodeImage(asset.data));
    }
    const { operations, warnings } = prepareOperations(project, sources);
    const { width, height, dpi } = cardDimensions(project);
    const sheet = new OffscreenCanvas(Math.round((width * dpi) / 25.4), Math.round((height * dpi) / 25.4));
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    const sx = sheet.width / width,
      sy = sheet.height / height;
    const pixels = ctx.getImageData(0, 0, sheet.width, sheet.height);
    function expose(x: number, y: number, shade: number) {
      if (x < 0 || y < 0 || x >= sheet.width || y >= sheet.height) return;
      const i = (y * sheet.width + x) * 4;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = Math.max(shade, pixels.data[i]);
    }
    function span(from: number, to: number, apply: (index: number) => void) {
      const low = Math.ceil(Math.min(from, to) - 0.5);
      const high = Math.ceil(Math.max(from, to) - 0.5);
      if (low === high) apply(Math.floor((from + to) / 2));
      for (let i = low; i < high; i++) apply(i);
    }
    for (const operation of operations) {
      for (const { power, points } of operation.runs) {
        const shade = Math.round(255 * Math.min(1, power / (operation.maxPower || power)));
        for (let i = 2; i < points.length; i += 2) {
          const x = points[i - 2] * sx,
            y = (height - points[i - 1]) * sy;
          const endX = points[i] * sx,
            endY = (height - points[i + 1]) * sy;
          if (y === endY)
            span(x, endX, (col) => expose(col, Math.min(sheet.height - 1, Math.floor(y)), shade));
          else if (x === endX)
            span(y, endY, (row) => expose(Math.min(sheet.width - 1, Math.floor(x)), row, shade));
          else {
            const samples = Math.ceil(Math.max(Math.abs(endX - x), Math.abs(endY - y)));
            for (let step = 0; step <= samples; step++) {
              expose(
                Math.min(sheet.width - 1, Math.floor(x + ((endX - x) * step) / samples)),
                Math.min(sheet.height - 1, Math.floor(y + ((endY - y) * step) / samples)),
                shade,
              );
            }
          }
        }
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const png = await sheet.convertToBlob();
    self.postMessage({
      id: data.id,
      ok: true,
      result: { operations, warnings, png },
    } satisfies WorkerResponse);
  } catch (error) {
    self.postMessage({ id: data.id, ok: false, error: String(error) } satisfies WorkerResponse);
  }
};
