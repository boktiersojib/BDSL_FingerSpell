import { BdslW60FeatureConfig, Point3D, TwoHandFrame } from "@/types/game";

const NUM_LANDMARKS = 21;
const COORDS_PER_HAND = 63; // 21 * 3
const TOTAL_POS_FEATURES = 126; // Left(63) + Right(63)
const TOTAL_FEATURES = 254; // Pos(126) + Vel(126) + HandMask(2)

interface HandednessCategory {
  categoryName?: string;
  displayName?: string;
  score?: number;
}

/**
 * Map raw MediaPipe HandLandmarker result (`landmarks` + `handednesses`) into
 * canonical `[left, right]` slots, matching `assign_two_hands()` in
 * `ml-pipeline/scripts/extract_bdslw60_landmarks.py`:
 *   - Highest-confidence detection claims its predicted slot first.
 *   - If two detections receive the same label, the lower-confidence one fills
 *     the remaining free slot rather than being dropped.
 */
export function assignTwoHandsFromResult(
  landmarksList: Point3D[][] | undefined,
  handednessesList: HandednessCategory[][] | undefined,
  timestamp: number,
  flipX = false
): TwoHandFrame {
  let left: Point3D[] | null = null;
  let right: Point3D[] | null = null;

  if (!landmarksList || landmarksList.length === 0) {
    return { left, right, timestamp };
  }

  const candidates: Array<{
    slot: 0 | 1;
    score: number;
    points: Point3D[];
  }> = [];

  for (let i = 0; i < landmarksList.length; i++) {
    const raw = landmarksList[i];
    if (!raw || raw.length !== NUM_LANDMARKS) continue;

    const cat = handednessesList?.[i]?.[0];
    const label = String(cat?.categoryName ?? cat?.displayName ?? "Right");
    const score = Number(cat?.score ?? 0.5);
    const slot: 0 | 1 = label.toLowerCase().startsWith("l") ? 0 : 1;

    const points: Point3D[] = raw.map((p) => ({
      x: flipX ? 1 - p.x : p.x,
      y: p.y,
      z: p.z,
    }));

    candidates.push({ slot, score, points });
  }

  candidates.sort((a, b) => b.score - a.score);

  for (const cand of candidates.slice(0, 2)) {
    const targetSlot: 0 | 1 =
      cand.slot === 0
        ? left === null
          ? 0
          : 1
        : right === null
          ? 1
          : 0;

    if (targetSlot === 0 && left === null) {
      left = cand.points;
    } else if (targetSlot === 1 && right === null) {
      right = cand.points;
    }
  }

  return { left, right, timestamp };
}

function packFrame(frame: TwoHandFrame): {
  coords: Float32Array;
  hasLeft: boolean;
  hasRight: boolean;
} {
  const coords = new Float32Array(TOTAL_POS_FEATURES);
  const hasLeft = frame.left !== null && frame.left.length === NUM_LANDMARKS;
  const hasRight = frame.right !== null && frame.right.length === NUM_LANDMARKS;

  if (hasLeft && frame.left) {
    for (let i = 0; i < NUM_LANDMARKS; i++) {
      const o = i * 3;
      coords[o] = frame.left[i].x;
      coords[o + 1] = frame.left[i].y;
      coords[o + 2] = frame.left[i].z;
    }
  }

  if (hasRight && frame.right) {
    for (let i = 0; i < NUM_LANDMARKS; i++) {
      const o = COORDS_PER_HAND + i * 3;
      coords[o] = frame.right[i].x;
      coords[o + 1] = frame.right[i].y;
      coords[o + 2] = frame.right[i].z;
    }
  }

  return { coords, hasLeft, hasRight };
}

/**
 * Linearly interpolate brief missing-hand dropouts (length <= maxGap) between
 * valid detections for a single hand slot.
 */
function interpolateShortGaps(
  coords: Float32Array,
  mask: Uint8Array,
  len: number,
  handIdx: 0 | 1,
  maxGap: number
): void {
  if (maxGap <= 0 || len < 3) return;

  const validIdx: number[] = [];
  for (let t = 0; t < len; t++) {
    if (mask[t * 2 + handIdx] === 1) validIdx.push(t);
  }
  if (validIdx.length < 2) return;

  const handOffset = handIdx * COORDS_PER_HAND;
  for (let i = 0; i < validIdx.length - 1; i++) {
    const a = validIdx[i];
    const b = validIdx[i + 1];
    const gap = b - a - 1;
    if (gap > 0 && gap <= maxGap) {
      const aBase = a * TOTAL_POS_FEATURES + handOffset;
      const bBase = b * TOTAL_POS_FEATURES + handOffset;
      for (let k = 1; k <= gap; k++) {
        const alpha = k / (gap + 1);
        const dstBase = (a + k) * TOTAL_POS_FEATURES + handOffset;
        for (let d = 0; d < COORDS_PER_HAND; d++) {
          coords[dstBase + d] =
            (1 - alpha) * coords[aBase + d] + alpha * coords[bBase + d];
        }
        mask[(a + k) * 2 + handIdx] = 1;
      }
    }
  }
}

