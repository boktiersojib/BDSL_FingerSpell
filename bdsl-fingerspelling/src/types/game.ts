export type GameState =
  | "LANDING"
  | "HAND_SELECTION"
  | "CAMERA_SETUP"
  | "LEVEL_SELECT"
  | "PLAYING"
  | "LEVEL_COMPLETE"
  | "WORD_RECOGNITION";

export type HandPreference = "LEFT" | "RIGHT";

export type LevelMode = "letter" | "word" | "sprint" | "mixed" | "sentence";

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

export interface BdslSentence {
  id: string;
  bangla: string;
  transliteration: string;
  english: string;
  sequence: string[];
  demoFast?: boolean;
  note?: string;
}

export interface Level {
  id: number;
  title: string;
  banglaTitle: string;
  subtitle: string;
  description: string;
  accentColor: "teal" | "terracotta";
  /** New Bangla letters introduced or drilled in this level */
  letters: string[];
  /** Cumulative letters unlocked up to this level */
  unlockedLetters: string[];
  words: BdslWord[];
  /** Optional specialized mode metadata for Levels 5-9 */
  mode?: LevelMode;
  /** Custom Hold-to-Confirm duration in ms (defaults to 1000ms) */
  holdDurationMs?: number;
  /** Guided fingerspelling sentences for sentence mode (Level 9) */
  sentences?: BdslSentence[];
  /** Non-blocking note if any candidate token was filtered by class_labels.json validation */
  validationNote?: string;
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
  sentencesCompleted?: number;
  maxStreak?: number;
}

export interface BdslW60ClassEntry {
  index: number;
  wordLabel: string;
  bangla: string;
  romanized: string;
  english: string;
}

export interface BdslW60FeatureConfig {
  modelName: string;
  numClasses: number;
  seqLen: number;
  numFeatures: number;
  inputShape: [number, number];
  handOrder: ["left", "right"];
  landmarksPerHand: number;
  coordsPerLandmark: number;
  normalization: {
    method: string;
    minScale: number;
    absentHandValue: number;
    velocityScale: number;
    velocityZeroWhenAdjacentMissing: boolean;
  };
}

export interface TwoHandFrame {
  /** Raw MediaPipe left-hand 21 landmarks (image-normalized [0..1]) or null if absent */
  left: Point3D[] | null;
  /** Raw MediaPipe right-hand 21 landmarks (image-normalized [0..1]) or null if absent */
  right: Point3D[] | null;
  /** Timestamp (ms) of the processed video frame */
  timestamp: number;
}

export interface WordPrediction {
  entry: BdslW60ClassEntry;
  confidence: number;
}

export interface WordClassifierResult {
  topPrediction: WordPrediction | null;
  top5: WordPrediction[];
  targetConfidence: number;
  isReady: boolean;
}
