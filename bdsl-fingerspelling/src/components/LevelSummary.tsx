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
        className="rounded-[2rem] border border-cream-300 bg-white p-7 text-center shadow-soft sm:p-10"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-500/15 text-emerald-600">
          <Award className="h-9 w-9" />
        </div>

        <span className="mt-4 inline-block rounded-full bg-teal-700/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-800">
          Level {level.id} Completed
        </span>
        <h2 className="mt-2 text-3xl font-extrabold text-slate-900">
          অসাধারণ! Level Complete
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          You finished <span className="font-semibold">{level.title}</span> (
          {stats.wordsCompleted} Bangla words).
        </p>

        {/* Summary Metrics Grid */}
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-cream-200 bg-cream-50 p-4">
            <Award className="mx-auto mb-1.5 h-5 w-5 text-terracotta-600" />
            <div className="text-2xl font-extrabold text-slate-900">
              {stats.score}
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Total Points
            </div>
          </div>

          <div className="rounded-2xl border border-cream-200 bg-cream-50 p-4">
            <Clock className="mx-auto mb-1.5 h-5 w-5 text-teal-700" />
            <div className="text-2xl font-extrabold text-slate-900">
              {mins}:{secs}
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Elapsed Time
            </div>
          </div>

          <div className="rounded-2xl border border-cream-200 bg-cream-50 p-4">
            <Target className="mx-auto mb-1.5 h-5 w-5 text-emerald-500" />
            <div className="text-2xl font-extrabold text-slate-900">
              {stats.accuracyPercent}%
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Accuracy ({stats.lettersMatched} matched / {stats.lettersSkipped}{" "}
              skipped)
            </div>
          </div>
        </div>

        {/* Practiced Letters Recap */}
        <div className="mt-6 rounded-2xl border border-cream-200 bg-cream-50/70 p-4">
          <div className="mb-2 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>Bangla Letters Practiced in This Level</span>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {level.letters.map((char) => (
              <span
                key={char}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-cream-300 bg-white font-bangla text-xl font-bold text-teal-800"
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
            className="inline-flex items-center gap-2 rounded-2xl border border-cream-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 transition hover:border-teal-700/40 hover:text-teal-800"
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </button>

          <button
            type="button"
            onClick={onAllLevels}
            className="inline-flex items-center gap-2 rounded-2xl border border-cream-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 transition hover:border-teal-700/40 hover:text-teal-800"
          >
            <LayoutGrid className="h-4 w-4" />
            All Levels
          </button>

          {hasNextLevel && (
            <button
              type="button"
              onClick={onNextLevel}
              className="inline-flex items-center gap-2 rounded-2xl bg-teal-700 px-6 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-teal-800"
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
