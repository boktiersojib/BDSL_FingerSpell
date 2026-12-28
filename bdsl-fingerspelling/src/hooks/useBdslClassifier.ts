"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";
import { ALL_BDSL_LETTERS, normalizeBanglaLetter } from "@/data/bdslLevels";
import {
  ClassifierPrediction,
  ClassifierResult,
  LandmarkData,
} from "@/types/game";
import { extractFingerGeometry } from "@/utils/landmarkNormalizer";

interface ClassLabelEntry {
  index: number;
  classId: number;
  letter: string;
  romanized: string;
}

const MODEL_URL = "/models/bdsl/model.json";
const LABELS_URL = "/models/bdsl/class_labels.json";

/**
 * Loads the locally-exported BDSL49 TF.js LayersModel (`/models/bdsl/model.json`)
 * and `class_labels.json`. If the trained model hasn't been exported yet, falls back
 * gracefully to a local landmark-geometry heuristic classifier across all 37 letters
 * so every UI workflow can still be tested end-to-end.
 */
export function useBdslClassifier() {
  const modelRef = useRef<tf.LayersModel | null>(null);
  const labelsRef = useRef<ClassLabelEntry[]>([]);

  const [modelMode, setModelMode] = useState<"tfjs" | "heuristic">("heuristic");
  const [isReady, setIsReady] = useState(false);
  /** Debug toggle to mirror canonical X-coordinates before inference without retraining */
  const [debugFlipX, setDebugFlipX] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadModel() {
      try {
        const labelResp = await fetch(LABELS_URL, { cache: "no-store" });
        if (!labelResp.ok) {
          throw new Error(`class_labels.json failed to load (${labelResp.status})`);
        }
        const labels = (await labelResp.json()) as ClassLabelEntry[];

        const model = await tf.loadLayersModel(MODEL_URL);
        if (cancelled) {
          model.dispose();
          return;
        }

        // Warm up WebGL/CPU backend once
        const warmup = tf.zeros([1, 63]);
        const out = model.predict(warmup) as tf.Tensor;
        out.dispose();
        warmup.dispose();

        modelRef.current = model;
        labelsRef.current = labels.map((item) => ({
          ...item,
          letter: normalizeBanglaLetter(item.letter),
        }));
        setModelMode("tfjs");
        setIsReady(true);
      } catch (err) {
        console.error("TF.js model load failed:", err);
        if (!cancelled) {
          labelsRef.current = ALL_BDSL_LETTERS.map((meta, index) => ({
            index,
            classId: meta.classId,
            letter: meta.letter,
            romanized: meta.romanized,
          }));
          setModelMode("heuristic");
          setIsReady(true);
        }
      }
    }

    loadModel();

    return () => {
      cancelled = true;
      if (modelRef.current) {
        modelRef.current.dispose();
        modelRef.current = null;
      }
    };
  }, []);

  const classify = useCallback(
    (
      landmarkData: LandmarkData | null,
      targetLetter: string
    ): ClassifierResult => {
      const normalizedTarget = normalizeBanglaLetter(targetLetter);

      if (!landmarkData) {
        return {
          topPrediction: null,
          top3: [],
          targetConfidence: 0,
          mode: modelMode,
        };
      }

      // Path A: Trained TF.js model inference (100% local in browser)
      if (modelRef.current && labelsRef.current.length > 0 && modelMode === "tfjs") {
        const features = debugFlipX
          ? landmarkData.normalizedFeatures.map((v, idx) =>
              idx % 3 === 0 ? -v : v
            )
          : landmarkData.normalizedFeatures;

        const probs = tf.tidy(() => {
          const input = tf.tensor2d([features], [1, 63]);
          const prediction = modelRef.current!.predict(input) as tf.Tensor;
          return Array.from(prediction.dataSync());
        });

        const predictions: ClassifierPrediction[] = labelsRef.current.map(
          (entry, idx) => ({
            letter: entry.letter,
            classId: entry.classId,
            confidence: probs[idx] ?? 0,
          })
        );

        predictions.sort((a, b) => b.confidence - a.confidence);
        const targetMatch = predictions.find(
          (p) => p.letter === normalizedTarget
        );

        return {
          topPrediction: predictions[0] ?? null,
          top3: predictions.slice(0, 3),
          targetConfidence: targetMatch?.confidence ?? 0,
          mode: "tfjs",
        };
      }

      // Path B: Landmark-geometry heuristic fallback (until TF.js model is trained)
      const landmarksForHeuristic = debugFlipX
        ? landmarkData.canonicalLandmarks.map((lm) => ({
            x: 1 - lm.x,
            y: lm.y,
            z: lm.z,
          }))
        : landmarkData.canonicalLandmarks;

      const { extensions, pinch } = extractFingerGeometry(
        landmarksForHeuristic
      );

      const scored: ClassifierPrediction[] = ALL_BDSL_LETTERS.map((meta) => {
        let sqErr = 0;
        for (let i = 0; i < 5; i++) {
          const diff = extensions[i] - meta.fingerProfile[i];
          sqErr += diff * diff;
        }
        if (meta.pinch !== undefined) {
          const pDiff = pinch - meta.pinch;
          sqErr += pDiff * pDiff * 1.4;
        }
        const rms = Math.sqrt(sqErr / (meta.pinch !== undefined ? 6 : 5));
        const similarity = Math.max(0, Math.min(1, 1 - rms * 1.35));
        return {
          letter: meta.letter,
          classId: meta.classId,
          confidence: similarity,
        };
      });

      scored.sort((a, b) => b.confidence - a.confidence);
      const targetMatch = scored.find((p) => p.letter === normalizedTarget);

      return {
        topPrediction: scored[0] ?? null,
        top3: scored.slice(0, 3),
        targetConfidence: targetMatch?.confidence ?? 0,
        mode: "heuristic",
      };
    },
    [debugFlipX, modelMode]
  );

  return {
    classify,
    modelMode,
    isReady,
    debugFlipX,
    setDebugFlipX,
  };
}