import { Point3D } from "@/types/game";

interface WristSample {
  x: number;
  t: number;
}

/**
 * Detects a deliberate horizontal hand-wave gesture (rapid left-to-right-to-left
 * or right-to-left-to-right wrist oscillation) to reset/repeat the current letter.
 */
export class HorizontalWaveDetector {
  private samples: WristSample[] = [];
  private lastTriggeredAt = 0;

  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly minAmplitude: number;
  private readonly minVelocity: number;

  constructor(options?: {
    windowMs?: number;
    cooldownMs?: number;
    minAmplitude?: number;
    minVelocity?: number;
  }) {
    this.windowMs = options?.windowMs ?? 900;
    this.cooldownMs = options?.cooldownMs ?? 1800;
    this.minAmplitude = options?.minAmplitude ?? 0.14;
    this.minVelocity = options?.minVelocity ?? 0.45;
  }

  public reset(): void {
    this.samples = [];
  }

  /**
   * Feed the latest 21 landmarks and timestamp (ms).
   * Returns true once when a horizontal wave gesture is detected.
   */
  public update(landmarks: Point3D[] | null, timestamp: number): boolean {
    if (!landmarks || landmarks.length < 1) {
      return false;
    }

    if (timestamp - this.lastTriggeredAt < this.cooldownMs) {
      return false;
    }

    const wristX = landmarks[0].x;
    this.samples.push({ x: wristX, t: timestamp });

    const cutoff = timestamp - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].t < cutoff) {
      this.samples.shift();
    }

    if (this.samples.length < 6) {
      return false;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let directionChanges = 0;
    let lastDir = 0;
    let maxInstantVel = 0;

    for (let i = 1; i < this.samples.length; i++) {
      const prev = this.samples[i - 1];
      const curr = this.samples[i];
      minX = Math.min(minX, prev.x, curr.x);
      maxX = Math.max(maxX, prev.x, curr.x);

      const dx = curr.x - prev.x;
      const dt = Math.max(1, curr.t - prev.t) / 1000;
      const vel = Math.abs(dx) / dt;
      if (vel > maxInstantVel) {
        maxInstantVel = vel;
      }

      if (Math.abs(dx) > 0.015) {
        const dir = dx > 0 ? 1 : -1;
        if (lastDir !== 0 && dir !== lastDir) {
          directionChanges += 1;
        }
        lastDir = dir;
      }
    }

    const amplitude = maxX - minX;
    if (
      amplitude >= this.minAmplitude &&
      maxInstantVel >= this.minVelocity &&
      directionChanges >= 2
    ) {
      this.lastTriggeredAt = timestamp;
      this.samples = [];
      return true;
    }

    return false;
  }
}
