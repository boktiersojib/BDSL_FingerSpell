"use client";

import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  LayoutGrid,
  RotateCcw,
  Target,
} from "lucide-react";
import { Level, LevelStats } from "@/types/game";

interface LevelSummaryProps {
  level: Level;
  stats: LevelStats;
  hasNextLevel: boolean;
  onRetry: () => void;
  onNextLevel: () => void;
  onAllLevels: () => void;
}

export function LevelSummary({
  level,
  stats,
  hasNextLevel,
  onRetry,
  onNextLevel,
  onAllLevels,
}: LevelSummaryProps) {
  const mins = Math.floor(stats.elapsedSeconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = (stats.elapsedSeconds % 60).toString().padStart(2, "0");

  return (
    <section className="mx-auto flex min-h-[calc(100vh-72px)] max-w-3xl flex-col justify-center px-4 py-10 sm:px-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="rounded-[2rem] border border-white/[0.08] bg-[#11161F]/90 p-7 text-center shadow-soft backdrop-blur-md sm:p-10"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400 shadow-glow-teal">
          <Award className="h-9 w-9" />
        </div>

        <span className="mt-4 inline-block rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-teal-400">
          Level {level.id} Completed
        </span>
        <h2 className="mt-2 text-3xl font-extrabold text-[#F8FAFC]">
          অসাধারণ! Level Complete
        </h2>
        <p className="mt-1 text-sm text-[#94A3B8]">
          You finished{" "}
          <span className="font-semibold text-[#F8FAFC]">{level.title}</span> (
          {stats.wordsCompleted}{" "}
          {stats.wordsCompleted === 1 ? "Bangla word" : "Bangla words"}).
        </p>

        {/* Summary Metrics Grid */}
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0A0D12]/85 p-4">
            <Award className="mx-auto mb-1.5 h-5 w-5 text-orange-400" />
            <div className="text-2xl font-extrabold text-[#F8FAFC]">
              {stats.score}
            </div>
            <div className="text-xs font-semibold text-[#94A3B8]">
              Total Points
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0A0D12]/85 p-4">
            <Clock className="mx-auto mb-1.5 h-5 w-5 text-teal-400" />
            <div className="text-2xl font-extrabold text-[#F8FAFC]">
              {mins}:{secs}
            </div>
            <div className="text-xs font-semibold text-[#94A3B8]">
              Elapsed Time
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0A0D12]/85 p-4">
            <Target className="mx-auto mb-1.5 h-5 w-5 text-emerald-400" />
            <div className="text-2xl font-extrabold text-[#F8FAFC]">
              {stats.accuracyPercent}%
            </div>
            <div className="text-xs font-semibold text-[#94A3B8]">
              Accuracy ({stats.lettersMatched} matched / {stats.lettersSkipped}{" "}
              skipped)
            </div>
          </div>
        </div>

        {/* Practiced Letters Recap */}
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#0A0D12]/70 p-4">
          {typeof stats.sentencesCompleted === "number" &&
            stats.sentencesCompleted > 0 && (
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1 text-xs font-bold text-teal-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {stats.sentencesCompleted}{" "}
                  {stats.sentencesCompleted === 1
                    ? "Guided Sequence"
                    : "Guided Sequences"}{" "}
                  Completed
                </span>
              </div>
            )}
          {typeof stats.maxStreak === "number" && stats.maxStreak > 1 && (
            <div className="mb-3 ml-2 inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-bold text-orange-400">
              <span>Best Sprint Streak: {stats.maxStreak}x</span>
            </div>
          )}
          <div className="mb-2 flex items-center justify-center gap-1.5 text-xs font-bold text-[#94A3B8]">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>Bangla Letters Practiced in This Level</span>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {level.letters.map((char) => (
              <span
                key={char}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#11161F] font-bangla text-xl font-bold text-teal-400"
              >
                {char}
              </span>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0A0D12] px-5 py-3 text-sm font-bold text-[#F8FAFC] transition hover:border-teal-500/40 hover:text-teal-400"
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </button>

          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#0A0D12]/60 px-5 py-3 text-sm font-bold text-[#CBD5E1] transition hover:border-orange-500/50 hover:text-orange-400"
          >
            <Target className="h-4 w-4" />
            <span>Replay Weakest Letter</span>
          </button>

          <button
            type="button"
            onClick={onAllLevels}
            className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0A0D12] px-5 py-3 text-sm font-bold text-[#F8FAFC] transition hover:border-orange-500/40 hover:text-orange-400"
          >
            <LayoutGrid className="h-4 w-4" />
            All Levels
          </button>

          {hasNextLevel && (
            <button
              type="button"
              onClick={onNextLevel}
              className="inline-flex items-center gap-2 rounded-2xl bg-orange-500 px-6 py-3 text-sm font-bold text-white shadow-glow-orange transition hover:bg-orange-600"
            >
              <span>Next Level</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </motion.div>
    </section>
  );
}
