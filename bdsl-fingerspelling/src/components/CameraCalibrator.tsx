"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { HandPreference, LandmarkData } from "@/types/game";
import { HandSkeletonCanvas } from "@/components/HandSkeletonCanvas";

interface CameraCalibratorProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  landmarkData: LandmarkData | null;
  handDetected: boolean;
  isLoadingModel: boolean;
  cameraReady: boolean;
  error: string | null;
  handPreference: HandPreference;
  onRetry: () => void;
  onCalibrated: () => void;
  onBack: () => void;
}

const CALIBRATION_HOLD_MS = 850;

export function CameraCalibrator({
  videoRef,
  landmarkData,
  handDetected,
  isLoadingModel,
  cameraReady,
  error,
  handPreference,
  onRetry,
  onCalibrated,
  onBack,
}: CameraCalibratorProps) {
  const [progress, setProgress] = useState(0);
  const [calibrated, setCalibrated] = useState(false);
  const detectedSinceRef = useRef<number | null>(null);
  const advancedRef = useRef(false);

  useEffect(() => {
    if (!cameraReady || calibrated) return;

    const interval = window.setInterval(() => {
      if (handDetected && landmarkData?.rawLandmarks.length === 21) {
        const now = performance.now();
        if (detectedSinceRef.current === null) {
          detectedSinceRef.current = now;
        }
        const elapsed = now - detectedSinceRef.current;
        const pct = Math.min(100, Math.round((elapsed / CALIBRATION_HOLD_MS) * 100));
        setProgress(pct);

        if (pct >= 100 && !advancedRef.current) {
          advancedRef.current = true;
          setCalibrated(true);
          window.setTimeout(() => {
            onCalibrated();
          }, 550);
        }
      } else {
        detectedSinceRef.current = null;
        setProgress((prev) => Math.max(0, prev - 10));
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [cameraReady, calibrated, handDetected, landmarkData, onCalibrated]);

  return (
    <section className="mx-auto flex min-h-[calc(100vh-72px)] max-w-4xl flex-col justify-center px-4 py-8 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex w-fit items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-600 transition hover:bg-cream-200 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Change Hand
      </button>

      <div className="rounded-[2rem] border border-cream-300 bg-white p-6 shadow-soft sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-teal-700/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-800">
              Step 2 of 2 • Calibration
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Show your {handPreference === "LEFT" ? "Left" : "Right"} hand clearly
              in the frame
            </h2>
            <p className="mt-1 font-bangla text-sm text-slate-600">
              ক্যামেরার সামনে আপনার হাত পরিষ্কারভাবে ধরুন যেন ২১টি ল্যান্ডমার্ক
              শনাক্ত করা যায়
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-cream-300 bg-cream-50 px-4 py-2 text-xs font-semibold text-slate-700">
            <Camera className="h-4 w-4 text-teal-700" />
            <span>
              {calibrated
                ? "21 Landmarks Locked"
                : handDetected
                  ? "Hand Detected"
                  : "Waiting for Hand"}
            </span>
          </div>
        </div>

        {/* Camera Viewport */}
        <div className="relative aspect-video w-full overflow-hidden rounded-3xl border-2 border-cream-300 bg-slate-900">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full -scale-x-100 object-cover"
          />

          <HandSkeletonCanvas
            landmarks={landmarkData?.rawLandmarks ?? null}
            matchPercent={calibrated ? 100 : handDetected ? 65 : 0}
            mirrored
          />

          {/* Framing guide box */}
          {!error && cameraReady && !calibrated && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div
                className={`h-56 w-56 rounded-3xl border-2 border-dashed transition-colors sm:h-64 sm:w-64 ${
                  handDetected
                    ? "border-emerald-400 bg-emerald-500/5"
                    : "border-cream-100/70 bg-slate-950/10"
                }`}
              />
            </div>
          )}

          {/* Loading / Permission Overlay */}
          {(isLoadingModel || (!cameraReady && !error)) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 p-6 text-center text-white backdrop-blur-sm">
              <Loader2 className="mb-3 h-9 w-9 animate-spin text-teal-400" />
              <p className="text-base font-bold">
                {isLoadingModel
                  ? "Loading MediaPipe HandLandmarker..."
                  : "Requesting webcam permission..."}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                All hand tracking runs locally in your browser.
              </p>
            </div>
          )}

          {/* Error Overlay */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 p-6 text-center text-white">
              <AlertTriangle className="mb-3 h-10 w-10 text-terracotta-500" />
              <h3 className="text-lg font-bold">Camera Access Required</h3>
              <p className="mt-1 max-w-md text-sm text-slate-300">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-terracotta-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-terracotta-700"
              >
                <RefreshCw className="h-4 w-4" />
                Retry Camera
              </button>
            </div>
          )}

          {/* Calibrated Success Banner */}
          {calibrated && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-600/25 backdrop-blur-[2px]"
            >
              <div className="flex items-center gap-2.5 rounded-2xl bg-white px-6 py-3.5 text-emerald-700 shadow-lg">
                <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                <span className="text-base font-extrabold">
                  Calibration Complete! Opening Levels...
                </span>
              </div>
            </motion.div>
          )}
        </div>

        {/* Calibration Progress Bar */}
        <div className="mt-6 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>21-Landmark Calibration Check</span>
            <span className={calibrated ? "text-emerald-600" : "text-teal-700"}>
              {progress}%
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-cream-200">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                calibrated ? "bg-emerald-500" : "bg-teal-700"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">
              Tip: Keep your hand centered with even lighting for the cleanest
              BDSL49 landmark detection.
            </p>
            {cameraReady && !calibrated && (
              <button
                type="button"
                onClick={onCalibrated}
                className="text-xs font-semibold text-teal-700 underline underline-offset-4 hover:text-teal-900"
              >
                Skip check & continue
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
