"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Hand,
  Lock,
  Play,
  Unlock,
  X,
} from "lucide-react";
import {
  BDSL_LEVELS,
  getLetterMeta,
  getWordsForLetter,
} from "@/data/bdslLevels";
import { BdslWord, HandPreference, LevelStats } from "@/types/game";

interface LevelGridProps {
  unlockedUpToLevel: number;
  completedLevels: Record<number, LevelStats>;
  handPreference: HandPreference;
  onSelectLevel: (levelId: number) => void;
  onSelectWord: (levelId: number, word: BdslWord) => void;
  onChangeHand: () => void;
}

export function LevelGrid({
  unlockedUpToLevel,
  completedLevels,
  handPreference,
  onSelectLevel,
  onSelectWord,
  onChangeHand,
}: LevelGridProps) {
  const [exploreAll, setExploreAll] = useState(false);
  const [selectedLetter, setSelectedLetter] = useState<{
    levelId: number;
    letter: string;
  } | null>(null);

  const handleToggleLetter = (levelId: number, letter: string) => {
    setSelectedLetter((prev) =>
      prev && prev.levelId === levelId && prev.letter === letter
        ? null
        : { levelId, letter }
    );
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-block rounded-full bg-teal-700/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-teal-800">
            Curriculum • 37 BDSL49 Alphabet Classes
          </span>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Select a Practice Level
          </h2>
          <p className="mt-1 font-bangla text-base text-slate-600">
            ধাপে ধাপে বাংলা বর্ণমালা ও শব্দ অনুশীলন করুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onChangeHand}
            className="inline-flex items-center gap-2 rounded-xl border border-cream-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:border-teal-700/40"
          >
            <Hand className="h-4 w-4 text-teal-700" />
            <span>Hand: {handPreference}</span>
          </button>

          <button
            type="button"
            onClick={() => setExploreAll((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${
              exploreAll
                ? "border-terracotta-600/30 bg-terracotta-600/10 text-terracotta-700"
                : "border-cream-300 bg-white text-slate-700 hover:border-teal-700/40"
            }`}
          >
            <Unlock className="h-3.5 w-3.5" />
            <span>{exploreAll ? "All Levels Unlocked" : "Unlock All Levels"}</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {BDSL_LEVELS.map((level, idx) => {
          const isUnlocked = exploreAll || level.id <= unlockedUpToLevel;
          const stats = completedLevels[level.id];
          const isTeal = level.accentColor === "teal";

          return (
            <motion.div
              key={level.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.06 }}
              className={`relative flex flex-col justify-between rounded-[1.75rem] border-2 bg-white p-6 shadow-card transition ${
                isUnlocked
                  ? "border-cream-300 hover:border-teal-700/50 hover:shadow-soft"
                  : "border-cream-200 bg-cream-50/70 opacity-80"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        isTeal
                          ? "bg-teal-700/10 text-teal-800"
                          : "bg-terracotta-600/10 text-terracotta-700"
                      }`}
                    >
                      Level {level.id} • {level.subtitle}
                    </span>
                    <h3 className="mt-3 text-xl font-extrabold text-slate-900">
                      {level.title}
                    </h3>
                    <p className="font-bangla text-sm font-semibold text-teal-700">
                      {level.banglaTitle}
                    </p>
                  </div>

                  {stats ? (
                    <div className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{stats.score} pts</span>
                    </div>
                  ) : !isUnlocked ? (
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cream-200 text-slate-500">
                      <Lock className="h-4 w-4" />
                    </div>
                  ) : null}
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {level.description}
                </p>

                {/* Unlocked Bangla Letters in this Level */}
                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Focus Letters ({level.letters.length})
                    </span>
                    {isUnlocked && (
                      <span className="text-[11px] font-medium text-teal-700">
                        Tap a letter to choose a word
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {level.letters.map((char) => {
                      const isLetterActive =
                        selectedLetter?.levelId === level.id &&
                        selectedLetter?.letter === char;
                      return (
                        <button
                          key={char}
                          type="button"
                          disabled={!isUnlocked}
                          onClick={() => handleToggleLetter(level.id, char)}
                          aria-pressed={isLetterActive}
                          className={`flex h-10 w-10 items-center justify-center rounded-xl border font-bangla text-xl font-bold transition ${
                            isLetterActive
                              ? isTeal
                                ? "border-teal-700 bg-teal-700 text-white shadow-sm ring-2 ring-teal-700/20"
                                : "border-terracotta-600 bg-terracotta-600 text-white shadow-sm ring-2 ring-terracotta-600/20"
                              : isUnlocked
                                ? "border-cream-300 bg-cream-50 text-slate-800 hover:border-teal-700/50 hover:bg-white hover:text-teal-800"
                                : "cursor-not-allowed border-cream-200 bg-cream-50 text-slate-400"
                          }`}
                        >
                          {char}
                        </button>
                      );
                    })}
                  </div>

                  {/* Words Using Selected Letter */}
                  <AnimatePresence initial={false}>
                    {isUnlocked && selectedLetter?.levelId === level.id && (
                      <motion.div
                        key={`${level.id}-${selectedLetter.letter}`}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 rounded-2xl border border-cream-300 bg-cream-50/90 p-3.5">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white font-bangla text-base font-bold text-teal-800 ring-1 ring-cream-300">
                                {selectedLetter.letter}
                              </span>
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-bold text-slate-800">
                                    Words with &ldquo;{selectedLetter.letter}&rdquo;
                                  </p>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      getLetterMeta(selectedLetter.letter)?.twoHanded
                                        ? "bg-terracotta-600/10 text-terracotta-700"
                                        : "bg-emerald-500/15 text-emerald-700"
                                    }`}
                                  >
                                    {getLetterMeta(selectedLetter.letter)?.twoHanded
                                      ? "2-Hand Sign"
                                      : "1-Hand Sign"}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  {getLetterMeta(selectedLetter.letter)?.romanized ??
                                    ""}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedLetter(null)}
                              aria-label="Close word list"
                              className="rounded-lg p-1 text-slate-400 transition hover:bg-cream-200 hover:text-slate-700"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            {getWordsForLetter(
                              selectedLetter.letter,
                              level.id
                            ).map((wordItem) => (
                              <button
                                key={wordItem.word}
                                type="button"
                                onClick={() => onSelectWord(level.id, wordItem)}
                                className="group flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-left transition hover:border-teal-700/50 hover:shadow-sm"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bangla text-lg font-bold text-slate-900 group-hover:text-teal-800">
                                      {wordItem.word}
                                    </span>
                                    <span className="truncate text-xs font-semibold text-slate-500">
                                      ({wordItem.meaning})
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    {wordItem.letters.map((l, i) => (
                                      <span
                                        key={`${wordItem.word}-${l}-${i}`}
                                        className={`rounded-md px-1.5 py-0.5 font-bangla text-xs font-bold ${
                                          l === selectedLetter.letter
                                            ? "bg-terracotta-600/15 text-terracotta-700"
                                            : "bg-cream-100 text-slate-600"
                                        }`}
                                      >
                                        {l}
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-700/10 px-2.5 py-1.5 text-[11px] font-bold text-teal-800 transition group-hover:bg-teal-700 group-hover:text-white">
                                  <Play className="h-3 w-3" />
                                  Sign
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-cream-200 pt-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <Award className="h-4 w-4 text-terracotta-600" />
                  <span>{level.words.length} Bangla words</span>
                </div>

                <button
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectLevel(level.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                    isUnlocked
                      ? isTeal
                        ? "bg-teal-700 text-white hover:bg-teal-800"
                        : "bg-terracotta-600 text-white hover:bg-terracotta-700"
                      : "cursor-not-allowed bg-cream-200 text-slate-400"
                  }`}
                >
                  <span>{stats ? "Play Again" : "Start Level"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
