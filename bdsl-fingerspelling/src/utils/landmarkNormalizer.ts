import { HandPreference, Point3D } from "@/types/game";

/**
 * Flip raw MediaPipe X coordinates (1 - x) when the user selects their LEFT hand,
 * converting left-hand sensor geometry into canonical right-hand space so a single
 * trained BDSL49 model works identically for both hands.
 */
export function canonicalizeLandmarks(
  landmarks: Point3D[],
  handPreference: HandPreference
): Point3D[] {
  if (handPreference === "RIGHT") {
    return landmarks;
  }
  return landmarks.map((lm) => ({
    x: 1 - lm.x,
    y: lm.y,
    z: lm.z,
  }));
}

/**
 * Replace non-finite coordinates (NaN / +/-Infinity) with 0 so degenerate
 * landmark samples never poison downstream normalization or rendering.
 */
export function sanitizeLandmark(lm: Point3D): Point3D {
  const finite = (v: number) => (Number.isFinite(v) ? v : 0);
  return { x: finite(lm.x), y: finite(lm.y), z: finite(lm.z) };
}

/**
 * Sanitize every landmark in a 21-point array. Non-conforming lengths are
 * returned unchanged (callers validate length separately).
 */
export function sanitizeLandmarks(landmarks: Point3D[]): Point3D[] {
  return landmarks.map(sanitizeLandmark);
}

/**
 * Wrist-relative and scale-invariant 3D landmark normalization.
 * Mathematically identical to `normalize_landmarks()` in
 * `ml-pipeline/extract_bdsl49_landmarks.py`:
 *   1. Subtract wrist landmark[0] from all 21 points.
 *   2. Scale by the maximum 3D Euclidean distance from the wrist (min 1e-6).
 *   3. Flatten into a 63-element feature vector [x0, y0, z0, ..., x20, y20, z20].
 */
export function normalizeLandmarks(landmarks: Point3D[]): number[] {
  if (landmarks.length !== 21) {
    return new Array(63).fill(0);
  }

  const wrist = landmarks[0];
  let maxDist = 1e-6;
  const shifted: Point3D[] = new Array(21);

  for (let i = 0; i < 21; i++) {
    const dx = landmarks[i].x - wrist.x;
    const dy = landmarks[i].y - wrist.y;
    const dz = landmarks[i].z - wrist.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > maxDist) {
      maxDist = dist;
    }
    shifted[i] = { x: dx, y: dy, z: dz };
  }

  const features = new Array<number>(63);
  for (let i = 0; i < 21; i++) {
    const offset = i * 3;
    features[offset] = shifted[i].x / maxDist;
    features[offset + 1] = shifted[i].y / maxDist;
    features[offset + 2] = shifted[i].z / maxDist;
  }

  return features;
}

function dist3D(a: Point3D, b: Point3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Compute per-finger extension ratios [thumb, index, middle, ring, pinky] in [0..1]
 * and thumb-index pinch closeness in [0..1] from 21 canonical landmarks.
 * Used by the zero-dependency demo fallback when the TF.js model is not yet trained.
 */
export function extractFingerGeometry(landmarks: Point3D[]): {
  extensions: [number, number, number, number, number];
  pinch: number;
} {
  const wrist = landmarks[0];
  const palmScale = Math.max(1e-4, dist3D(wrist, landmarks[9]));

  const thumbRatio =
    (dist3D(landmarks[4], landmarks[17]) - dist3D(landmarks[2], landmarks[17])) /
    (palmScale * 0.85);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));

  const fingerRatio = (mcpIdx: number, pipIdx: number, tipIdx: number) => {
    const tipDist = dist3D(wrist, landmarks[tipIdx]);
    const pipDist = dist3D(wrist, landmarks[pipIdx]);
    const mcpDist = dist3D(wrist, landmarks[mcpIdx]);
    const raw = (tipDist - mcpDist * 0.85) / Math.max(1e-4, pipDist * 0.95);
    return clamp((raw - 0.15) / 0.85);
  };

  const thumb = clamp(thumbRatio + 0.35);
  const index = fingerRatio(5, 6, 8);
  const middle = fingerRatio(9, 10, 12);
  const ring = fingerRatio(13, 14, 16);
  const pinky = fingerRatio(17, 18, 20);

  const pinchDist = dist3D(landmarks[4], landmarks[8]) / palmScale;
  const pinch = clamp(1 - (pinchDist - 0.18) / 0.65);

  return {
    extensions: [thumb, index, middle, ring, pinky],
    pinch,
  };
}