/** Linear interpolation helper mirroring `np.interp`. */
function interp1D(x: number, xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1 || x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  const span = xs[hi] - xs[lo];
  if (span <= 1e-12) return ys[lo];
  const alpha = (x - xs[lo]) / span;
  return ys[lo] + alpha * (ys[hi] - ys[lo]);
}

/**
 * Resample variable-length packed sequence `(L, 126)` + mask `(L, 2)` to
 * uniform `(seqLen, 126)` + `(seqLen, 2)`, matching `resample_sequence()` in Python.
 */
function resampleSequence(
  srcCoords: Float32Array,
  srcMask: Uint8Array,
  srcLen: number,
  seqLen: number
): { coords: Float32Array; mask: Uint8Array } {
  const outCoords = new Float32Array(seqLen * TOTAL_POS_FEATURES);
  const outMask = new Uint8Array(seqLen * 2);

  if (srcLen === 0) return { coords: outCoords, mask: outMask };

  if (srcLen === seqLen) {
    outCoords.set(srcCoords);
    outMask.set(srcMask);
    return { coords: outCoords, mask: outMask };
  }

  if (srcLen === 1) {
    for (let t = 0; t < seqLen; t++) {
      outCoords.set(srcCoords, t * TOTAL_POS_FEATURES);
      outMask[t * 2] = srcMask[0];
      outMask[t * 2 + 1] = srcMask[1];
    }
    return { coords: outCoords, mask: outMask };
  }

  const srcXs = new Array<number>(srcLen);
  for (let i = 0; i < srcLen; i++) {
    srcXs[i] = i / (srcLen - 1);
  }

  for (let handIdx = 0; handIdx < 2; handIdx++) {
    const validPos: number[] = [];
    const vx: number[] = [];
    for (let i = 0; i < srcLen; i++) {
      if (srcMask[i * 2 + handIdx] === 1) {
        validPos.push(i);
        vx.push(srcXs[i]);
      }
    }
    if (validPos.length === 0) continue;

    const handOffset = handIdx * COORDS_PER_HAND;

    // Nearest-neighbor active mask
    const activeFlags = new Uint8Array(seqLen);
    for (let t = 0; t < seqLen; t++) {
      const dstX = t / (seqLen - 1);
      const nearest = Math.min(
        srcLen - 1,
        Math.max(0, Math.round(dstX * (srcLen - 1)))
      );
      if (srcMask[nearest * 2 + handIdx] === 1) {
        activeFlags[t] = 1;
        outMask[t * 2 + handIdx] = 1;
      }
    }

    if (validPos.length === 1) {
      const base = validPos[0] * TOTAL_POS_FEATURES + handOffset;
      for (let t = 0; t < seqLen; t++) {
        if (activeFlags[t] === 1) {
          const dst = t * TOTAL_POS_FEATURES + handOffset;
          for (let d = 0; d < COORDS_PER_HAND; d++) {
            outCoords[dst + d] = srcCoords[base + d];
          }
        }
      }
      continue;
    }

    const vy = new Array<number>(validPos.length);
    for (let d = 0; d < COORDS_PER_HAND; d++) {
      for (let k = 0; k < validPos.length; k++) {
        vy[k] = srcCoords[validPos[k] * TOTAL_POS_FEATURES + handOffset + d];
      }
      for (let t = 0; t < seqLen; t++) {
        if (activeFlags[t] === 1) {
          const dstX = t / (seqLen - 1);
          outCoords[t * TOTAL_POS_FEATURES + handOffset + d] = interp1D(
            dstX,
            vx,
            vy
          );
        }
      }
    }
  }

  return { coords: outCoords, mask: outMask };
}

/**
 * Trial-level centroid + max Euclidean distance normalization across BOTH hands
 * and ALL detected frames, preserving motion trajectory and inter-hand spacing.
 */
function normalizeTrialSequence(
  coords: Float32Array,
  mask: Uint8Array,
  seqLen: number,
  minScale: number
): void {
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;

  for (let t = 0; t < seqLen; t++) {
    for (let h = 0; h < 2; h++) {
      if (mask[t * 2 + h] !== 1) continue;
      const base = t * TOTAL_POS_FEATURES + h * COORDS_PER_HAND;
      for (let i = 0; i < NUM_LANDMARKS; i++) {
        const o = base + i * 3;
        sumX += coords[o];
        sumY += coords[o + 1];
        sumZ += coords[o + 2];
        count++;
      }
    }
  }

  if (count === 0) return;

  const cx = sumX / count;
  const cy = sumY / count;
  const cz = sumZ / count;

  let maxDist = Math.max(minScale, 1e-4);
  for (let t = 0; t < seqLen; t++) {
    for (let h = 0; h < 2; h++) {
      if (mask[t * 2 + h] !== 1) continue;
      const base = t * TOTAL_POS_FEATURES + h * COORDS_PER_HAND;
      for (let i = 0; i < NUM_LANDMARKS; i++) {
        const o = base + i * 3;
        const dx = coords[o] - cx;
        const dy = coords[o + 1] - cy;
        const dz = coords[o + 2] - cz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > maxDist) maxDist = d;
      }
    }
  }

  for (let t = 0; t < seqLen; t++) {
    for (let h = 0; h < 2; h++) {
      const base = t * TOTAL_POS_FEATURES + h * COORDS_PER_HAND;
      if (mask[t * 2 + h] !== 1) {
        coords.fill(0, base, base + COORDS_PER_HAND);
        continue;
      }
      for (let i = 0; i < NUM_LANDMARKS; i++) {
        const o = base + i * 3;
        coords[o] = (coords[o] - cx) / maxDist;
        coords[o + 1] = (coords[o + 1] - cy) / maxDist;
        coords[o + 2] = (coords[o + 2] - cz) / maxDist;
      }
    }
  }
}

