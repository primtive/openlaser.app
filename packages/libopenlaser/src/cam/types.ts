import type { Id } from '../project/types';
export type { Rect } from '../geometry/types';

/** ImageData-compatible RGBA buffer. Works in workers and in Node tests. */
export interface RasterSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/**
 * One continuous burn run. The emitter travels (G0) to the first point, then burns each segment.
 * `power` is a percent (0–100) per segment, or one value for the whole run. A segment with power 0
 * is a laser-off G1 move (overscan, short gaps).
 */
export interface ToolpathRun {
  /** Interleaved x,y in bed mm: x0,y0,x1,y1,… */
  points: number[];
  power: number | number[];
  /** Scan track spacing in mm, for preview coverage. */
  scanPitch?: number;
}

export interface Toolpath {
  layerId: Id;
  /** mm/min */
  feed: number;
  runs: ToolpathRun[];
  airAssist: boolean;
  /** 'dynamic' = M4 (default). 'constant' = M3: framing with power, and profiles set to constant power (CO₂). */
  laserMode?: 'dynamic' | 'constant';
  /** Which of the machine's lasers burns it; null on one-laser machines. */
  sourceId?: Id | null;
  /** G-code sent with the laser off before this toolpath, e.g. switching to another laser source. */
  prelude?: string[];
}

export type CamWarningCode =
  | 'out-of-bounds'
  | 'speed-exceeds-max'
  | 'rotated-image'
  | 'empty-job'
  | 'missing-asset'
  | 'open-path-fill'
  | 'text-not-ready'
  | 'text-missing-glyphs'
  | 'line-as-raster';

export interface CamWarning {
  code: CamWarningCode;
  message: string;
  /** Blocking warnings must be confirmed by the user before a job starts. */
  blocking: boolean;
  layerId?: Id;
  objectId?: Id;
}
