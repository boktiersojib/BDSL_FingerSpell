/**
 * BDSL49 Avatar Pose Registry
 *
 * Loads pre-computed mean 21-point hand landmarks per BDSL49 class from
 * `public/models/bdsl/bdsl49_avatar_poses.json` (generated from
 * `ml-pipeline/bdsl49_landmarks.csv`). Provides a deterministic fallback
 * pose generator for any class missing a sample so the player never
 * renders blank.
 */

import classLabelsJson from "../../public/models/bdsl/class_labels.json";
import { Point3D } from "@/types/game";
import { normalizeBanglaLetter } from "@/data/bdslLevels";
import { sanitizeLandmarks } from "@/utils/landmarkNormalizer";

export interface AvatarPose {
  classId: number;
  letter: string;
  landmarks: Point3D[];
  sampleCount?: number;
  source: "csv" | "fallback";
}

const LABELS: { classId: number; letter: string }[] =
  (classLabelsJson as Array<{ classId: number; letter: string }>).map(
    (e) => ({ classId: e.classId, letter: e.letter })
  );

const CLASS_IDS = LABELS.map((e) => e.classId);

/**
 * Deterministic fallback pose generator. Creates a plausible open-hand
 * pose (fingers spread) for any class id without CSV data. Coordinates
 * are normalized around the wrist (0,0) in MediaPipe convention.
 */
function generateFallbackPose(classId: number, letter: string): AvatarPose {
  const seed = classId * 2654435761; // simple LCG-style seed
  const rand = () => {
    seed;
    // xorshift32
    let x = seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 0xffffffff;
  };

  const landmarks: Point3D[] = [];
  // Wrist at origin
  landmarks.push({ x: 0, y: 0, z: 0 });

  // Finger base angles spread around the wrist
  const fingerAngles = [
    -0.55, // thumb
    -0.15, // index base
    0.05, // middle base
    0.25, // ring base
    0.45, // pinky base
  ];

  let fIdx = 0;
  for (const baseAngle of fingerAngles) {
    const jitter = (rand() - 0.5) * 0.08;
    const angle = baseAngle + jitter + (classId % 3) * 0.02;
    const length = 0.75 + (rand() - 0.5) * 0.1;
    const prev = landmarks[landmarks.length - 1];

    // MCP
    const mcpX = prev.x + Math.cos(angle) * length * 0.35;
    const mcpY = prev.y + Math.sin(angle) * length * 0.35;
    landmarks.push({ x: mcpX, y: mcpY, z: jitter * 0.2 });
    fIdx++;

    // PIP
    const pipX = mcpX + Math.cos(angle) * length * 0.3;
    const pipY = mcpY + Math.sin(angle) * length * 0.3;
    landmarks.push({ x: pipX, y: pipY, z: jitter * 0.15 });
    fIdx++;

    // DIP
    const dipX = pipX + Math.cos(angle) * length * 0.25;
    const dipY = pipY + Math.sin(angle) * length * 0.25;
    landmarks.push({ x: dipX, y: dipY, z: jitter * 0.1 });
    fIdx++;

    // TIP
    const tipX = dipX + Math.cos(angle) * length * 0.15;
    const tipY = dipY + Math.sin(angle) * length * 0.15;
    landmarks.push({ x: tipX, y: tipY, z: jitter * 0.05 });
  }

  return {
    classId,
    letter,
    landmarks,
    source: "fallback",
  };
}

let POSE_CACHE: Map<number, AvatarPose> | null = null;
let POSES_LOADED = false;
let POSE_LOAD_ERROR: string | null = null;

/**
 * Load all poses from the public JSON. Falls back to deterministic
 * generated poses for any missing class. Never throws.
 */
export async function loadAvatarPoses(): Promise<Map<number, AvatarPose>> {
  if (POSE_CACHE) return POSE_CACHE;

  const map = new Map<number, AvatarPose>();

  try {
    const res = await fetch("/models/bdsl/bdsl49_avatar_poses.json", {
      cache: "no-store",
    });
    if (res.ok) {
      const data: Array<{
        classId: number;
        letter: string;
        landmarks: Array<{ x: number; y: number; z: number }>;
        sampleCount?: number;
      }> = await res.json();

      for (const entry of data) {
        map.set(entry.classId, {
          classId: entry.classId,
          letter: entry.letter,
          landmarks: sanitizeLandmarks(entry.landmarks.map((lm) => ({
            x: lm.x,
            y: lm.y,
            z: lm.z,
          }))),
          sampleCount: entry.sampleCount,
          source: "csv",
        });
      }
      POSES_LOADED = true;
    } else {
      POSE_LOAD_ERROR = `HTTP ${res.status}`;
    }
  } catch (err) {
    POSE_LOAD_ERROR = err instanceof Error ? err.message : String(err);
  }

  // Fill missing classes with fallback poses
  for (const classId of CLASS_IDS) {
    if (!map.has(classId)) {
      const label = LABELS.find((l) => l.classId === classId);
      map.set(classId, generateFallbackPose(classId, label?.letter ?? ""));
    }
  }

  POSE_CACHE = map;
  return map;
}

/**
 * Get a single pose by class id (async). Falls back if not loaded yet.
 */
export async function getAvatarPoseByClassId(
  classId: number
): Promise<AvatarPose | null> {
  const map = await loadAvatarPoses();
  return map.get(classId) ?? null;
}

/**
 * Get a single pose by Bangla letter (async). Normalizes the letter
 * before lookup. Falls back if not loaded yet.
 */
export async function getAvatarPoseByLetter(
  letter: string
): Promise<AvatarPose | null> {
  const normalized = normalizeBanglaLetter(letter);
  const entry = LABELS.find((l) => normalizeBanglaLetter(l.letter) === normalized);
  if (!entry) return null;
  return getAvatarPoseByClassId(entry.classId);
}

/**
 * Get all loaded poses (async).
 */
export async function getAllAvatarPoses(): Promise<AvatarPose[]> {
  const map = await loadAvatarPoses();
  return CLASS_IDS.map((cid) => map.get(cid)!).filter(Boolean);
}

/**
 * Check if the CSV-based poses loaded successfully (vs all fallbacks).
 */
export function avatarPosesLoadStatus(): {
  loaded: boolean;
  error: string | null;
} {
  return { loaded: POSES_LOADED, error: POSE_LOAD_ERROR };
}

/**
 * Synchronous snapshot of currently cached poses (may be empty until
 * loadAvatarPoses() resolves). Useful for initial render.
 */
export function getCachedAvatarPose(classId: number): AvatarPose | null {
  return POSE_CACHE?.get(classId) ?? null;
}
