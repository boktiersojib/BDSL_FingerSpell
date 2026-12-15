"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Hand,
  Info,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { GameState, HandPreference } from "@/types/game";

interface NavbarProps {
  gameState: GameState;
  currentLevelId: number;
  handPreference: HandPreference | null;
  soundEnabled: boolean;
  modelMode: "tfjs" | "heuristic";
  onToggleSound: () => void;
  onGoHome: () => void;
}

export function Navbar({
  gameState,
  currentLevelId,
  handPreference,
  soundEnabled,
  modelMode,
  onToggleSound,
  onGoHome,
}: NavbarProps) {
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-cream-300/80 bg-cream-100/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onGoHome}
            className="group flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm transition-transform group-hover:scale-105">
              <Hand className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  BdSL Fingerspell
                </span>
                <span className="hidden rounded-full bg-terracotta-600/10 px-2 py-0.5 font-bangla text-xs font-semibold text-terracotta-700 sm:inline-block">
                  বাংলা ইশারা
                </span>
              </div>
              <p className="text-xs text-slate-500">
                On-Device Bangla Sign Language Tutor
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            {(gameState === "PLAYING" ||
              gameState === "LEVEL_SELECT" ||
              gameState === "LEVEL_COMPLETE") && (
              <div className="hidden items-center gap-2 rounded-full border border-teal-700/20 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 shadow-sm md:flex">
                <Sparkles className="h-3.5 w-3.5 text-terracotta-600" />
                <span>Level {currentLevelId} of 4</span>
              </div>
            )}

            {handPreference && (
              <span className="hidden rounded-full border border-cream-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 sm:inline-flex">
                {handPreference === "LEFT" ? "Left Hand (Mirrored)" : "Right Hand"}
              </span>
            )}

            <span
              title={
                modelMode === "tfjs"
                  ? "Trained BDSL49 TensorFlow.js model running locally"
                  : "Demo landmark heuristic active (run ml-pipeline to export TF.js model)"
              }
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium lg:inline-flex ${
                modelMode === "tfjs"
                  ? "bg-emerald-500/15 text-emerald-700"
                  : "bg-terracotta-500/10 text-terracotta-700"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {modelMode === "tfjs" ? "TF.js Local" : "Demo Heuristic"}
            </span>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? "Mute feedback sounds" : "Enable feedback sounds"}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-cream-300 bg-white text-slate-700 transition hover:border-teal-700/40 hover:text-teal-700"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              aria-label="About BdSL Fingerspell"
              className="flex h-9 items-center gap-1.5 rounded-xl border border-cream-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-teal-700/40 hover:text-teal-700"
            >
              <Info className="h-4 w-4" />
              <span className="hidden sm:inline">About</span>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {aboutOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
            onClick={() => setAboutOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-cream-300 bg-cream-50 p-6 shadow-xl"
            >
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    About BdSL Fingerspell
                  </h2>
                  <p className="font-bangla text-sm text-teal-700">
                    বাংলা ইশারা ভাষা (BDSL49) শিক্ষণ মাধ্যম
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 transition hover:bg-cream-200 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm leading-relaxed text-slate-600">
                <p>
                  Inspired by the interactive fingerspelling mechanics of{" "}
                  <span className="font-semibold text-slate-800">
                    fingerspelling.xyz
                  </span>
                  , this studio helps you master all{" "}
                  <span className="font-semibold text-teal-700">
                    37 Bangla alphabet signs
                  </span>{" "}
                  from the BDSL49 dataset across 4 structured levels.
                </p>

                <div className="rounded-2xl border border-teal-700/15 bg-teal-700/5 p-3.5">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-teal-800">
                    <ShieldCheck className="h-4 w-4" />
                    100% Privacy-First Local Inference
                  </div>
                  <p className="text-xs text-teal-900/80">
                    MediaPipe HandLandmarker and TensorFlow.js run directly
                    inside your browser. Zero webcam frames or images ever leave
                    your device.
                  </p>
                </div>

                <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-600">
                  <li>
                    <strong>Hold-to-Confirm:</strong> Hold a sign at{" "}
                    <span className="font-semibold text-emerald-600">≥ 85%</span>{" "}
                    match for 1.0 second to score and advance automatically.
                  </li>
                  <li>
                    <strong>Left / Right Support:</strong> Choosing Left Hand
                    mirrors the guide illustrations and flips X-coordinates
                    automatically.
                  </li>
                  <li>
                    <strong>Hand-Wave Reset:</strong> Wave your hand quickly
                    left-to-right to reset the current letter attempt.
                  </li>
                </ul>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAboutOpen(false)}
                  className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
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
