import type { Particles } from "./particles";

export type Light = { x: number; y: number; r: number; color: [number, number, number]; a: number };

/** Per-frame context handed to every drawing routine. */
export interface FX {
  /** Seconds since the scene started. */
  t: number;
  dt: number;
  /** 0 = full daylight, 1 = deep night. */
  night: number;
  /** 0 = low, 1 = high. */
  quality: 0 | 1;
  particles: Particles;
  /** Run `fn` about every `seconds` (jittered), keyed so each emitter keeps its own clock. */
  every(key: string, seconds: number, fn: () => void): void;
  /** Register a glow to be added after the night tint. */
  light(x: number, y: number, r: number, color: [number, number, number], a: number): void;
}
