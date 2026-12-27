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
        const pct = Math.min(
          100,
          Math.round((elapsed / CALIBRATION_HOLD_MS) * 100)
        );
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
        className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-4 py-1.5 text-sm font-semibold text-[#94A3B8] transition hover:border-orange-500/40 hover:text-[#F8FAFC]"
      >
        <ArrowLeft className="h-4 w-4" />
        Change Hand
      </button>

      <div className="rounded-[2rem] border border-white/[0.08] bg-[#11161F]/90 p-6 shadow-soft backdrop-blur-md sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-block rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-400">
              Step 2 of 2 • Calibration
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-[#F8FAFC] sm:text-3xl">
              Show your {handPreference === "LEFT" ? "Left" : "Right"} hand
              clearly in the frame
            </h2>
            <p className="mt-1 font-bangla text-sm text-[#94A3B8]">
              ক্যামেরার সামনে আপনার হাত পরিষ্কারভাবে ধরুন যেন ২১টি ল্যান্ডমার্ক
              শনাক্ত করা যায়
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#0A0D12] px-4 py-2 text-xs font-semibold text-[#F8FAFC]">
            <Camera className="h-4 w-4 text-teal-400" />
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
        <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-white/[0.1] bg-[#06080B]">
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
                    ? "border-emerald-400 bg-emerald-500/10"
                    : "border-white/30 bg-black/20"
                }`}
              />
            </div>
          )}

          {/* Loading / Permission Overlay */}
          {(isLoadingModel || (!cameraReady && !error)) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A0D12]/85 p-6 text-center text-[#F8FAFC] backdrop-blur-sm">
              <Loader2 className="mb-3 h-9 w-9 animate-spin text-teal-400" />
              <p className="text-base font-bold">
                {isLoadingModel
                  ? "Loading MediaPipe HandLandmarker..."
                  : "Requesting webcam permission..."}
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                All hand tracking runs locally in your browser.
              </p>
            </div>
          )}

          {/* Error Overlay */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A0D12]/90 p-6 text-center text-[#F8FAFC]">
              <AlertTriangle className="mb-3 h-10 w-10 text-orange-400" />
              <h3 className="text-lg font-bold">Camera Access Required</h3>
              <p className="mt-1 max-w-md text-sm text-[#94A3B8]">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-600"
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
              className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-500/20 backdrop-blur-[2px]"
            >
              <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-[#11161F] px-6 py-3.5 text-emerald-400 shadow-glow-teal">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                <span className="text-base font-extrabold text-[#F8FAFC]">
                  Calibration Complete! Opening Levels...
                </span>
              </div>
            </motion.div>
          )}
        </div>

        {/* Calibration Progress Bar */}
        <div className="mt-6 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#94A3B8]">
            <span>21-Landmark Calibration Check</span>
            <span className={calibrated ? "text-emerald-400" : "text-teal-400"}>
              {progress}%
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                calibrated
                  ? "bg-emerald-400"
                  : "bg-gradient-to-r from-orange-500 to-teal-400"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-[#94A3B8]">
              Tip: Keep your hand centered with even lighting for the cleanest
              BDSL49 landmark detection.
            </p>
            {cameraReady && !calibrated && (
              <button
                type="button"
                onClick={onCalibrated}
                className="text-xs font-semibold text-orange-400 underline underline-offset-4 hover:text-orange-300"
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
