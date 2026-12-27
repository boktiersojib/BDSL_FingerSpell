
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FlipHorizontal2,
  Hand,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  Waves,
} from "lucide-react";
import { getLetterMeta, normalizeBanglaLetter } from "@/data/bdslLevels";
import { useBdslClassifier } from "@/hooks/useBdslClassifier";
import {
  BdslWord,
  ClassifierResult,
  HandPreference,
  LandmarkData,
  Level,
  LevelStats,
} from "@/types/game";
import { HorizontalWaveDetector } from "@/utils/gestureDetector";
import { HandSkeletonCanvas } from "@/components/HandSkeletonCanvas";

interface GameArenaProps {
  level: Level;
  selectedWord?: BdslWord | null;
  handPreference: HandPreference;
  soundEnabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement>;
  landmarkData: LandmarkData | null;
  handDetected: boolean;
  cameraReady: boolean;
  onModeChange?: (mode: "tfjs" | "heuristic") => void;
  onLevelComplete: (stats: LevelStats) => void;
  onExitToLevels: () => void;
}

const MATCH_THRESHOLD_PERCENT = 85;
const HOLD_REQUIRED_MS = 1000;

export function GameArena({
  level,
  selectedWord = null,
  handPreference,
  soundEnabled,
  videoRef,
  landmarkData,
  handDetected,
  cameraReady,
  onModeChange,
  onLevelComplete,
  onExitToLevels,
}: GameArenaProps) {
  const { classify, modelMode, debugFlipX, setDebugFlipX } = useBdslClassifier();

  const onModeChangeRef = useRef(onModeChange);
  const onLevelCompleteRef = useRef(onLevelComplete);

  useEffect(() => {
    onModeChangeRef.current = onModeChange;
  }, [onModeChange]);

  useEffect(() => {
    onLevelCompleteRef.current = onLevelComplete;
  }, [onLevelComplete]);

  useEffect(() => {
    onModeChangeRef.current?.(modelMode);
  }, [modelMode]);

  const [wordIndex, setWordIndex] = useState(0);
  const [letterIndex, setLetterIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [holdProgress, setHoldProgress] = useState(0);
  const [lettersMatched, setLettersMatched] = useState(0);
  const [lettersSkipped, setLettersSkipped] = useState(0);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [waveBanner, setWaveBanner] = useState(false);

  const holdAccumMsRef = useRef(0);
  const lastFrameTsRef = useRef<number | null>(null);
  const lastHoldPctRef = useRef(0);
  const lockAdvanceRef = useRef(false);
  const scoreRef = useRef(0);
  const matchedRef = useRef(0);
  const skippedRef = useRef(0);
  const elapsedRef = useRef(0);
  const waveDetectorRef = useRef(new HorizontalWaveDetector());
  const audioCtxRef = useRef<AudioContext | null>(null);

  const setHoldProgressIfChanged = useCallback((nextPct: number) => {
    if (lastHoldPctRef.current !== nextPct) {
      lastHoldPctRef.current = nextPct;
      setHoldProgress(nextPct);
    }
  }, []);

  const activeWords = useMemo(
    () => (selectedWord ? [selectedWord] : level.words),
    [selectedWord, level.words]
  );

  const currentWord = activeWords[wordIndex] ?? activeWords[0];
  const targetLetter = normalizeBanglaLetter(
    currentWord?.letters[letterIndex] ?? "অ"
  );
  const targetMeta = getLetterMeta(targetLetter);

  const playTone = useCallback(
    (kind: "confirm" | "reset" | "skip") => {
      if (!soundEnabled || typeof window === "undefined") return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        const now = ctx.currentTime;
        if (kind === "confirm") {
          osc.type = "sine";
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
          osc.start(now);
          osc.stop(now + 0.29);
        } else if (kind === "reset") {
          osc.type = "triangle";
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.exponentialRampToValueAtTime(330, now + 0.12);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          osc.start(now);
          osc.stop(now + 0.17);
        } else {
          osc.type = "sine";
          osc.frequency.setValueAtTime(360, now);
          gain.gain.setValueAtTime(0.06, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          osc.start(now);
          osc.stop(now + 0.13);
        }
      } catch {
        // Ignore audio errors if blocked by browser autoplay policy
      }
    },
    [soundEnabled]
  );

  // Elapsed timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const advanceLetter = useCallback(
    (wasSkipped: boolean, earnedPoints: number) => {
      if (lockAdvanceRef.current) return;
      lockAdvanceRef.current = true;

      holdAccumMsRef.current = 0;
      lastFrameTsRef.current = null;
      setHoldProgressIfChanged(0);

      if (wasSkipped) {
        skippedRef.current += 1;
        setLettersSkipped(skippedRef.current);
      } else {
        matchedRef.current += 1;
        setLettersMatched(matchedRef.current);
        scoreRef.current += earnedPoints;
        setScore(scoreRef.current);
      }

      const words = activeWords;
      const activeWord = words[wordIndex];
      const isLastLetterOfWord = letterIndex >= activeWord.letters.length - 1;
      const isLastWordOfLevel = wordIndex >= words.length - 1;

      const finishDelay = wasSkipped ? 120 : 480;
      if (!wasSkipped) {
        setJustConfirmed(true);
      }

      window.setTimeout(() => {
        setJustConfirmed(false);
        lockAdvanceRef.current = false;

        if (isLastLetterOfWord && isLastWordOfLevel) {
          const totalAttempts = matchedRef.current + skippedRef.current;
          const accuracyPercent =
            totalAttempts > 0
              ? Math.round((matchedRef.current / totalAttempts) * 100)
              : 100;
          onLevelCompleteRef.current({
            levelId: level.id,
            score: scoreRef.current,
            elapsedSeconds: elapsedRef.current,
            wordsCompleted: words.length,
            lettersMatched: matchedRef.current,
            lettersSkipped: skippedRef.current,
            accuracyPercent,
          });
          return;
        }

        if (isLastLetterOfWord) {
          setWordIndex((w) => w + 1);
          setLetterIndex(0);
        } else {
          setLetterIndex((l) => l + 1);
        }
      }, finishDelay);
    },
    [activeWords, letterIndex, level.id, setHoldProgressIfChanged, wordIndex]
  );

  const handleRepeatLetter = useCallback(() => {
    holdAccumMsRef.current = 0;
    lastFrameTsRef.current = null;
    setHoldProgressIfChanged(0);
    playTone("reset");
  }, [playTone, setHoldProgressIfChanged]);

  // Run live classification & hold-to-confirm / wave-reset loop
  const classification: ClassifierResult = useMemo(
    () => classify(landmarkData, targetLetter),
    [classify, landmarkData, targetLetter]
  );

  const matchPercent = Math.round(classification.targetConfidence * 100);

  useEffect(() => {
    if (!landmarkData) {
      holdAccumMsRef.current = Math.max(0, holdAccumMsRef.current - 60);
      lastFrameTsRef.current = null;
      setHoldProgressIfChanged(
        Math.round((holdAccumMsRef.current / HOLD_REQUIRED_MS) * 100)
      );
      return;
    }

    // Check horizontal hand-wave gesture to reset/repeat current letter
    const waved = waveDetectorRef.current.update(
      landmarkData.canonicalLandmarks,
      landmarkData.timestamp
    );
    if (waved && !lockAdvanceRef.current) {
      handleRepeatLetter();
      setWaveBanner(true);
      window.setTimeout(() => setWaveBanner(false), 1400);
      return;
    }

    if (lockAdvanceRef.current) return;

    const prevTs = lastFrameTsRef.current ?? landmarkData.timestamp;
    const dt = Math.min(120, Math.max(0, landmarkData.timestamp - prevTs));
    lastFrameTsRef.current = landmarkData.timestamp;

    if (matchPercent >= MATCH_THRESHOLD_PERCENT) {
      holdAccumMsRef.current = Math.min(
        HOLD_REQUIRED_MS,
        holdAccumMsRef.current + dt
      );
    } else {
      holdAccumMsRef.current = Math.max(
        0,
        holdAccumMsRef.current - dt * 1.35
      );
    }

    const pct = Math.round((holdAccumMsRef.current / HOLD_REQUIRED_MS) * 100);
    setHoldProgressIfChanged(pct);

    if (holdAccumMsRef.current >= HOLD_REQUIRED_MS) {
      playTone("confirm");
      const bonus = 100 + Math.round(matchPercent * 0.5);
      advanceLetter(false, bonus);
    }
  }, [
    advanceLetter,
    handleRepeatLetter,
    landmarkData,
    matchPercent,
    playTone,
    setHoldProgressIfChanged,
  ]);

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60)
      .toString()
      .padStart(2, "0");
    const rem = (secs % 60).toString().padStart(2, "0");
    return `${mins}:${rem}`;
  };

  // Circular match gauge SVG geometry
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.min(100, matchPercent) / 100) * circumference;

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Action Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExitToLevels}
          className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-teal-700/40 hover:text-teal-800"
        >
          <ArrowLeft className="h-4 w-4" />
          All Levels
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700">
            <Clock className="h-4 w-4 text-teal-700" />
            <span>{formatTime(elapsedSeconds)}</span>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-terracotta-600/20 bg-terracotta-600/10 px-3.5 py-2 text-xs font-extrabold text-terracotta-700">
            <Trophy className="h-4 w-4" />
            <span>{score} pts</span>
          </div>
        </div>
      </div>

      {/* Main Split-Screen Gameplay Arena */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT CARD: Live Webcam + Hand Skeleton Overlay */}
        <div className="flex flex-col rounded-[2rem] border border-cream-300 bg-white p-4 shadow-soft sm:p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  handDetected
                    ? "bg-emerald-500"
                    : cameraReady
                      ? "bg-terracotta-500"
                      : "bg-slate-400"
                }`}
              />
              <span className="text-xs font-bold text-slate-700">
                {handDetected
                  ? "21 Landmarks Tracked Locally"
                  : "Show your hand in frame"}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-cream-200 px-3 py-1 text-[11px] font-semibold text-slate-600">
              <Waves className="h-3.5 w-3.5 text-teal-700" />
              <span>Wave horizontally to repeat</span>
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-cream-300 bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />

            <HandSkeletonCanvas
              landmarks={landmarkData?.rawLandmarks ?? null}
              matchPercent={matchPercent}
              mirrored
            />

            {/* Hold-to-confirm success flash */}
            <AnimatePresence>
              {justConfirmed && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-emerald-500/20 backdrop-blur-[1px]"
                >
                  <motion.div
                    initial={{ scale: 0.8 }}
                    animate={{ scale: 1 }}
                    className="flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-emerald-700 shadow-lg"
                  >
                    <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                    <span className="font-bangla text-2xl font-bold">
                      {targetLetter}
                    </span>
                    <span className="text-sm font-extrabold">Confirmed!</span>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Wave Reset Toast */}
            <AnimatePresence>
              {waveBanner && (
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-slate-900/85 px-4 py-1.5 text-xs font-bold text-white shadow-md"
                >
                  Wave detected — Letter reset!
                </motion.div>
              )}
            </AnimatePresence>

            {/* Calibration Hint Overlay */}
            {!handDetected && cameraReady && (
              <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/75 px-4 py-1.5 text-xs font-medium text-cream-100 backdrop-blur-sm">
                Center your {handPreference.toLowerCase()} hand in good light
              </div>
            )}
          </div>

          {/* Live Model Top-3 Predictions Strip + Debug Mirror Toggle */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cream-200 bg-cream-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-slate-500">
                Live BDSL49 Predictions:
              </span>
              {classification.top3.length > 0 ? (
                classification.top3.map((pred, idx) => {
                  const isTarget = pred.letter === targetLetter;
                  return (
                    <span
                      key={`${pred.classId}-${idx}`}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold ${
                        isTarget
                          ? "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30"
                          : "bg-white text-slate-700 ring-1 ring-cream-300"
                      }`}
                    >
                      <span className="font-bangla text-base">
                        {pred.letter}
                      </span>
                      <span>{Math.round(pred.confidence * 100)}%</span>
                    </span>
                  );
                })
              ) : (
                <span className="text-xs text-slate-400">
                  Awaiting hand landmarks...
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDebugFlipX((prev) => !prev)}
              aria-pressed={debugFlipX}
              title="Toggle X-coordinate mirroring before inference to test handedness orientation"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                debugFlipX
                  ? "border-terracotta-600/40 bg-terracotta-600/15 text-terracotta-700"
                  : "border-cream-300 bg-white text-slate-600 hover:border-teal-700/40 hover:text-teal-800"
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Debug Flip X: {debugFlipX ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>

        {/* RIGHT CARD: Target Bangla Word, Reference Handshape & Match % Gauge */}
        <div className="flex flex-col justify-between gap-5 rounded-[2rem] border border-cream-300 bg-white p-5 shadow-soft sm:p-6 lg:col-span-5">
          {/* Word Progress Header */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>
                {selectedWord
                  ? `Word Practice • Letter ${letterIndex + 1} of ${currentWord.letters.length}`
                  : `Word ${wordIndex + 1} of ${activeWords.length}`}
              </span>
              <span>
                {currentWord.pronunciation} — {currentWord.meaning}
              </span>
            </div>

            {/* Word Progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-cream-200">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-300"
                style={{
                  width: `${Math.round(
                    ((wordIndex + letterIndex / currentWord.letters.length) /
                      activeWords.length) *
                      100
                  )}%`,
                }}
              />
            </div>

            {/* Letter Tiles for Active Bangla Word */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {currentWord.letters.map((ch, idx) => {
                const isDone = idx < letterIndex;
                const isActive = idx === letterIndex;
                return (
                  <div
                    key={`${ch}-${idx}`}
                    className={`flex h-14 min-w-[3.25rem] items-center justify-center rounded-2xl border-2 px-3 font-bangla text-3xl font-bold transition ${
                      isDone
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700"
                        : isActive
                          ? "scale-105 border-terracotta-600 bg-terracotta-600/10 text-terracotta-700 shadow-sm"
                          : "border-cream-300 bg-cream-50 text-slate-400"
                    }`}
                  >
                    {ch}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Target Letter + Reference Handshape Card */}
          <div className="grid grid-cols-12 items-center gap-4 rounded-3xl border border-cream-200 bg-cream-50 p-4">
            <div className="col-span-5 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Target Letter
              </span>
              <span className="mt-1 font-bangla text-6xl font-bold leading-none text-teal-800">
                {targetLetter}
              </span>
              <span className="mt-2 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-slate-600 ring-1 ring-cream-300">
                {targetMeta?.romanized ?? ""}
              </span>
              <span
                title={
                  targetMeta?.twoHanded
                    ? "This BDSL49 sign uses two hands; keep your primary signing hand clear while single-hand tracking is active."
                    : "Single-hand sign in BDSL49."
                }
                className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  targetMeta?.twoHanded
                    ? "bg-terracotta-600/10 text-terracotta-700 ring-1 ring-terracotta-600/20"
                    : "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/25"
                }`}
              >
                {targetMeta?.twoHanded ? (
                  <>
                    <Users className="h-3 w-3" />
                    <span>Two-Handed Sign</span>
                  </>
                ) : (
                  <>
                    <Hand className="h-3 w-3" />
                    <span>Single-Hand Sign</span>
                  </>
                )}
              </span>
            </div>

            <div className="col-span-7 flex flex-col items-center">
              <div className="flex h-36 w-36 items-center justify-center rounded-2xl border border-cream-300 bg-white p-2 shadow-sm">
                <img
                  src={targetMeta?.svgPath ?? "/hands-svg/0.svg"}
                  alt={`Reference handshape for ${targetLetter}`}
                  className={`h-full w-full object-contain ${
                    handPreference === "LEFT" ? "-scale-x-100" : ""
                  }`}
                />
              </div>
              <p className="mt-2 text-center text-[11px] leading-snug text-slate-600">
                {targetMeta?.poseHint}
              </p>
            </div>
          </div>

          {/* Circular Match % Gauge & Hold-to-Confirm Meter */}
          <div className="flex items-center gap-5 rounded-3xl border border-cream-200 bg-cream-50/70 p-4">
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <svg className="h-28 w-28 -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="#E6DFD3"
                  strokeWidth="10"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={
                    matchPercent >= MATCH_THRESHOLD_PERCENT
                      ? "#10B981"
                      : matchPercent >= 55
                        ? "#EA580C"
                        : "#0F766E"
                  }
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-100"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-extrabold text-slate-900">
                  {matchPercent}%
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Match
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-slate-700">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta-600" />
                  Hold ≥ 85% for 1.0s
                </span>
                <span className="text-emerald-600">{holdProgress}%</span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-cream-200">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
              </div>

              <p className="text-[11px] text-slate-500">
                {matchPercent >= MATCH_THRESHOLD_PERCENT
                  ? "Great! Keep holding steady..."
                  : "Match the reference handshape to fill the confirmation ring."}
              </p>
            </div>
          </div>

          {/* Controls: Repeat & Skip Letter */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleRepeatLetter}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-cream-300 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:border-teal-700/40 hover:text-teal-800"
            >
              <RefreshCw className="h-4 w-4" />
              Repeat
            </button>

            <button
              type="button"
              onClick={() => {
                playTone("skip");
                advanceLetter(true, 0);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-terracotta-600/30 bg-terracotta-600/10 px-4 py-3 text-sm font-bold text-terracotta-700 transition hover:bg-terracotta-600 hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
              Skip Letter
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}