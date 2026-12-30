"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  FlipHorizontal2,
  Hand,
  MessageSquareQuote,
  RefreshCw,
  Shuffle,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  Waves,
  Zap,
} from "lucide-react";
import {
  getLetterMeta,
  isSupportedBdslLabel,
  normalizeBanglaLetter,
} from "@/data/bdslLevels";
import { useBdslClassifier } from "@/hooks/useBdslClassifier";
import {
  BdslSentence,
  BdslWord,
  ClassifierResult,
  HandPreference,
  LandmarkData,
  Level,
  LevelStats,
} from "@/types/game";
import { HorizontalWaveDetector } from "@/utils/gestureDetector";
import { HandSkeletonCanvas } from "@/components/HandSkeletonCanvas";
import { AvatarSignPlayer } from "@/components/AvatarSignPlayer";

// Memoized so the video reference player does not re-render on every
// prediction tick (matchPercent / holdProgress only).
const MemoizedAvatarSignPlayer = memo(AvatarSignPlayer);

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
/**
 * Confidence abstention gate (~0.80). The classifier must be reasonably
 * confident in the target letter before hold-to-confirm progress is allowed
 * to accumulate. Below this threshold the model "abstains": the sign is
 * treated as unconfirmed and hold progress decays. This prevents false
 * confirmations on ambiguous frames.
 */
const CONFIDENCE_ABSTENTION_THRESHOLD = 0.80;
/**
 * Throttle TF.js inference to ~10 FPS (every ~100ms) instead of every camera
 * frame (~30-60 FPS). Prevents the classifier from dominating the main thread.
 */
const PREDICTION_INTERVAL_MS = 100;
/**
 * Throttle React state updates for hold-to-confirm progress to ~150ms so the
 * confirmation ring doesn't force a re-render every camera frame.
 */
