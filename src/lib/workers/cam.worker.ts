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
      const result = ditherPreview(await decodeImage(data.blob), data.settings, data.layer, data.widthMm, data.heightMm);
      self.postMessage({ id: data.id, ok: true, result } satisfies WorkerResponse, [result.burn.buffer]);
      return;
    }
    const { project } = data;
    const sources = new Map<string, RasterSource>();
    const ids = new Set(project.objects.flatMap((o) => o.kind === 'image' && o.visible ? [o.assetId] : []));
    for (const id of ids) {
      const asset = project.assets[id];
      if (asset) sources.set(id, await decodeImage(asset.data));
    }
    const { operations, warnings } = prepareOperations(project, sources);
    const { width, height, dpi } = cardDimensions(project);
    const sheet = new OffscreenCanvas(Math.round(width * dpi / 25.4), Math.round(height * dpi / 25.4));
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    const sx = sheet.width / width, sy = sheet.height / height;
    for (const operation of operations) {
      for (const { power, points } of operation.runs) {
        const shade = operation.kind === 'image' ? Math.round(96 + Math.min(100, power) * 1.59) : 220;
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
        ctx.beginPath();
        ctx.moveTo(points[0] * sx, (height - points[1]) * sy);
        for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i] * sx, (height - points[i+1]) * sy);
        ctx.stroke();
      }
    }
    const png = await sheet.convertToBlob();
    self.postMessage({ id: data.id, ok: true, result: { operations, warnings, png } } satisfies WorkerResponse);
  } catch (error) {
    self.postMessage({ id: data.id, ok: false, error: String(error) } satisfies WorkerResponse);
  }
};
