"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, RefreshCw, Zap, RotateCcw, Scan, Sparkles, AlertTriangle } from "lucide-react";
import { Point3D } from "@/types/game";
import {
  loadAvatarPoses,
  getAvatarPoseByLetter,
  getCachedAvatarPose,
  avatarPosesLoadStatus,
  AvatarPose,
} from "@/data/bdslAvatarPoses";
import { HandCanvas2DFallback } from "@/components/HandCanvas2DFallback";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { HandSkeleton3D } from "@/components/HandSkeleton3D";

/**
 * AvatarSignPlayer
 *
 * BDSL49 Landmark Reference Player — renders a 21-joint hand skeleton
 * for the currently targeted letter / guided-sequence step. Not generative
 * AI avatar synthesis: poses come from real BDSL49 landmark samples
 * (public/models/bdsl/bdsl49_avatar_poses.json) with deterministic
 * fallback generation for any missing class.
 *
 * Default renderer: 3D WebGL skeleton (spheres + bones, orbit/rotation).
 * Toggle: 3D / 2D Skeleton. The 3D view is wrapped in an ErrorBoundary and
 * a webglcontextlost handler that gracefully fall back to the fixed 2D canvas.
 */

interface AvatarSignPlayerProps {
  /** Current target Bangla letter (from GameArena targetLetter) */
  targetLetter?: string | null;
  /** Current guided-sequence step index (Level 9) */
  currentStepIndex?: number;
  /** Full sequence for Level 9 guided playback */
  sequence?: string[];
  /** Whether the player is active (visible in GameArena) */
  enabled?: boolean;
  /** Hand preference for mirroring */
  handPreference?: "LEFT" | "RIGHT";
}

const CARD_BG = "#0A0D12";
const BORDER_COLOR = "rgba(255,255,255,0.08)";
const TEAL = "#14B8A6";
const TEAL_GLOW = "rgba(20, 184, 166, 0.45)";
const ORANGE = "#F97316";
const ORANGE_GLOW = "rgba(249, 115, 22, 0.45)";
const TEXT_MUTED = "#94A3B8";
const TEXT_BRIGHT = "#F8FAFC";

