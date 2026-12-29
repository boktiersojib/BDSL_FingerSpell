"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Info,
  LayoutGrid,
  PlayCircle,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BDSL_LEVELS } from "@/data/bdslLevels";
import { GameState, HandPreference } from "@/types/game";

interface NavbarProps {
  gameState: GameState;
  currentLevelId: number;
  handPreference: HandPreference | null;
  soundEnabled: boolean;
  modelMode: "tfjs" | "heuristic";
  onToggleSound: () => void;
  onGoHome: () => void;
  onGoLevels: () => void;
  onGoPractice: () => void;
  onGoWordMode: () => void;
}

export function Navbar({
  gameState,
  currentLevelId,
  handPreference,
  soundEnabled,
  modelMode,
  onToggleSound,
  onGoHome,
  onGoLevels,
  onGoPractice,
  onGoWordMode,
}: NavbarProps) {
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0A0D12]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onGoHome}
            className="group flex items-center gap-3 text-left focus:outline-none"
          >
            {/* Bangladesh National Flag SVG Logo */}
            <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#11161F] p-1 shadow-card transition-all group-hover:border-orange-500/40 group-hover:shadow-glow-orange">
              <svg
                viewBox="0 0 40 28"
                className="h-full w-full rounded-[5px]"
                role="img"
                aria-label="Bangladesh National Flag"
              >
                <rect width="40" height="28" rx="4" fill="#006A4E" />
                <circle cx="18" cy="14" r="6.8" fill="#F42A41" />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-[#F8FAFC] sm:text-lg">
                  BdSL Fingerspell
                </span>
                <span className="hidden rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 font-bangla text-[11px] font-semibold text-teal-400 sm:inline-flex">
                  বাংলা ইশারা • Live AI
                </span>
              </div>
              <p className="text-xs text-[#94A3B8]">
                On-Device Bangla Sign Language Tutor
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Level Select Pill */}
            <button
              type="button"
              onClick={onGoLevels}
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition md:inline-flex ${
                gameState === "LEVEL_SELECT"
                  ? "border-orange-500/50 bg-orange-500/15 text-orange-400 shadow-[0_0_16px_-4px_rgba(249,115,22,0.4)]"
                  : "border-white/[0.08] bg-[#11161F]/85 text-[#94A3B8] hover:border-orange-500/35 hover:text-[#F8FAFC]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>
                {gameState === "PLAYING" || gameState === "LEVEL_COMPLETE"
                  ? `Level ${currentLevelId} of ${BDSL_LEVELS.length}`
                  : "Level Select"}
              </span>
            </button>

            {/* Interactive Practice Pill */}
            <button
              type="button"
              onClick={onGoPractice}
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition md:inline-flex ${
                gameState === "PLAYING" || gameState === "CAMERA_SETUP"
                  ? "border-teal-500/50 bg-teal-500/15 text-teal-400 shadow-[0_0_16px_-4px_rgba(20,184,166,0.35)]"
                  : "border-white/[0.08] bg-[#11161F]/85 text-[#94A3B8] hover:border-teal-500/40 hover:text-[#F8FAFC]"
              }`}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              <span>Alphabet</span>
            </button>

            {/* Word Recognition (BdSLW-60) Pill */}
            <button
              type="button"
              onClick={onGoWordMode}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                gameState === "WORD_RECOGNITION"
                  ? "border-teal-400/60 bg-teal-500/20 text-teal-300 shadow-[0_0_16px_-4px_rgba(20,184,166,0.45)]"
                  : "border-white/[0.08] bg-[#11161F]/85 text-[#94A3B8] hover:border-teal-500/40 hover:text-[#F8FAFC]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-teal-400" />
              <span>Words (60)</span>
            </button>

            {handPreference && (
              <span className="hidden rounded-full border border-white/[0.08] bg-[#11161F]/85 px-3 py-1.5 text-xs font-semibold text-[#F8FAFC] xl:inline-flex">
                {handPreference === "LEFT" ? "Left Hand" : "Right Hand"}
              </span>
            )}

            {/* Model Mode Pill */}
            <span
              title={
                modelMode === "tfjs"
                  ? "Trained BDSL49 TensorFlow.js model running locally"
                  : "Demo landmark heuristic active (run ml-pipeline to export TF.js model)"
              }
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold lg:inline-flex ${
                modelMode === "tfjs"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-orange-500/30 bg-orange-500/10 text-orange-400"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {modelMode === "tfjs" ? "TF.js Local" : "Demo Heuristic"}
            </span>

            {/* Mute Toggle Pill */}
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={
                soundEnabled ? "Mute feedback sounds" : "Enable feedback sounds"
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-3 text-xs font-semibold text-[#F8FAFC] transition hover:border-teal-500/40 hover:bg-[#171E29]"
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-teal-400" />
                  <span className="hidden sm:inline">Sound</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5 text-[#94A3B8]" />
                  <span className="hidden text-[#94A3B8] sm:inline">Muted</span>
                </>
              )}
            </button>

            {/* About Pill */}
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              aria-label="About BdSL Fingerspell"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-3 text-xs font-semibold text-[#F8FAFC] transition hover:border-orange-500/40 hover:bg-[#171E29]"
            >
              <Info className="h-3.5 w-3.5 text-orange-400" />
              <span className="hidden sm:inline">About</span>
            </button>

            {/* Version Pill */}
            <span className="hidden rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#94A3B8] xl:inline-flex">
              v1.0
            </span>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {aboutOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
            onClick={() => setAboutOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-white/[0.08] bg-[#11161F] p-6 shadow-soft"
            >
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-[#F8FAFC]">
                    About BdSL Fingerspell
                  </h2>
                  <p className="font-bangla text-sm text-teal-400">
                    বাংলা ইশারা ভাষা (BDSL49) শিক্ষণ মাধ্যম
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="rounded-xl p-1.5 text-[#94A3B8] transition hover:bg-white/[0.06] hover:text-[#F8FAFC]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm leading-relaxed text-[#94A3B8]">
                <p>
                  Inspired by the interactive fingerspelling mechanics of{" "}
                  <span className="font-semibold text-[#F8FAFC]">
                    fingerspelling.xyz
                  </span>
                  , this studio helps you master all{" "}
                  <span className="font-semibold text-teal-400">
                    37 Bangla alphabet signs
                  </span>{" "}
                  from the BDSL49 dataset across {BDSL_LEVELS.length} structured
                  levels.
                </p>

                <div className="rounded-2xl border border-teal-500/25 bg-teal-500/10 p-3.5">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-teal-400">
                    <ShieldCheck className="h-4 w-4" />
                    100% Privacy-First Local Inference
                  </div>
                  <p className="text-xs text-[#94A3B8]">
                    MediaPipe HandLandmarker and TensorFlow.js run directly
                    inside your browser. Zero webcam frames or images ever leave
                    your device.
                  </p>
                </div>

                <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#94A3B8]">
                  <li>
                    <strong className="text-[#F8FAFC]">Hold-to-Confirm:</strong>{" "}
                    Hold a sign at{" "}
                    <span className="font-semibold text-emerald-400">≥ 85%</span>{" "}
                    match for 1.0 second to score and advance automatically.
                  </li>
                  <li>
                    <strong className="text-[#F8FAFC]">
                      Left / Right Support:
                    </strong>{" "}
                    Choosing Left Hand mirrors the guide illustrations and flips
                    X-coordinates automatically.
                  </li>
                  <li>
                    <strong className="text-[#F8FAFC]">Hand-Wave Reset:</strong>{" "}
                    Wave your hand quickly left-to-right to reset the current
                    letter attempt.
                  </li>
                </ul>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-600"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