const HOLD_STATE_THROTTLE_MS = 150;

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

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

  const isSentenceMode =
    level.mode === "sentence" &&
    !selectedWord &&
    (level.sentences?.length ?? 0) > 0;
  const isSprintMode = level.mode === "sprint";
  const isMixedMode = level.mode === "mixed" && !selectedWord;
  const holdRequiredMs = level.holdDurationMs ?? HOLD_REQUIRED_MS;

  // Existing single-letter / word state (preserved intact for Levels 1-8 and word picks)
  const [mixedWords, setMixedWords] = useState<BdslWord[]>(() => level.words);
  useEffect(() => {
    if (isMixedMode) {
      setMixedWords(shuffleArray(level.words));
    } else {
      setMixedWords(level.words);
    }
  }, [isMixedMode, level.words]);

  const [wordIndex, setWordIndex] = useState(0);
  const [letterIndex, setLetterIndex] = useState(0);

  // Separate sentenceQueue & currentStepIndex state for Level 9 Guided Sequence
  const [fastDemoOnly, setFastDemoOnly] = useState(false);
  const sentenceQueue = useMemo<BdslSentence[]>(() => {
    const all = level.sentences ?? [];
    if (!fastDemoOnly) return all;
    const fast = all.filter((s) => s.demoFast);
    return fast.length > 0 ? fast : all;
  }, [fastDemoOnly, level.sentences]);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [completedSentenceBanner, setCompletedSentenceBanner] =
    useState<BdslSentence | null>(null);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [holdProgress, setHoldProgress] = useState(0);
  const [lettersMatched, setLettersMatched] = useState(0);
  const [lettersSkipped, setLettersSkipped] = useState(0);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [waveBanner, setWaveBanner] = useState(false);
  const [mirrorVerified, setMirrorVerified] = useState(false);

  const holdAccumMsRef = useRef(0);
  const lastFrameTsRef = useRef<number | null>(null);
  const lastHoldPctRef = useRef(0);
  const lockAdvanceRef = useRef(false);
  const scoreRef = useRef(0);
  const streakRef = useRef(0);
  const maxStreakRef = useRef(0);
  const matchedRef = useRef(0);
  const skippedRef = useRef(0);
  const elapsedRef = useRef(0);
  const waveDetectorRef = useRef(new HorizontalWaveDetector());
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Refs for throttled inference and state updates (avoid re-subscribing
  // effects on every camera frame).
  const landmarkDataRef = useRef(landmarkData);
  landmarkDataRef.current = landmarkData;
  const classificationRef = useRef<ClassifierResult>({
    topPrediction: null,
    top3: [],
    targetConfidence: 0,
    mode: modelMode,
  });
  const lastInferTimeRef = useRef(0);
  const lastHoldStateTimeRef = useRef(0);

  // Throttled hold-progress state update: only writes React state at most
  // every HOLD_STATE_THROTTLE_MS and only when the value meaningfully changed.
  const setHoldProgressThrottled = useCallback((nextPct: number) => {
    const now = performance.now();
    if (
      lastHoldPctRef.current === nextPct &&
      now - lastHoldStateTimeRef.current < HOLD_STATE_THROTTLE_MS
    ) {
      return;
    }
    lastHoldPctRef.current = nextPct;
    lastHoldStateTimeRef.current = now;
    setHoldProgress(nextPct);
  }, []);

  const activeWords = useMemo(
    () => (selectedWord ? [selectedWord] : mixedWords),
    [selectedWord, mixedWords]
  );

  const activeSentence = isSentenceMode
    ? sentenceQueue[sentenceIndex] ?? sentenceQueue[0]
    : null;
  const currentWord = activeWords[wordIndex] ?? activeWords[0];

  const targetLetter = useMemo(() => {
    if (isSentenceMode && activeSentence) {
      return normalizeBanglaLetter(
        activeSentence.sequence[currentStepIndex] ?? "অ"
      );
    }
    return normalizeBanglaLetter(currentWord?.letters[letterIndex] ?? "অ");
  }, [activeSentence, currentStepIndex, currentWord, isSentenceMode, letterIndex]);

  const targetLetterRef = useRef(targetLetter);
  targetLetterRef.current = targetLetter;

  const targetMeta = getLetterMeta(targetLetter);
  const isTargetLabelSupported =
    isSupportedBdslLabel(targetLetter) && Boolean(targetMeta);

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
      setHoldProgressThrottled(0);

      let sprintBonus = 0;
      if (wasSkipped) {
        skippedRef.current += 1;
        setLettersSkipped(skippedRef.current);
        streakRef.current = 0;
        setStreak(0);
      } else {
        matchedRef.current += 1;
        setLettersMatched(matchedRef.current);
        streakRef.current += 1;
        if (streakRef.current > maxStreakRef.current) {
          maxStreakRef.current = streakRef.current;
        }
        setStreak(streakRef.current);
        sprintBonus = isSprintMode ? Math.min(90, streakRef.current * 15) : 0;
        scoreRef.current += earnedPoints + sprintBonus;
        setScore(scoreRef.current);
      }

      // Level 9 Guided Sentence Builder progression
      if (isSentenceMode && activeSentence) {
        const isLastStepOfSentence =
          currentStepIndex >= activeSentence.sequence.length - 1;
        const isLastSentence = sentenceIndex >= sentenceQueue.length - 1;

        if (!wasSkipped) {
          setJustConfirmed(true);
        }

        const stepDelay = wasSkipped ? 120 : 420;
        window.setTimeout(() => {
          setJustConfirmed(false);

          if (isLastStepOfSentence) {
            setCompletedSentenceBanner(activeSentence);
            window.setTimeout(() => {
              setCompletedSentenceBanner(null);
              lockAdvanceRef.current = false;

              if (isLastSentence) {
                const totalAttempts = matchedRef.current + skippedRef.current;
                const accuracyPercent =
                  totalAttempts > 0
                    ? Math.round((matchedRef.current / totalAttempts) * 100)
                    : 100;
                onLevelCompleteRef.current({
                  levelId: level.id,
                  score: scoreRef.current,
                  elapsedSeconds: elapsedRef.current,
                  wordsCompleted: sentenceQueue.length,
                  lettersMatched: matchedRef.current,
                  lettersSkipped: skippedRef.current,
                  accuracyPercent,
                  sentencesCompleted: sentenceQueue.length,
                  maxStreak: maxStreakRef.current,
                });
              } else {
                setSentenceIndex((s) => s + 1);
                setCurrentStepIndex(0);
              }
            }, 1150);
            return;
          }

          lockAdvanceRef.current = false;
          setCurrentStepIndex((idx) => idx + 1);
        }, stepDelay);
        return;
      }

      // Standard word / letter / sprint / mixed progression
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
            maxStreak: isSprintMode ? maxStreakRef.current : undefined,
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
    [
      activeSentence,
      activeWords,
      currentStepIndex,
      isSentenceMode,
      isSprintMode,
      letterIndex,
      level.id,
      sentenceIndex,
      sentenceQueue.length,
      setHoldProgressThrottled,
      wordIndex,
    ]
  );

  const handleRepeatLetter = useCallback(() => {
    holdAccumMsRef.current = 0;
    lastFrameTsRef.current = null;
    setHoldProgressThrottled(0);
    playTone("reset");
  }, [playTone, setHoldProgressThrottled]);

  // Throttled live classification state. TF.js inference runs at most once
  // every PREDICTION_INTERVAL_MS (~100ms) via an rAF loop, so the classifier
  // doesn't dominate the main thread on every camera frame.
  const [classification, setClassification] = useState<ClassifierResult>({
    topPrediction: null,
    top3: [],
    targetConfidence: 0,
    mode: modelMode,
  });

  useEffect(() => {
    let raf: number | null = null;
    const loop = (now: number) => {
      const ld = landmarkDataRef.current;
      if (!ld || !isTargetLabelSupported) {
        raf = requestAnimationFrame(loop);
        return;
      }
      if (now - lastInferTimeRef.current >= PREDICTION_INTERVAL_MS) {
        lastInferTimeRef.current = now;
        const result = classify(ld, targetLetterRef.current);
        const prevMatch = Math.round(
          classificationRef.current.targetConfidence * 100
        );
        const nextMatch = Math.round(result.targetConfidence * 100);
        if (
          Math.abs(nextMatch - prevMatch) >= 1 ||
          result.mode !== classificationRef.current.mode
        ) {
          setClassification(result);
        }
        classificationRef.current = result;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [classify, isTargetLabelSupported]);

  const matchPercent = Math.round(classification.targetConfidence * 100);
  const isConfident =
    classification.targetConfidence >= CONFIDENCE_ABSTENTION_THRESHOLD;

  useEffect(() => {
    if (!landmarkData || !isTargetLabelSupported) {
      holdAccumMsRef.current = Math.max(0, holdAccumMsRef.current - 60);
      lastFrameTsRef.current = null;
      setHoldProgressThrottled(
        Math.round((holdAccumMsRef.current / holdRequiredMs) * 100)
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

    const holdAllowed =
      isConfident && matchPercent >= MATCH_THRESHOLD_PERCENT;
    if (holdAllowed) {
      holdAccumMsRef.current = Math.min(
        holdRequiredMs,
        holdAccumMsRef.current + dt
      );
    } else {
      holdAccumMsRef.current = Math.max(
        0,
        holdAccumMsRef.current - dt * 1.35
      );
    }

    const pct = Math.round((holdAccumMsRef.current / holdRequiredMs) * 100);
    setHoldProgressThrottled(pct);

    if (holdAccumMsRef.current >= holdRequiredMs) {
      playTone("confirm");
      const bonus = 100 + Math.round(matchPercent * 0.5);
      advanceLetter(false, bonus);
    }
  }, [
    advanceLetter,
    handleRepeatLetter,
    holdRequiredMs,
    isTargetLabelSupported,
    landmarkData,
    matchPercent,
    isConfident,
    playTone,
    setHoldProgressThrottled,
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
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExitToLevels}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-4 py-2 text-xs font-bold text-[#F8FAFC] transition hover:border-orange-500/40 hover:text-orange-400"
          >
            <ArrowLeft className="h-4 w-4" />
            All Levels
          </button>

          {isSentenceMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1.5 text-xs font-bold text-teal-400">
              <MessageSquareQuote className="h-3.5 w-3.5" />
              Guided Sequence (Step-by-Step Fingerspelling)
            </span>
          )}

          {isSprintMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-3.5 py-1.5 text-xs font-bold text-orange-400">
              <Zap className="h-3.5 w-3.5" />
              Sprint 0.55s Hold
            </span>
          )}

          {isMixedMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1.5 text-xs font-bold text-teal-400">
              <Shuffle className="h-3.5 w-3.5" />
              Shuffled Mixed Recall
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSprintMode && (
            <div className="flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/15 px-3.5 py-2 text-xs font-extrabold text-orange-400">
              <Flame className="h-4 w-4" />
              <span>Streak: {streak}x</span>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-4 py-2 text-xs font-bold text-[#F8FAFC]">
            <Clock className="h-4 w-4 text-teal-400" />
            <span>{formatTime(elapsedSeconds)}</span>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-extrabold text-orange-400">
            <Trophy className="h-4 w-4" />
            <span>{score} pts</span>
          </div>
        </div>
      </div>

      {/* Main Split-Screen Gameplay Arena */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT CARD: Live Webcam + Hand Skeleton Overlay */}
        <div className="flex flex-col rounded-[2rem] border border-white/[0.08] bg-[#11161F]/90 p-4 shadow-soft backdrop-blur-md sm:p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  handDetected
                    ? "bg-emerald-400 shadow-[0_0_8px_#10B981]"
                    : cameraReady
                      ? "bg-orange-400"
                      : "bg-slate-500"
                }`}
              />
              <span className="text-xs font-bold text-[#F8FAFC]">
                {handDetected
                  ? "21 Landmarks Tracked Locally"
                  : "Show your hand in frame"}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0A0D12] px-3 py-1 text-[11px] font-semibold text-[#94A3B8]">
              <Waves className="h-3.5 w-3.5 text-teal-400" />
              <span>Wave horizontally to repeat</span>
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-white/[0.1] bg-[#06080B]">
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
                    className="flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-[#11161F] px-5 py-3 text-emerald-400 shadow-glow-teal"
                  >
                    <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                    <span className="font-bangla text-2xl font-bold text-[#F8FAFC]">
                      {targetLetter}
                    </span>
                    <span className="text-sm font-extrabold">Confirmed!</span>
                    <span className="text-orange-400 animate-pulse">✦</span>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Full Bangla Sentence Completion Banner (Level 9) */}
            <AnimatePresence>
              {completedSentenceBanner && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0A0D12]/80 p-6 backdrop-blur-sm"
                >
                  <div className="max-w-md rounded-3xl border border-emerald-500/50 bg-[#11161F] p-6 text-center shadow-glow-teal">
                    <CheckCircle2 className="mx-auto mb-2 h-9 w-9 text-emerald-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      Guided Sequence Complete!
                    </span>
                    <p className="mt-2 font-bangla text-3xl font-bold text-[#F8FAFC]">
                      {completedSentenceBanner.bangla}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-teal-400">
                      {completedSentenceBanner.transliteration} —{" "}
                      {completedSentenceBanner.english}
                    </p>
                  </div>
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
                  className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full border border-white/15 bg-[#0A0D12]/90 px-4 py-1.5 text-xs font-bold text-[#F8FAFC] shadow-md"
                >
                  Wave detected — Letter reset!
                </motion.div>
              )}
            </AnimatePresence>

            {/* Calibration Hint Overlay */}
            {!handDetected && cameraReady && (
              <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-[#0A0D12]/85 px-4 py-1.5 text-xs font-medium text-[#F8FAFC] backdrop-blur-sm">
                Center your {handPreference.toLowerCase()} hand in good light
              </div>
            )}
          </div>

          {/* Live Model Top-3 Predictions Strip + Debug Mirror Toggle */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0A0D12]/85 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold text-[#94A3B8]">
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
                          ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                          : "border border-white/[0.08] bg-[#11161F] text-[#F8FAFC]"
                      }`}
                    >
                      <span className="font-bangla text-base">
                        {pred.letter}
                      </span>
                      <span
                        className={
                          isTarget ? "text-emerald-400" : "text-[#94A3B8]"
                        }
                      >
                        {Math.round(pred.confidence * 100)}%
                      </span>
                    </span>
                  );
                })
              ) : (
                <span className="text-xs text-[#94A3B8]">
                  Awaiting hand landmarks...
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDebugFlipX((prev) => !prev)}
              aria-pressed={debugFlipX}
              title="Toggle X-coordinate mirroring before inference to test handedness orientation"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                debugFlipX
                  ? "border-orange-500 bg-orange-500/15 text-orange-400 shadow-[0_0_14px_-3px_rgba(249,115,22,0.45)]"
                  : "border-white/[0.08] bg-[#11161F] text-[#94A3B8] hover:border-orange-500/40 hover:text-[#F8FAFC]"
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Debug Flip X: {debugFlipX ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>

        {/* RIGHT CARD: Target Bangla Word / Guided Sequence, Reference Handshape & Match % Gauge */}
        <div className="flex flex-col justify-between gap-4 rounded-[2rem] border border-white/[0.08] bg-[#11161F]/90 p-5 shadow-soft backdrop-blur-md sm:p-6 lg:col-span-5">
          {/* Level 8 Mixed & Mirror Calibration Strip */}
          {isMixedMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-500/25 bg-teal-500/10 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <FlipHorizontal2 className="h-4 w-4 text-teal-400" />
                <span className="font-bold text-[#F8FAFC]">
                  Mirror Check ({handPreference})
                </span>
                <span className="text-[#94A3B8]">
                  • Flip X {debugFlipX ? "ON" : "OFF"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDebugFlipX((v) => !v)}
                  className="rounded-full border border-white/15 bg-[#0A0D12] px-2.5 py-1 text-[11px] font-bold text-orange-400 hover:border-orange-500/50"
                >
                  Toggle Flip X
                </button>
                <button
                  type="button"
                  onClick={() => setMirrorVerified(true)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    mirrorVerified
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-teal-500/20 text-teal-300 hover:bg-teal-500/30"
                  }`}
                >
                  {mirrorVerified ? "Verified ✓" : "Verify Hand"}
                </button>
              </div>
            </div>
          )}

          {/* Level 9 Guided Sentence Controls & Fast Demo Filter */}
          {isSentenceMode && activeSentence && (
            <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#0A0D12]/80 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-400">
                  Sequence {sentenceIndex + 1} of {sentenceQueue.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFastDemoOnly((prev) => !prev);
                    setSentenceIndex(0);
                    setCurrentStepIndex(0);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    fastDemoOnly
                      ? "border-orange-500 bg-orange-500/15 text-orange-400"
                      : "border-white/[0.08] bg-[#11161F] text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  {fastDemoOnly ? "Fast Demo Phrases: ON" : "Fast Demo Filter"}
                </button>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <p className="font-bangla text-2xl font-bold text-[#F8FAFC]">
                  {activeSentence.bangla}
                </p>
                <span className="text-xs font-semibold text-[#94A3B8]">
                  {activeSentence.english}
                </span>
              </div>

              {activeSentence.note && (
                <p className="text-[11px] text-[#94A3B8]">
                  {activeSentence.note}
                </p>
              )}
            </div>
          )}

          {/* Word / Sequence Progress Header */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#94A3B8]">
              <span>
                {isSentenceMode && activeSentence
                  ? `Step ${currentStepIndex + 1} of ${activeSentence.sequence.length}`
                  : selectedWord
                    ? `Word Practice • Letter ${letterIndex + 1} of ${currentWord.letters.length}`
                    : `Word ${wordIndex + 1} of ${activeWords.length}`}
              </span>
              <span className="text-[#F8FAFC]">
                {isSentenceMode && activeSentence
                  ? activeSentence.transliteration
                  : `${currentWord.pronunciation} — `}
                {!isSentenceMode && (
                  <span className="text-[#94A3B8]">{currentWord.meaning}</span>
                )}
              </span>
            </div>

            {/* Progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-orange-500 to-teal-400 transition-all duration-300"
                style={{
                  width: `${
                    isSentenceMode && activeSentence
                      ? Math.round(
                          ((sentenceIndex +
                            currentStepIndex /
                              Math.max(1, activeSentence.sequence.length)) /
                            Math.max(1, sentenceQueue.length)) *
                            100
                        )
                      : Math.round(
                          ((wordIndex +
                            letterIndex /
                              Math.max(1, currentWord.letters.length)) /
                            Math.max(1, activeWords.length)) *
                            100
                        )
                  }%`,
                }}
              />
            </div>

            {/* Letter Tiles for Active Bangla Word or Sentence Sequence */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {(isSentenceMode && activeSentence
                ? activeSentence.sequence
                : currentWord.letters
              ).map((ch, idx) => {
                const activeIdx = isSentenceMode ? currentStepIndex : letterIndex;
                const isDone = idx < activeIdx;
                const isActive = idx === activeIdx;
                return (
                  <div
                    key={`${ch}-${idx}`}
                    className={`flex h-12 min-w-[2.75rem] items-center justify-center rounded-2xl border-2 px-2.5 font-bangla text-2xl font-bold transition ${
                      isDone
                        ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400"
                        : isActive
                          ? "scale-105 border-orange-500 bg-orange-500/15 text-orange-400 shadow-glow-orange"
                          : "border-white/[0.08] bg-[#0A0D12]/80 text-slate-500"
                    }`}
                  >
                    {ch}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Non-blocking Missing-Label Guard Fallback */}
          {!isTargetLabelSupported && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-orange-500/15 p-3.5 text-xs">
              <div className="flex items-center gap-2 text-orange-300">
                <AlertTriangle className="h-4 w-4 shrink-0 text-orange-400" />
                <span>
                  Label &ldquo;{targetLetter}&rdquo; is not in{" "}
                  <code>class_labels.json</code>. Skip to continue safely.
                </span>
              </div>
              <button
                type="button"
                onClick={() => advanceLetter(true, 0)}
                className="shrink-0 rounded-xl bg-orange-500 px-3 py-1.5 font-bold text-white hover:bg-orange-600"
              >
                Skip Step
              </button>
            </div>
          )}

          {/* Active Target Letter + Reference Handshape Card */}
          <div className="grid grid-cols-12 items-center gap-4 rounded-3xl border border-white/[0.08] bg-[#0A0D12]/85 p-4">
            <div className="col-span-5 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                Target Letter
              </span>
              <span className="mt-1 font-bangla text-6xl font-bold leading-none text-[#F8FAFC]">
                {targetLetter}
              </span>
              <span className="mt-2 rounded-full border border-white/[0.08] bg-[#11161F] px-2.5 py-0.5 text-xs font-bold text-[#94A3B8]">
                {targetMeta?.romanized ?? "Unsupported"}
              </span>
              {targetMeta && (
                <span
                  title={
                    targetMeta.twoHanded
                      ? "This BDSL49 sign uses two hands; keep your primary signing hand clear while single-hand tracking is active."
                      : "Single-hand sign in BDSL49."
                  }
                  className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    targetMeta.twoHanded
                      ? "border-orange-500/30 bg-orange-500/10 text-orange-400"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  }`}
                >
                  {targetMeta.twoHanded ? (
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
              )}
            </div>

            <div className="col-span-7 flex flex-col items-center">
              <div className="flex h-36 w-36 items-center justify-center rounded-2xl border border-white/15 bg-[#F8FAFC]/95 p-2 shadow-card">
                <img
                  src={targetMeta?.svgPath ?? "/hands-svg/0.svg"}
                  alt={`Reference handshape for ${targetLetter}`}
                  className={`h-full w-full object-contain ${
                    handPreference === "LEFT" ? "-scale-x-100" : ""
                  }`}
                />
              </div>
              <p className="mt-2 text-center text-[11px] leading-snug text-[#94A3B8]">
                {targetMeta?.poseHint ??
                  "Label missing from model; use Skip Step above."}
              </p>
            </div>
          </div>

          {/* Avatar Sign Player — BDSL49 Landmark Reference Player */}
          <MemoizedAvatarSignPlayer
            targetLetter={targetLetter}
            currentStepIndex={currentStepIndex}
            sequence={isSentenceMode && activeSentence ? activeSentence.sequence : undefined}
            handPreference={handPreference}
          />

          {/* Circular Match % Gauge & Hold-to-Confirm Meter */}
          <div className="flex items-center gap-5 rounded-3xl border border-white/[0.08] bg-[#0A0D12]/85 p-4">
            <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
              <svg className="h-28 w-28 -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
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
                        ? "#F97316"
                        : "#14B8A6"
                  }
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-100"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-extrabold text-[#F8FAFC]">
                  {matchPercent}%
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  Match
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-[#F8FAFC]">
                  <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                  Hold ≥ 85% for{" "}
                  {(holdRequiredMs / 1000).toFixed(
                    holdRequiredMs < 1000 ? 2 : 1
                  )}
                  s
                </span>
                <span className="text-emerald-400">{holdProgress}%</span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-400 transition-all duration-75"
                  style={{ width: `${holdProgress}%` }}
                />
              </div>

              {handDetected && landmarkData && !isConfident ? (
                <p className="text-[11px] font-bold text-orange-400">
                  <AlertTriangle className="h-3 w-3 inline mr-1" />
                  Low confidence — model abstaining ({Math.round(
                    classification.targetConfidence * 100
                  )}% confidence, below the 80% gate)
                </p>
              ) : (
                <p className="text-[11px] text-[#94A3B8]">
                  {matchPercent >= MATCH_THRESHOLD_PERCENT
                    ? "Great! Keep holding steady..."
                    : "Match the reference handshape to fill the confirmation ring."}
                </p>
              )}
            </div>
          </div>

          {/* Controls: Repeat & Skip Letter */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleRepeatLetter}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0A0D12] px-4 py-3 text-sm font-bold text-[#F8FAFC] transition hover:border-teal-500/40 hover:text-teal-400"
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
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-orange-500/35 bg-orange-500/10 px-4 py-3 text-sm font-bold text-orange-400 transition hover:bg-orange-500 hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
              Skip {isSentenceMode ? "Step" : "Letter"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
