"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HandPreference, LandmarkData, Point3D } from "@/types/game";
import {
  canonicalizeLandmarks,
  normalizeLandmarks,
} from "@/utils/landmarkNormalizer";

interface UseHandLandmarkerOptions {
  enabled: boolean;
  handPreference: HandPreference;
}

interface UseHandLandmarkerReturn {
  videoRef: React.RefObject<HTMLVideoElement>;
  landmarkData: LandmarkData | null;
  handDetected: boolean;
  isLoadingModel: boolean;
  cameraReady: boolean;
  error: string | null;
  retryCamera: () => void;
}

const MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const HAND_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// Throttle React state updates to ~20fps so UI/GameArena never hits render loops
const EMIT_INTERVAL_MS = 50;

export function useHandLandmarker({
  enabled,
  handPreference,
}: UseHandLandmarkerOptions): UseHandLandmarkerReturn {
  const videoRef = useRef<HTMLVideoElement>(null);
  const landmarkerRef = useRef<{
    detectForVideo: (
      video: HTMLVideoElement,
      timestampMs: number
    ) => { landmarks?: Point3D[][] };
    close: () => void;
  } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastEmitTimeRef = useRef<number>(0);
  const prevHandDetectedRef = useRef<boolean>(false);
  const handPrefRef = useRef<HandPreference>(handPreference);

  const [landmarkData, setLandmarkData] = useState<LandmarkData | null>(null);
  const [handDetected, setHandDetected] = useState(false);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  useEffect(() => {
    handPrefRef.current = handPreference;
  }, [handPreference]);

  const stopResources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    lastVideoTimeRef.current = -1;
    lastEmitTimeRef.current = 0;
    prevHandDetectedRef.current = false;
    setCameraReady(false);
    setHandDetected(false);
    setLandmarkData(null);
  }, []);

  const retryCamera = useCallback(() => {
    setError(null);
    setRetryCounter((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      stopResources();
      return;
    }

    let cancelled = false;

    async function init() {
      setError(null);
      setIsLoadingModel(true);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "Webcam API is unavailable. Please open this app over HTTPS or localhost."
          );
        }

        // 1. Initialize MediaPipe HandLandmarker locally in browser
        if (!landmarkerRef.current) {
          const vision = await import("@mediapipe/tasks-vision");
          const filesetResolver = await vision.FilesetResolver.forVisionTasks(
            MEDIAPIPE_WASM_URL
          );
          const handLandmarker = await vision.HandLandmarker.createFromOptions(
            filesetResolver,
            {
              baseOptions: {
                modelAssetPath: HAND_LANDMARKER_MODEL_URL,
                delegate: "GPU",
              },
              runningMode: "VIDEO",
              numHands: 1,
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            }
          );

          if (cancelled) {
            handLandmarker.close();
            return;
          }
          landmarkerRef.current = handLandmarker;
        }

        setIsLoadingModel(false);

        // 2. Request local webcam stream (zero frames leave the client)
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (!videoEl) return;

        videoEl.srcObject = stream;
        await videoEl.play();

        if (cancelled) return;
        setCameraReady(true);

        // 3. Real-time MediaPipe tracking loop
        const detectLoop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const lm = landmarkerRef.current;

          if (v && lm && v.readyState >= 2) {
            if (v.currentTime !== lastVideoTimeRef.current) {
              lastVideoTimeRef.current = v.currentTime;
              const now = performance.now();
              const result = lm.detectForVideo(v, now);
              const firstHand = result.landmarks?.[0];

              if (firstHand && firstHand.length === 21) {
                if (!prevHandDetectedRef.current) {
                  prevHandDetectedRef.current = true;
                  setHandDetected(true);
                }

                if (now - lastEmitTimeRef.current >= EMIT_INTERVAL_MS) {
                  lastEmitTimeRef.current = now;
                  const rawLandmarks: Point3D[] = firstHand.map((p) => ({
                    x: p.x,
                    y: p.y,
                    z: p.z,
                  }));
                  const canonicalLandmarks = canonicalizeLandmarks(
                    rawLandmarks,
                    handPrefRef.current
                  );
                  const normalizedFeatures =
                    normalizeLandmarks(canonicalLandmarks);

                  setLandmarkData({
                    rawLandmarks,
                    canonicalLandmarks,
                    normalizedFeatures,
                    timestamp: now,
                  });
                }
              } else {
                if (prevHandDetectedRef.current) {
                  prevHandDetectedRef.current = false;
                  setHandDetected(false);
                  setLandmarkData(null);
                }
              }
            }
          }

          rafRef.current = requestAnimationFrame(detectLoop);
        };

        rafRef.current = requestAnimationFrame(detectLoop);
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : "Could not access webcam or initialize hand tracking.";
          setError(message);
          setIsLoadingModel(false);
          setCameraReady(false);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      stopResources();
    };
  }, [enabled, retryCounter, stopResources]);

  useEffect(() => {
    return () => {
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  return {
    videoRef,
    landmarkData,
    handDetected,
    isLoadingModel,
    cameraReady,
    error,
    retryCamera,
  };
}