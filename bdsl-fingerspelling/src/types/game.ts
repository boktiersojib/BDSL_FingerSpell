export type GameState =
  | "LANDING"
  | "HAND_SELECTION"
  | "CAMERA_SETUP"
  | "LEVEL_SELECT"
  | "PLAYING"
  | "LEVEL_COMPLETE";

export type HandPreference = "LEFT" | "RIGHT";

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface LandmarkData {
  /** Raw MediaPipe 21 landmarks in image-normalized coordinates [0..1] */
  rawLandmarks: Point3D[];
  /** Landmarks with X flipped (1 - x) when handPreference === 'LEFT' */
  canonicalLandmarks: Point3D[];
  /** 63-element wrist-relative, scale-invariant vector matching Python pipeline */
  normalizedFeatures: number[];
  /** Timestamp (ms) of the processed video frame */
  timestamp: number;
}

export interface BdslLetterMeta {
  classId: number;
  letter: string;
  romanized: string;
  category: "vowel" | "consonant";
  poseHint: string;
  svgPath: string;
  /** Finger extension profile [thumb, index, middle, ring, pinky] in [0..1] for SVG & heuristic fallback */
  fingerProfile: [number, number, number, number, number];
  /** Optional thumb-index pinch proximity [0..1] */
  pinch?: number;
  /** True when the BDSL49 dataset sign is performed with two hands */
  twoHanded?: boolean;
}

export interface BdslWord {
  word: string;
  meaning: string;
  pronunciation: string;
  letters: string[];
}

export interface Level {
  id: number;
  title: string;
  banglaTitle: string;
  subtitle: string;
  description: string;
  accentColor: "teal" | "terracotta";
  /** New Bangla letters introduced in this level */
  letters: string[];
  /** Cumulative letters unlocked up to this level */
  unlockedLetters: string[];
  words: BdslWord[];
}

export interface ClassifierPrediction {
  letter: string;
  classId: number;
  confidence: number;
}

export interface ClassifierResult {
  topPrediction: ClassifierPrediction | null;
  top3: ClassifierPrediction[];
  targetConfidence: number;
  mode: "tfjs" | "heuristic";
}

export interface LevelStats {
  levelId: number;
  score: number;
  elapsedSeconds: number;
  wordsCompleted: number;
  lettersMatched: number;
  lettersSkipped: number;
  accuracyPercent: number;
}
