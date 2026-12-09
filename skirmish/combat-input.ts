import type { Point } from './maps.ts';

export const CAST_RECOVERY = 0.15;
export const CAST_BUFFER = 0.25;

export function pointOnGround(
  projectedX: number,
  projectedY: number,
  eye: Point & { z: number },
  sine: number,
  cosine: number,
  pitch: number,
): Point | null {
  const down = Math.sin(pitch) - projectedY * Math.cos(pitch);
  if (down <= 0.005) return null;
  const front = (eye.z * (Math.cos(pitch) + projectedY * Math.sin(pitch))) / down;
  const sideways = (eye.z * projectedX) / down;
  return {
    x: eye.x + front * sine + sideways * cosine,
    y: eye.y - front * cosine + sideways * sine,
  };
}
