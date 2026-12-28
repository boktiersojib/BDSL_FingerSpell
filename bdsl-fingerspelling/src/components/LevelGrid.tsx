"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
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
import { BdslWord, HandPreference, LevelMode, LevelStats } from "@/types/game";

interface LevelGridProps {
  unlockedUpToLevel: number;
  completedLevels: Record<number, LevelStats>;
  handPreference: HandPreference;
  onSelectLevel: (levelId: number) => void;
  onSelectWord: (levelId: number, word: BdslWord) => void;
  onChangeHand: () => void;
}

const MODE_LABELS: Record<LevelMode, string> = {
  letter: "Confusion Clinic",
  word: "Everyday Words",
  sprint: "Sprint 0.55s",
  mixed: "Mixed & Mirror",
  sentence: "Guided Sequence",
};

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
          <span className="inline-block rounded-full border border-teal-500/30 bg-teal-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-teal-400">
            Curriculum • 37 BDSL49 Alphabet Classes • {BDSL_LEVELS.length} Levels
          </span>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-4xl">
            Select a Practice Level
          </h2>
          <p className="mt-1 font-bangla text-base text-[#94A3B8]">
            ধাপে ধাপে বাংলা বর্ণমালা, শব্দ ও নির্দেশিত বাক্য অনুশীলন করুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onChangeHand}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-4 py-2 text-xs font-bold text-[#F8FAFC] shadow-card transition hover:border-teal-500/40"
          >
            <Hand className="h-4 w-4 text-teal-400" />
            <span>Hand: {handPreference}</span>
          </button>

          <button
            type="button"
            onClick={() => setExploreAll((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
              exploreAll
                ? "border-orange-500/50 bg-orange-500/15 text-orange-400 shadow-[0_0_16px_-4px_rgba(249,115,22,0.35)]"
                : "border-white/[0.08] bg-[#11161F]/85 text-[#94A3B8] hover:border-orange-500/40 hover:text-[#F8FAFC]"
            }`}
          >
            <Unlock className="h-3.5 w-3.5" />
            <span>
              {exploreAll ? "All Levels Unlocked" : "Unlock All Levels"}
            </span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {BDSL_LEVELS.map((level, idx) => {
          const isUnlocked = exploreAll || level.id <= unlockedUpToLevel;
          const stats = completedLevels[level.id];
          const isTeal = level.accentColor === "teal";
          const matchingWordsForSelected =
            selectedLetter?.levelId === level.id
              ? getWordsForLetter(selectedLetter.letter, level.id)
              : [];

          return (
            <motion.div
              key={level.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.05, 0.35) }}
              className={`relative flex flex-col justify-between rounded-[1.75rem] border bg-[#11161F]/90 p-6 shadow-card backdrop-blur-md transition ${
                isUnlocked
                  ? "border-white/[0.08] hover:border-white/20 hover:shadow-soft"
                  : "border-white/[0.04] bg-[#11161F]/45 opacity-70"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                          isTeal
                            ? "border-teal-500/30 bg-teal-500/10 text-teal-400"
                            : "border-orange-500/30 bg-orange-500/10 text-orange-400"
                        }`}
                      >
                        Level {level.id} • {level.subtitle}
                      </span>
                      {level.mode && (
                        <span className="rounded-full border border-white/[0.08] bg-[#0A0D12] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                          {MODE_LABELS[level.mode]}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-xl font-extrabold text-[#F8FAFC]">
                      {level.title}
                    </h3>
                    <p className="font-bangla text-sm font-semibold text-teal-400">
                      {level.banglaTitle}
                    </p>
                  </div>

                  {stats ? (
                    <div className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{stats.score} pts</span>
                    </div>
                  ) : !isUnlocked ? (
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0A0D12] text-[#94A3B8]">
                      <Lock className="h-4 w-4" />
                    </div>
                  ) : null}
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-[#94A3B8]">
                  {level.description}
                </p>

                {level.validationNote && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-orange-500/25 bg-orange-500/10 px-3 py-2 text-[11px] font-medium text-orange-300">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" />
                    <span>{level.validationNote}</span>
                  </div>
                )}

                {/* Unlocked Bangla Letters in this Level */}
                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                      Focus Letters ({level.letters.length})
                    </span>
                    {isUnlocked && (
                      <span className="text-[11px] font-medium text-teal-400">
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
                              ? "border-orange-500 bg-orange-500/15 text-orange-400 shadow-glow-orange"
                              : isUnlocked
                                ? "border-white/[0.08] bg-[#0A0D12]/80 text-[#F8FAFC] hover:border-orange-500/50 hover:bg-[#171E29] hover:text-orange-400"
                                : "cursor-not-allowed border-white/[0.05] bg-[#0A0D12]/50 text-slate-600"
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
                        <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#0A0D12]/90 p-3.5">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/10 font-bangla text-base font-bold text-orange-400">
                                {selectedLetter.letter}
                              </span>
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-bold text-[#F8FAFC]">
                                    Words with &ldquo;{selectedLetter.letter}
                                    &rdquo;
                                  </p>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      getLetterMeta(selectedLetter.letter)
                                        ?.twoHanded
                                        ? "border border-orange-500/30 bg-orange-500/10 text-orange-400"
                                        : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                    }`}
                                  >
                                    {getLetterMeta(selectedLetter.letter)
                                      ?.twoHanded
                                      ? "2-Hand Sign"
                                      : "1-Hand Sign"}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#94A3B8]">
                                  {getLetterMeta(selectedLetter.letter)
                                    ?.romanized ?? ""}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedLetter(null)}
                              aria-label="Close word list"
                              className="rounded-lg p-1 text-[#94A3B8] transition hover:bg-white/[0.08] hover:text-[#F8FAFC]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            {(matchingWordsForSelected.length > 0
                              ? matchingWordsForSelected
                              : getWordsForLetter(selectedLetter.letter)
                            ).map((wordItem) => (
                              <button
                                key={wordItem.word}
                                type="button"
                                onClick={() => onSelectWord(level.id, wordItem)}
                                className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#11161F] px-3.5 py-2.5 text-left transition hover:border-orange-500/50 hover:bg-[#171E29]"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bangla text-lg font-bold text-[#F8FAFC] group-hover:text-orange-400">
                                      {wordItem.word}
                                    </span>
                                    <span className="truncate text-xs font-semibold text-[#94A3B8]">
                                      ({wordItem.meaning})
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    {wordItem.letters.map((l, i) => (
                                      <span
                                        key={`${wordItem.word}-${l}-${i}`}
                                        className={`rounded-md px-1.5 py-0.5 font-bangla text-xs font-bold ${
                                          l === selectedLetter.letter
                                            ? "bg-orange-500/20 text-orange-400"
                                            : "bg-white/[0.05] text-[#94A3B8]"
                                        }`}
                                      >
                                        {l}
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-[11px] font-bold text-teal-400 transition group-hover:border-orange-500 group-hover:bg-orange-500 group-hover:text-white">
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

              <div className="mt-6 flex items-center justify-between border-t border-white/[0.08] pt-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#94A3B8]">
                  <Award className="h-4 w-4 text-orange-400" />
                  <span>
                    {level.mode === "sentence" && level.sentences
                      ? `${level.sentences.length} guided sequences`
                      : `${level.words.length} Bangla ${
                          level.words.length === 1 ? "word" : "words"
                        }`}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectLevel(level.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition ${
                    isUnlocked
                      ? isTeal
                        ? "bg-teal-500 text-[#0A0D12] hover:bg-teal-400"
                        : "bg-orange-500 text-white shadow-glow-orange hover:bg-orange-600"
                      : "cursor-not-allowed bg-white/[0.05] text-slate-500"
                  }`}
                >
                  <span>
                    {stats
                      ? "Play Again"
                      : level.mode === "sentence"
                        ? "Start Guided Sequence"
                        : "Start Level"}
                  </span>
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
