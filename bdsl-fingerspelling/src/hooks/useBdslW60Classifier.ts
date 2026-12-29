"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";
import {
  BdslW60ClassEntry,
  BdslW60FeatureConfig,
  TwoHandFrame,
  WordClassifierResult,
  WordPrediction,
} from "@/types/game";
import { buildBdslW60Features } from "@/utils/bdslw60Preprocessor";

const MODEL_URL = "/models/bdslw60/model.json";
const LABELS_URL = "/models/bdslw60/class_labels.json";
const CONFIG_URL = "/models/bdslw60/feature_config.json";

/**
 * Loads the trained BdSLW-60 1D-CNN + BiGRU TensorFlow.js model alongside
 * `class_labels.json` and `feature_config.json`, running 100% locally in browser.
 */
export function useBdslW60Classifier() {
  const modelRef = useRef<tf.LayersModel | null>(null);
  const labelsRef = useRef<BdslW60ClassEntry[]>([]);
  const configRef = useRef<BdslW60FeatureConfig | null>(null);

  const [labels, setLabels] = useState<BdslW60ClassEntry[]>([]);
  const [featureConfig, setFeatureConfig] =
    useState<BdslW60FeatureConfig | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadAssets() {
      setIsLoading(true);
      setError(null);
      try {
        const [labelResp, configResp] = await Promise.all([
          fetch(LABELS_URL, { cache: "no-store" }),
          fetch(CONFIG_URL, { cache: "no-store" }),
        ]);

        if (!labelResp.ok) {
          throw new Error(
            `Failed to load BdSLW-60 class_labels.json (${labelResp.status})`
          );
        }
        if (!configResp.ok) {
          throw new Error(
            `Failed to load BdSLW-60 feature_config.json (${configResp.status})`
          );
        }

        const loadedLabels = (await labelResp.json()) as BdslW60ClassEntry[];
        const loadedConfig = (await configResp.json()) as BdslW60FeatureConfig;

        const model = await tf.loadLayersModel(MODEL_URL);
        if (cancelled) {
          model.dispose();
          return;
        }

        // Warm up WebGL/CPU backend once
        tf.tidy(() => {
          const warmup = tf.zeros([
            1,
            loadedConfig.seqLen,
            loadedConfig.numFeatures,
          ]);
          model.predict(warmup);
        });

        modelRef.current = model;
        labelsRef.current = loadedLabels;
        configRef.current = loadedConfig;

        setLabels(loadedLabels);
        setFeatureConfig(loadedConfig);
        setIsReady(true);
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error
              ? err.message
              : "Could not load BdSLW-60 model.";
          console.error("BdSLW-60 model load failed:", err);
          setError(msg);
          setIsReady(false);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadAssets();

    return () => {
      cancelled = true;
      if (modelRef.current) {
        modelRef.current.dispose();
        modelRef.current = null;
      }
    };
  }, []);

  const classifySequence = useCallback(
    (
      frames: TwoHandFrame[],
      targetWordLabel?: string
    ): WordClassifierResult => {
      const model = modelRef.current;
      const cfg = configRef.current;
      const entries = labelsRef.current;

      if (!model || !cfg || entries.length === 0) {
        return {
          topPrediction: null,
          top5: [],
          targetConfidence: 0,
          isReady: false,
        };
      }

      const featureData = buildBdslW60Features(frames, cfg);
      if (!featureData) {
        return {
          topPrediction: null,
          top5: [],
          targetConfidence: 0,
          isReady: true,
        };
      }

      const probs = tf.tidy(() => {
        const input = tf.tensor3d(featureData, [
          1,
          cfg.seqLen,
          cfg.numFeatures,
        ]);
        const out = model.predict(input) as tf.Tensor;
        return Array.from(out.dataSync());
      });

      const ranked: WordPrediction[] = entries.map((entry, idx) => ({
        entry,
        confidence: probs[idx] ?? 0,
      }));
      ranked.sort((a, b) => b.confidence - a.confidence);

      const targetMatch = targetWordLabel
        ? ranked.find((p) => p.entry.wordLabel === targetWordLabel)
        : undefined;

      return {
        topPrediction: ranked[0] ?? null,
        top5: ranked.slice(0, 5),
        targetConfidence: targetMatch?.confidence ?? 0,
        isReady: true,
      };
    },
    []
  );

  return {
    classifySequence,
    labels,
    featureConfig,
    isReady,
    isLoading,
    error,
  };
}