export function AvatarSignPlayer({
  targetLetter = null,
  currentStepIndex = 0,
  sequence,
  enabled = true,
  handPreference = "RIGHT",
}: AvatarSignPlayerProps) {
  const [pose, setPose] = useState<AvatarPose | null>(null);
  const [poseSourceLabel, setPoseSourceLabel] = useState<string>("Loading…");
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<"0.5x" | "1x">("1x");
  const [renderer, setRenderer] = useState<"2D" | "3D">("3D");
  const [webglFailed, setWebglFailed] = useState(false);
  const [loadStatus, setLoadStatus] = useState<{ loaded: boolean; error: string | null }>({
    loaded: false,
    error: null,
  });

  const frameRef = useRef<number | null>(null);
  const seqIdxRef = useRef(currentStepIndex);
  const mountedRef = useRef(false);

  const mirrored = handPreference === "LEFT";

  // ---- Load poses on mount ------------------------------------------------
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    (async () => {
      const status = avatarPosesLoadStatus();
      setLoadStatus(status);

      try {
        const map = await loadAvatarPoses();
        if (!cancelled && mountedRef.current) {
          setLoadStatus({ loaded: true, error: null });
          await cuePose(targetLetter ?? sequence?.[0] ?? "অ");
        }
      } catch {
        if (!cancelled && mountedRef.current) {
          setLoadStatus({ loaded: false, error: "load failed" });
        }
      }
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, []);

  // ---- Re-cue when target letter changes ---------------------------------
  const cuePose = useCallback(
    async (letter: string | null | undefined) => {
      if (!letter) return;
      const normalized = letter.trim();
      if (!normalized) return;

      const p = await getAvatarPoseByLetter(normalized);
      if (p) {
        setPose(p);
        setPoseSourceLabel(
          p.source === "csv" ? `Class ${p.classId} • BDSL49 sample` : `Class ${p.classId} • Generated fallback`
        );
      }
    },
    []
  );

  useEffect(() => {
    if (targetLetter) {
      cuePose(targetLetter);
    }
  }, [targetLetter, cuePose]);

  // ---- Guided sequence auto-play -----------------------------------------
  useEffect(() => {
    if (!enabled || !isPlaying || !sequence || sequence.length === 0) return;

    const stepMs = speed === "0.5x" ? 1400 : 800;
    seqIdxRef.current = currentStepIndex;

    const loop = () => {
      if (!mountedRef.current || !isPlaying) return;
      const next = (seqIdxRef.current + 1) % sequence.length;
      seqIdxRef.current = next;
      cuePose(sequence[next]);
      frameRef.current = requestAnimationFrame(loop);
    };

    // Use a timer-based approach instead of rAF for step timing
    const timer = setTimeout(() => {
      if (!mountedRef.current || !isPlaying) return;
      const next = (seqIdxRef.current + 1) % sequence.length;
      seqIdxRef.current = next;
      cuePose(sequence[next]);
    }, stepMs);

    return () => clearTimeout(timer);
  }, [enabled, isPlaying, speed, sequence, currentStepIndex, cuePose]);

  // ---- Cleanup on unmount ------------------------------------------------
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, []);

  // ---- Determine which letter to show ------------------------------------
  const displayLetter =
    sequence && sequence.length > 0
      ? sequence[Math.max(0, Math.min(currentStepIndex, sequence.length - 1))]
      : targetLetter ?? null;

  const isSentenceMode = Boolean(sequence && sequence.length > 0);

  // ---- Pose fallback: ensure we always have something to draw ------------
  // If no pose loaded yet but we have a letter, use cached or trigger load
  const hasPose = Boolean(pose);
  const isLoading = !loadStatus.loaded && !loadStatus.error && !pose;

  const playerTitle = isSentenceMode ? "Guided Sequence Reference" : "Reference Hand Pose";

  return (
    <section
      className="flex flex-col gap-3"
      aria-label="BDSL49 Landmark Reference Player"
    >
      {/* Header bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0A0D12]/80 px-3 py-2 backdrop-blur-sm"
      >
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-teal-500/30 bg-teal-500/10 text-teal-400">
            <Scan className="h-3 w-3" />
          </span>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400">
              BDSL49 Landmark Reference Player
            </span>
            <span className="text-[10px] text-[#94A3B8]">
              Not AI-generated — real landmark samples
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Speed control */}
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === "1x" ? "0.5x" : "1x"))}
            disabled={!isSentenceMode || !isPlaying}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${
              isSentenceMode && isPlaying
                ? "border-teal-500/40 bg-teal-500/10 text-teal-400"
                : "border-white/[0.08] bg-[#0A0D12] text-[#94A3B8] hover:border-teal-500/40 hover:text-[#F8FAFC]"
            }`}
          >
            {speed}
          </button>

          {/* Renderer toggle: 3D WebGL / 2D Skeleton */}
          <button
            type="button"
            onClick={() =>
              setRenderer((r) => (r === "2D" ? "3D" : "2D"))
            }
            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${
              renderer === "3D"
                ? "border-orange-500/40 bg-orange-500/10 text-orange-400 shadow-[0_0_10px_-2px_rgba(249,115,22,0.3)]"
                : "border-white/[0.08] bg-[#0A0D12] text-[#94A3B8] hover:border-orange-500/40 hover:text-[#F8FAFC]"
            }`}
          >
            {renderer === "3D" ? "3D" : "2D Skeleton"}
          </button>

          {/* Status badge */}
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
            webglFailed || renderer === "3D"
              ? "border-orange-500/30 bg-orange-500/10 text-orange-400"
              : "border-teal-500/30 bg-teal-500/10 text-teal-400"
          }`}>
            {renderer === "3D" && webglFailed
              ? "WebGL Lost — 2D Active"
              : renderer === "3D"
                ? "3D"
                : "2D"}
          </span>
        </div>
      </div>

      {/* Pose source label */}
      {pose && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold text-[#94A3B8]">
            {playerTitle} &nbsp;•&nbsp; {poseSourceLabel}
          </span>
          {isSentenceMode && sequence && (
            <span className="text-[10px] font-bold text-teal-400">
              Step {currentStepIndex + 1} of {sequence.length}
            </span>
          )}
        </div>
      )}

      {/* Player card — guaranteed non-zero size */}
      <div
        className={`relative min-h-[240px] w-full rounded-2xl border border-white/[0.08] bg-[#0A0D12] overflow-hidden shadow-card`}
      >
        {/* Loading / empty state — draw something visible immediately */}
        {!hasPose && isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A0D12]">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-teal-500/30 bg-teal-500/5 mb-2">
              <Scan className="h-6 w-6 text-teal-400 animate-pulse" />
            </div>
            <p className="text-xs text-[#94A3B8]">Loading BDSL49 pose…</p>
          </div>
        )}

        {/* 3D WebGL skeleton (default) — ErrorBoundary + webglcontextlost
             fall back to the fixed 2D canvas view. */}
        {renderer === "3D" && (
          <div className="absolute inset-0">
            {webglFailed ? (
              <div className="flex flex-col items-center justify-center h-full bg-[#0A0D12]">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-orange-500/30 bg-orange-500/10 mb-2"
                >
                  <span className="text-orange-400">⚠</span>
                </div>
                <p className="text-xs text-orange-400 font-bold mb-4">
                  WebGL context lost — showing 2D skeleton fallback
                </p>
                <HandCanvas2DFallback
                  landmarks={pose?.landmarks ?? null}
                  classId={pose?.classId}
                  letter={pose?.letter ?? displayLetter ?? ""}
                  poseSource={pose?.source ?? "csv"}
                  mirrored={mirrored}
                />
              </div>
            ) : (
              <ErrorBoundary
                fallback={
                  <HandCanvas2DFallback
                    landmarks={pose?.landmarks ?? null}
                    classId={pose?.classId}
                    letter={pose?.letter ?? displayLetter ?? ""}
                    poseSource={pose?.source ?? "csv"}
                    mirrored={mirrored}
                  />
                }
              >
                <HandSkeleton3D
                  landmarks={pose?.landmarks ?? null}
                  mirrored={mirrored}
                  onContextLost={() => setWebglFailed(true)}
                />
              </ErrorBoundary>
            )}
          </div>
        )}

        {/* 2D Skeleton renderer */}
        {renderer === "2D" && (
          <HandCanvas2DFallback
            landmarks={pose?.landmarks ?? null}
            classId={pose?.classId}
            letter={pose?.letter ?? displayLetter ?? ""}
            poseSource={pose?.source ?? "csv"}
            mirrored={mirrored}
          />
        )}

        {/* Overlay: target letter + class ID */}
        <div className="absolute bottom-4 left-4 right-4 flex flex-col-reverse md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0A0D12]/90 px-3 py-1.5 backdrop-blur">
            <span className="font-bangla text-2xl font-bold text-[#F8FAFC]">
              {displayLetter ?? "—"}
            </span>
            <span className="text-[10px] font-bold text-teal-400">
              {pose ? `Class ${pose.classId}` : "—"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#94A3B8]">
            {loadStatus.error && (
              <span className="text-orange-400">
                <Sparkles className="h-3 w-3" /> Fallback pose
              </span>
            )}
            {pose && pose.source === "fallback" && (
              <span className="text-orange-400">
                <Sparkles className="h-3 w-3" /> Generated
              </span>
            )}
          </div>
        </div>

        {/* Playback controls overlay (top-right) */}
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsPlaying((prev) => {
                if (prev) {
                  if (frameRef.current !== null) {
                    cancelAnimationFrame(frameRef.current);
                    frameRef.current = null;
                  }
                }
                return !prev;
              });
            }}
            disabled={!isSentenceMode}
            className={`w-8 h-8 rounded-full border border-white/[0.12] bg-[#0A0D12]/90 text-[10px] font-bold flex items-center justify-center transition ${
              isSentenceMode
                ? isPlaying
                  ? "border-teal-500/40 bg-teal-500/10 text-teal-400"
                  : "border-white/[0.08] text-[#F8FAFC] hover:border-teal-500/40 hover:text-teal-400"
                : "border-white/[0.05] text-slate-500"
            }`}
            title={isSentenceMode ? (isPlaying ? "Pause" : "Play") : "Guided sequence only"}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
              }
              if (sequence && sequence.length > 0) {
                cuePose(sequence[0]);
              } else if (targetLetter) {
                cuePose(targetLetter);
              }
            }}
            className="w-8 h-8 rounded-full border border-white/[0.12] bg-[#0A0D12]/90 text-[10px] font-bold flex items-center justify-center transition hover:border-orange-500/40 hover:text-orange-400"
            title="Replay"
          >
            <RefreshCw className="h-3.5 w-3.5 text-orange-400" />
          </button>
        </div>
      </div>

      {/* Fallback notice if WebGL failed and user selected 3D */}
      {renderer === "3D" && webglFailed && (
        <div className="mt-1 flex items-center gap-1 rounded-lg border border-orange-500/20 bg-orange-500/5 px-2.5 py-1">
          <span className="text-[10px] text-orange-400 font-bold">
            <AlertTriangle className="h-3 w-3" />
          </span>
          <span className="text-[10px] text-orange-300">
            3D WebGL unavailable — using 2D Skeleton fallback
          </span>
        </div>
      )}
    </section>
  );
}
