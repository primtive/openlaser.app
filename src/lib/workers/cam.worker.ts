/// <reference lib="webworker" />
import { ditherPreview, type RasterSource } from 'libopenlaser/cam';
import { decodeImage } from 'libopenlaser/import';
import { prepareOperations } from '$app/engraving/operations';
import { previewPixels } from '$app/engraving/preview-pixels';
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
    const rgba = previewPixels(operations, width, height, sheet.width, sheet.height);
    sheet.getContext('2d')!.putImageData(new ImageData(rgba, sheet.width, sheet.height), 0, 0);
    if (data.type === 'thumbnail') {
      const scale = 480 / Math.max(sheet.width, sheet.height);
      const thumbnail = new OffscreenCanvas(
        Math.max(1, Math.round(sheet.width * scale)),
        Math.max(1, Math.round(sheet.height * scale)),
      );
      const ctx = thumbnail.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sheet, 0, 0, thumbnail.width, thumbnail.height);
      const result = await thumbnail.convertToBlob();
      self.postMessage({ id: data.id, ok: true, result } satisfies WorkerResponse);
      return;
    }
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
