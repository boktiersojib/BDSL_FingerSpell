"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Circle,
  FlipHorizontal2,
  Hand,
  Loader2,
  RefreshCw,
  Shuffle,
  SkipForward,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useBdslW60Classifier } from "@/hooks/useBdslW60Classifier";
import {
  BdslW60ClassEntry,
  TwoHandFrame,
  WordClassifierResult,
} from "@/types/game";
import { TwoHandSkeletonCanvas } from "@/components/TwoHandSkeletonCanvas";

interface WordArenaProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  twoHandFrame: TwoHandFrame | null;
  leftDetected: boolean;
  rightDetected: boolean;
  isLoadingModel: boolean;
  cameraReady: boolean;
  cameraError: string | null;
  soundEnabled: boolean;
  flipTwoHandX: boolean;
  onToggleFlipX: () => void;
  onRetryCamera: () => void;
  onExitHome: () => void;
}

type WordArenaMode = "practice" | "free";
type WordCategory = "all" | "family" | "food" | "everyday" | "home" | "health";

const CATEGORY_META: Array<{ id: WordCategory; label: string }> = [
  { id: "all", label: "All (60)" },
  { id: "family", label: "Family (14)" },
  { id: "food", label: "Food (14)" },
  { id: "everyday", label: "Everyday (12)" },
  { id: "home", label: "Home (10)" },
  { id: "health", label: "Health (10)" },
];

function getWordCategory(wordLabel: string): Exclude<WordCategory, "all"> {
  const num = Number.parseInt(wordLabel.replace(/^W/i, ""), 10);
  if (num <= 20) return "family";
  if (num <= 50) return "food";
  if (num <= 112) return "everyday";
  if (num <= 220) return "home";
  return "health";
}

function shuffleList<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function playConfirmChime(enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay restriction errors silently
  }
}

const MATCH_CONFIDENCE_THRESHOLD = 0.65;
const INFER_INTERVAL_MS = 180;
const RECORD_CLIP_MS = 1600;

