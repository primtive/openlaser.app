import type { ImageSettings, Layer, Project } from 'libopenlaser/project';
import type { Operation } from '$app/engraving/operations';

export interface CompileRequest {
  type: 'compile';
  id: number;
  project: Project;
}
export interface ThumbnailRequest {
  type: 'thumbnail';
  id: number;
  project: Project;
}
export interface CompileResult {
  operations: Operation[];
  warnings: string[];
  png: Blob;
}
export interface DitherRequest {
  type: 'dither';
  id: number;
  assetId: string;
  blob: Blob;
  settings: ImageSettings;
  layer: Pick<Layer, 'power' | 'minPower'>;
  widthMm: number;
  heightMm: number;
}
export interface DitherResult {
  width: number;
  height: number;
  burn: Uint8ClampedArray;
}
export type WorkerRequest = CompileRequest | DitherRequest | ThumbnailRequest;
export type WorkerResponse =
  | { id: number; ok: true; result: CompileResult | DitherResult | Blob }
  | { id: number; ok: false; error: string };