/**
 * Build the flat Float32Array of shape `[seqLen, 254]` expected by
 * `/models/bdslw60/model.json`:
 *   - `[0..125]`   normalized positions `[Left(63), Right(63)]`
 *   - `[126..251]` masked frame-to-frame velocity deltas * `velocityScale`
 *   - `[252..253]` binary `hand_mask` flags `[left_present, right_present]`
 *
 * Returns `null` if fewer than `minValidRatio` of frames contain any hand.
 */
export function buildBdslW60Features(
  frames: TwoHandFrame[],
  config: BdslW60FeatureConfig,
  maxInterpGap = 3,
  minValidRatio = 0.15
): Float32Array | null {
  const seqLen = config.seqLen;
  const numFeatures = config.numFeatures;
  const velScale = config.normalization.velocityScale;
  const minScale = config.normalization.minScale ?? 1e-4;

  if (frames.length === 0) return null;

  const srcLen = frames.length;
  const rawCoords = new Float32Array(srcLen * TOTAL_POS_FEATURES);
  const rawMask = new Uint8Array(srcLen * 2);
  let validFrames = 0;

  for (let t = 0; t < srcLen; t++) {
    const packed = packFrame(frames[t]);
    rawCoords.set(packed.coords, t * TOTAL_POS_FEATURES);
    rawMask[t * 2] = packed.hasLeft ? 1 : 0;
    rawMask[t * 2 + 1] = packed.hasRight ? 1 : 0;
    if (packed.hasLeft || packed.hasRight) validFrames++;
  }

  if (validFrames / srcLen < minValidRatio) {
    return null;
  }

  // Smooth tiny flicker gaps per hand slot
  interpolateShortGaps(rawCoords, rawMask, srcLen, 0, maxInterpGap);
  interpolateShortGaps(rawCoords, rawMask, srcLen, 1, maxInterpGap);

  // Uniformly resample to `seqLen` (32) frames
  const { coords, mask } = resampleSequence(rawCoords, rawMask, srcLen, seqLen);

  // Trial-level centroid + max-distance normalization
  normalizeTrialSequence(coords, mask, seqLen, minScale);

  // Assemble `[pos(126), vel*velScale(126), mask(2)]`
  const features = new Float32Array(seqLen * numFeatures);
  const stride = numFeatures;

  for (let t = 0; t < seqLen; t++) {
    const fBase = t * stride;
    const cBase = t * TOTAL_POS_FEATURES;
    const hasL = mask[t * 2] === 1;
    const hasR = mask[t * 2 + 1] === 1;

    // Positions [0:126]
    if (hasL) {
      for (let d = 0; d < COORDS_PER_HAND; d++) {
        features[fBase + d] = coords[cBase + d];
      }
    }
    if (hasR) {
      for (let d = 0; d < COORDS_PER_HAND; d++) {
        features[fBase + COORDS_PER_HAND + d] =
          coords[cBase + COORDS_PER_HAND + d];
      }
    }

    // Masked velocity deltas [126:252]
    if (t > 0) {
      const prevBase = (t - 1) * TOTAL_POS_FEATURES;
      const prevL = mask[(t - 1) * 2] === 1;
      const prevR = mask[(t - 1) * 2 + 1] === 1;

      if (hasL && prevL) {
        for (let d = 0; d < COORDS_PER_HAND; d++) {
          features[fBase + TOTAL_POS_FEATURES + d] =
            (coords[cBase + d] - coords[prevBase + d]) * velScale;
        }
      }
      if (hasR && prevR) {
        for (let d = 0; d < COORDS_PER_HAND; d++) {
          features[fBase + TOTAL_POS_FEATURES + COORDS_PER_HAND + d] =
            (coords[cBase + COORDS_PER_HAND + d] -
              coords[prevBase + COORDS_PER_HAND + d]) *
            velScale;
        }
      }
    }

    // Binary hand mask flags [252:254]
    features[fBase + TOTAL_FEATURES - 2] = hasL ? 1 : 0;
    features[fBase + TOTAL_FEATURES - 1] = hasR ? 1 : 0;
  }

  return features;
}