export function WordArena({
  videoRef,
  twoHandFrame,
  leftDetected,
  rightDetected,
  isLoadingModel,
  cameraReady,
  cameraError,
  soundEnabled,
  flipTwoHandX,
  onToggleFlipX,
  onRetryCamera,
  onExitHome,
}: WordArenaProps) {
  const {
    classifySequence,
    labels,
    featureConfig,
    isReady: classifierReady,
    isLoading: classifierLoading,
    error: classifierError,
  } = useBdslW60Classifier();

  const seqLen = featureConfig?.seqLen ?? 32;

  const [mode, setMode] = useState<WordArenaMode>("practice");
  const [category, setCategory] = useState<WordCategory>("all");
  const [wordQueue, setWordQueue] = useState<BdslW60ClassEntry[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [matchedCount, setMatchedCount] = useState(0);
  const [justConfirmed, setJustConfirmed] = useState(false);

  const [bufferCount, setBufferCount] = useState(0);
  const [result, setResult] = useState<WordClassifierResult>({
    topPrediction: null,
    top5: [],
    targetConfidence: 0,
    isReady: false,
  });

  // One-shot clip recording mode (optional alternative to continuous rolling window)
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [clipResult, setClipResult] = useState<WordClassifierResult | null>(null);
  const clipFramesRef = useRef<TwoHandFrame[]>([]);

  const bufferRef = useRef<TwoHandFrame[]>([]);
  const lastInferTsRef = useRef(0);
  const confirmLockRef = useRef(false);
  const targetRef = useRef<BdslW60ClassEntry | null>(null);
  const modeRef = useRef<WordArenaMode>(mode);

  const filteredLabels = useMemo(() => {
    if (category === "all") return labels;
    return labels.filter((l) => getWordCategory(l.wordLabel) === category);
  }, [labels, category]);

  useEffect(() => {
    if (filteredLabels.length > 0) {
      setWordQueue(filteredLabels);
      setCurrentIdx(0);
    }
  }, [filteredLabels]);

  const targetWord = wordQueue[currentIdx] ?? null;

  useEffect(() => {
    targetRef.current = targetWord;
  }, [targetWord]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const advanceWord = useCallback(() => {
    setCurrentIdx((idx) => {
      if (wordQueue.length === 0) return 0;
      return (idx + 1) % wordQueue.length;
    });
    bufferRef.current = [];
    setBufferCount(0);
    setClipResult(null);
    confirmLockRef.current = false;
  }, [wordQueue.length]);

  const handleShuffle = useCallback(() => {
    setWordQueue((prev) => shuffleList(prev));
    setCurrentIdx(0);
    bufferRef.current = [];
    setBufferCount(0);
    setClipResult(null);
  }, []);

  const handleClearBuffer = useCallback(() => {
    bufferRef.current = [];
    setBufferCount(0);
    setClipResult(null);
    setResult((prev) => ({
      ...prev,
      topPrediction: null,
      top5: [],
      targetConfidence: 0,
    }));
  }, []);

  const handleRecordClip = useCallback(() => {
    if (isRecordingClip || !classifierReady) return;
    clipFramesRef.current = [];
    setClipResult(null);
    setIsRecordingClip(true);

    window.setTimeout(() => {
      const captured = [...clipFramesRef.current];
      setIsRecordingClip(false);
      if (captured.length > 0) {
        const res = classifySequence(captured, targetRef.current?.wordLabel);
        setClipResult(res);
        setResult(res);
      }
    }, RECORD_CLIP_MS);
  }, [classifySequence, classifierReady, isRecordingClip]);

  // Append incoming two-hand frames into rolling 32-frame buffer & run live TF.js inference
  useEffect(() => {
    if (!twoHandFrame) return;

    if (isRecordingClip) {
      clipFramesRef.current.push(twoHandFrame);
    }

    const buf = bufferRef.current;
    buf.push(twoHandFrame);
    if (buf.length > seqLen) {
      buf.splice(0, buf.length - seqLen);
    }
    setBufferCount(buf.length);

    if (!classifierReady || isRecordingClip) return;

    const now = performance.now();
    if (buf.length >= Math.min(16, seqLen) && now - lastInferTsRef.current >= INFER_INTERVAL_MS) {
      lastInferTsRef.current = now;
      const res = classifySequence(buf, targetRef.current?.wordLabel);
      setResult(res);

      // Auto-confirm in Guided Practice mode when confident match occurs
      if (
        modeRef.current === "practice" &&
        !confirmLockRef.current &&
        targetRef.current &&
        res.topPrediction &&
        res.topPrediction.entry.wordLabel === targetRef.current.wordLabel &&
        res.targetConfidence >= MATCH_CONFIDENCE_THRESHOLD
      ) {
        confirmLockRef.current = true;
        setJustConfirmed(true);
        setScore((s) => s + 100);
        setStreak((st) => st + 1);
        setMatchedCount((m) => m + 1);
        playConfirmChime(soundEnabled);

        window.setTimeout(() => {
          setJustConfirmed(false);
          advanceWord();
        }, 950);
      }
    }
  }, [
    twoHandFrame,
    seqLen,
    classifierReady,
    isRecordingClip,
    classifySequence,
    soundEnabled,
    advanceWord,
  ]);

  const activeDisplayResult = clipResult ?? result;
  const topPred = activeDisplayResult.topPrediction;
  const isTargetMatch =
    mode === "practice" &&
    targetWord !== null &&
    topPred !== null &&
    topPred.entry.wordLabel === targetWord.wordLabel &&
    activeDisplayResult.targetConfidence >= MATCH_CONFIDENCE_THRESHOLD;

  const targetConfPct = Math.round(activeDisplayResult.targetConfidence * 100);
  const bufferPct = Math.round((bufferCount / seqLen) * 100);

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExitHome}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11161F]/90 px-3.5 py-2 text-xs font-bold text-[#94A3B8] transition hover:border-white/20 hover:text-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight text-[#F8FAFC] sm:text-xl">
                Word Recognition{" "}
                <span className="text-teal-400">(BdSLW-60)</span>
              </h1>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                {classifierLoading
                  ? "Loading Model…"
                  : classifierReady
                    ? "1D-CNN + BiGRU • Local TF.js"
                    : "Model Error"}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Dynamic two-hand Bangla sign word recognition • 32-frame sliding
              window • 60 words
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#11161F] p-1">
            <button
              type="button"
              onClick={() => setMode("practice")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                mode === "practice"
                  ? "bg-orange-500 text-white shadow-glow-orange"
                  : "text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              Word Practice
            </button>
            <button
              type="button"
              onClick={() => setMode("free")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                mode === "free"
                  ? "bg-teal-500 text-[#0A0D12] shadow-[0_0_16px_-4px_rgba(20,184,166,0.5)]"
                  : "text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              Free Recognition
            </button>
          </div>

          <div className="hidden items-center gap-2 rounded-xl border border-white/[0.08] bg-[#11161F] px-3 py-1.5 text-xs font-bold sm:flex">
            <Trophy className="h-3.5 w-3.5 text-orange-400" />
            <span className="text-[#F8FAFC]">{score}</span>
            <span className="text-[#94A3B8]">• {matchedCount} words</span>
            {streak > 1 && (
              <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] text-orange-300">
                {streak}x streak
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {CATEGORY_META.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              category === cat.id
                ? "border-teal-500/50 bg-teal-500/15 text-teal-300"
                : "border-white/[0.08] bg-[#11161F]/80 text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {classifierError && (
        <div className="mb-5 flex items-center gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs font-semibold text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{classifierError}</span>
        </div>
      )}

      {/* Main Two-Column Arena */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Webcam + Two-Hand Overlay */}
        <div className="space-y-4 lg:col-span-7">
          <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0A0D12] shadow-card">
            <div className="relative aspect-video w-full bg-[#0A0D12]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />

              <TwoHandSkeletonCanvas
                left={twoHandFrame?.left ?? null}
                right={twoHandFrame?.right ?? null}
                isMatched={isTargetMatch || justConfirmed}
                mirrored
                flipXApplied={flipTwoHandX}
              />

              {/* Top Overlay Status Pills */}
              <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold backdrop-blur-md ${
                      leftDetected
                        ? "border-teal-400/60 bg-teal-500/20 text-teal-200"
                        : "border-white/15 bg-black/50 text-[#94A3B8]"
                    }`}
                  >
                    <Hand className="h-3 w-3" />L
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold backdrop-blur-md ${
                      rightDetected
                        ? "border-orange-400/60 bg-orange-500/20 text-orange-200"
                        : "border-white/15 bg-black/50 text-[#94A3B8]"
                    }`}
                  >
                    <Hand className="h-3 w-3" />R
                  </span>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-1 text-[11px] font-bold text-[#F8FAFC] backdrop-blur-md">
                  <Activity className="h-3 w-3 text-teal-400" />
                  {bufferCount}/{seqLen} frames
                </span>
              </div>

              {/* Confirmed Banner */}
              <AnimatePresence>
                {justConfirmed && targetWord && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-emerald-500/20 backdrop-blur-[2px]"
                  >
                    <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/60 bg-[#0A0D12]/90 px-6 py-4 shadow-lg">
                      <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                      <div>
                        <p className="font-bangla text-2xl font-bold text-emerald-300">
                          {targetWord.bangla}
                        </p>
                        <p className="text-xs font-bold text-[#F8FAFC]">
                          Matched! +100 pts
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Loading / Error overlays */}
              {(isLoadingModel || (!cameraReady && !cameraError)) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0A0D12]/90 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-teal-400" />
                  <p className="text-sm font-bold text-[#F8FAFC]">
                    Initializing two-hand MediaPipe tracker…
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    Allow webcam access when prompted. Zero video leaves your
                    device.
                  </p>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0A0D12]/95 p-6 text-center">
                  <Camera className="h-8 w-8 text-orange-400" />
                  <p className="text-sm font-bold text-[#F8FAFC]">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={onRetryCamera}
                    className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-orange-600"
                  >
                    Retry Camera
                  </button>
                </div>
              )}
            </div>

            {/* Sequence Buffer Bar + Controls */}
            <div className="border-t border-white/[0.08] bg-[#11161F]/95 px-4 py-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#94A3B8]">
                  {isRecordingClip
                    ? "Recording 1.6s sign clip…"
                    : `Rolling ${seqLen}-Frame Sequence Buffer`}
                </span>
                <span
                  className={
                    isRecordingClip ? "text-orange-400" : "text-teal-400"
                  }
                >
                  {bufferPct}%
                </span>
              </div>
              <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    isRecordingClip
                      ? "animate-pulse bg-orange-500"
                      : "bg-gradient-to-r from-teal-400 to-emerald-400"
                  }`}
                  style={{ width: `${isRecordingClip ? 100 : bufferPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRecordClip}
                    disabled={isRecordingClip || !classifierReady || !cameraReady}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Circle className="h-3 w-3 fill-current" />
                    <span>
                      {isRecordingClip ? "Recording…" : "Record 1.6s Clip"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearBuffer}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-semibold text-[#94A3B8] transition hover:border-white/20 hover:text-[#F8FAFC]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Clear Buffer</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onToggleFlipX}
                  title="Mirror X coordinates sent to the model if your webcam reverses frames"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    flipTwoHandX
                      ? "border-orange-500/50 bg-orange-500/15 text-orange-300"
                      : "border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>Flip X: {flipTwoHandX ? "ON" : "OFF"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Target Word Card + Live Top-5 Predictions */}
        <div className="space-y-4 lg:col-span-5">
          {mode === "practice" && targetWord && (
            <div className="rounded-3xl border border-white/[0.08] bg-[#11161F]/95 p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
                  <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                  Target Sign ({currentIdx + 1} / {wordQueue.length})
                </span>
                <span className="rounded-full border border-white/[0.08] bg-[#0A0D12] px-2.5 py-0.5 text-[10px] font-bold uppercase text-teal-400">
                  {targetWord.wordLabel}
                </span>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0A0D12]/90 py-6 text-center">
                <p className="font-bangla text-4xl font-bold text-[#F8FAFC] sm:text-5xl">
                  {targetWord.bangla}
                </p>
                <p className="mt-2 text-sm font-bold text-teal-400">
                  {targetWord.english}
                </p>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  {targetWord.romanized}
                </p>
              </div>

              {/* Target Confidence Bar */}
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                  <span className="text-[#94A3B8]">
                    Target Match (≥{Math.round(MATCH_CONFIDENCE_THRESHOLD * 100)}% to score)
                  </span>
                  <span
                    className={
                      isTargetMatch ? "text-emerald-400" : "text-orange-400"
                    }
                  >
                    {targetConfPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isTargetMatch
                        ? "bg-emerald-400"
                        : "bg-gradient-to-r from-orange-500 to-amber-400"
                    }`}
                    style={{ width: `${Math.min(100, targetConfPct)}%` }}
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={advanceWord}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-xs font-bold text-[#F8FAFC] transition hover:border-teal-500/40 hover:bg-teal-500/10"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Next / Skip</span>
                </button>
                <button
                  type="button"
                  onClick={handleShuffle}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-xs font-bold text-[#94A3B8] transition hover:border-orange-500/40 hover:text-[#F8FAFC]"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>Shuffle</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Top-5 Prediction Card */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#11161F]/95 p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
                {clipResult ? "Clip Prediction (Top 5)" : "Live Predictions (Top 5)"}
              </span>
              {topPred && (
                <span className="font-bangla text-xs font-bold text-emerald-400">
                  {Math.round(topPred.confidence * 100)}% conf
                </span>
              )}
            </div>

            {topPred ? (
              <div className="space-y-3">
                {/* Highlighted Top-1 */}
                <div className="rounded-2xl border border-teal-500/35 bg-teal-500/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bangla text-2xl font-bold text-[#F8FAFC]">
                        {topPred.entry.bangla}
                      </p>
                      <p className="text-xs font-semibold text-teal-300">
                        {topPred.entry.english} • {topPred.entry.wordLabel}
                      </p>
                    </div>
                    <span className="text-xl font-extrabold text-teal-300">
                      {Math.round(topPred.confidence * 100)}%
                    </span>
                  </div>
                </div>

                {/* Top-5 Bars */}
                <div className="space-y-2">
                  {activeDisplayResult.top5.map((item, rank) => {
                    const pct = Math.round(item.confidence * 100);
                    const isTarget =
                      mode === "practice" &&
                      targetWord?.wordLabel === item.entry.wordLabel;
                    return (
                      <div key={item.entry.wordLabel} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span
                            className={`flex items-center gap-1.5 font-semibold ${
                              isTarget ? "text-emerald-300" : "text-[#F8FAFC]"
                            }`}
                          >
                            <span className="text-[10px] text-[#94A3B8]">
                              #{rank + 1}
                            </span>
                            <span className="font-bangla">
                              {item.entry.bangla}
                            </span>
                            <span className="text-[11px] text-[#94A3B8]">
                              ({item.entry.english})
                            </span>
                          </span>
                          <span className="font-bold text-[#94A3B8]">
                            {pct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className={`h-full rounded-full transition-all duration-150 ${
                              isTarget
                                ? "bg-emerald-400"
                                : rank === 0
                                  ? "bg-teal-400"
                                  : "bg-white/30"
                            }`}
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0A0D12]/60 p-6 text-center text-xs text-[#94A3B8]">
                Perform a Bangla sign word in front of your webcam (or click{" "}
                <strong className="text-[#F8FAFC]">Record 1.6s Clip</strong>) to
                see live Top-5 predictions across all 60 words.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Word Picker Grid */}
      {wordQueue.length > 0 && (
        <div className="mt-6 rounded-3xl border border-white/[0.08] bg-[#11161F]/85 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#94A3B8]">
              Jump to Word ({wordQueue.length} signs)
            </h2>
            <span className="text-[11px] text-[#94A3B8]">
              Click any word to practice it
            </span>
          </div>
          <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-10">
            {wordQueue.map((item, idx) => {
              const active = mode === "practice" && idx === currentIdx;
              return (
                <button
                  key={item.wordLabel}
                  type="button"
                  onClick={() => {
                    setMode("practice");
                    setCurrentIdx(idx);
                    bufferRef.current = [];
                    setBufferCount(0);
                    setClipResult(null);
                  }}
                  className={`rounded-xl border px-2 py-2 text-center transition ${
                    active
                      ? "border-orange-500 bg-orange-500/15 text-orange-300 shadow-glow-orange"
                      : "border-white/[0.08] bg-[#0A0D12]/80 text-[#F8FAFC] hover:border-teal-500/40"
                  }`}
                >
                  <div className="font-bangla text-sm font-bold leading-tight">
                    {item.bangla}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[#94A3B8]">
                    {item.english}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
