"use client";

import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Cpu,
  Hand,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface LandingScreenProps {
  onStartLearning: () => void;
  onStartWordMode: () => void;
}

const PREVIEW_TILES = [
  { letter: "অ", roman: "Shor-o", active: false },
  { letter: "আ", roman: "Shor-a", active: false },
  { letter: "ক", roman: "Ko", active: true },
  { letter: "ম", roman: "Mo", active: false },
  { letter: "ব", roman: "Bo", active: false },
  { letter: "র", roman: "Ro", active: false },
];

export function LandingScreen({
  onStartLearning,
  onStartWordMode,
}: LandingScreenProps) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-10">
        {/* Left Hero Column */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="space-y-6 lg:col-span-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/90 px-4 py-1.5 text-xs font-bold text-[#F8FAFC]">
            <Sparkles className="h-3.5 w-3.5 text-orange-400" />
            <span>BDSL49 Dataset • 37 Bangla Letters • 9 Progressive Levels</span>
          </div>

          <h1 className="font-bangla text-4xl font-bold leading-tight text-[#F8FAFC] sm:text-5xl lg:text-[3.5rem]">
            বাংলা ইশারা ভাষা{" "}
            <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-teal-400 bg-clip-text text-transparent">
              শিখুন
            </span>
          </h1>

          <p className="text-lg font-bold tracking-tight text-teal-400 sm:text-xl">
            Learn Bangla Sign Language Fingerspelling in Real Time
          </p>

          <p className="max-w-2xl text-sm leading-relaxed text-[#94A3B8] sm:text-base">
            Practice every Bangla vowel and consonant with instant webcam hand
            tracking, visual finger-shape guides, and interactive word
            spelling—running 100% locally in your browser.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={onStartLearning}
              className="group inline-flex items-center gap-2.5 rounded-2xl bg-orange-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-glow-orange transition hover:bg-orange-600 active:scale-[0.99]"
            >
              <span>Alphabet (37 Letters)</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>

            <button
              type="button"
              onClick={onStartWordMode}
              className="group inline-flex items-center gap-2.5 rounded-2xl border border-teal-500/45 bg-teal-500/15 px-6 py-3.5 text-sm font-extrabold text-teal-300 shadow-[0_0_24px_-6px_rgba(20,184,166,0.4)] transition hover:bg-teal-500/25 active:scale-[0.99]"
            >
              <BookOpen className="h-4 w-4" />
              <span>Word Mode (60 Words)</span>
              <span className="rounded-full bg-teal-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-200">
                New
              </span>
            </button>

            <div className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#11161F]/85 px-4 py-3 text-xs font-semibold text-[#94A3B8]">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Zero video leaves your device</span>
            </div>
          </div>

          {/* 3 Feature Highlight Cards */}
          <div className="grid gap-3.5 pt-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#11161F]/85 p-4 shadow-card backdrop-blur-md">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-teal-500/25 bg-teal-500/10 text-teal-400">
                <Cpu className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-[#F8FAFC]">
                MediaPipe + TF.js
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                21-point 3D hand tracking paired with a lightweight local MLP
                classifier.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#11161F]/85 p-4 shadow-card backdrop-blur-md">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-400">
                <Hand className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-[#F8FAFC]">
                37 Bangla Letters
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Organized into 9 guided levels—from core vowels to sprint drills
                and guided sentences.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#11161F]/85 p-4 shadow-card backdrop-blur-md">
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-[#F8FAFC]">
                Hold-to-Confirm
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Hold ≥85% match for 1.0 second to score points and unlock the
                next letter.
              </p>
            </div>
          </div>
        </motion.div>

        {/* Right Interactive Preview Card with Orange-to-Teal Glowing Border Accent */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <div className="relative rounded-[2rem] bg-gradient-to-br from-orange-500/60 via-white/15 to-teal-500/60 p-[1.5px] shadow-[0_0_50px_-14px_rgba(249,115,22,0.35),0_0_50px_-14px_rgba(20,184,166,0.35)]">
            <div className="rounded-[calc(2rem-1.5px)] bg-[#11161F]/95 p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#94A3B8]">
                  Interactive Preview
                </span>
                <span className="rounded-full border border-white/[0.08] bg-[#0A0D12] px-3 py-1 font-bangla text-xs font-bold text-[#F8FAFC]">
                  শব্দ: কলম (Pen)
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {PREVIEW_TILES.map((item) => (
                  <div
                    key={item.letter}
                    className={`flex flex-col items-center justify-center rounded-2xl border py-4 text-center transition ${
                      item.active
                        ? "border-orange-500 bg-orange-500/10 shadow-glow-orange"
                        : "border-white/[0.08] bg-[#0A0D12]/80"
                    }`}
                  >
                    <span
                      className={`font-bangla text-3xl font-bold ${
                        item.active ? "text-orange-400" : "text-[#F8FAFC]"
                      }`}
                    >
                      {item.letter}
                    </span>
                    <span
                      className={`mt-1 text-[11px] font-medium ${
                        item.active ? "text-orange-300" : "text-[#94A3B8]"
                      }`}
                    >
                      {item.roman}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#0A0D12]/90 p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-bold">
                  <span className="text-[#94A3B8]">Live Match Confidence</span>
                  <span className="text-emerald-400">94% • Confirmed</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div className="h-full w-[94%] rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-teal-400" />
                </div>
                <p className="mt-2.5 text-[11px] text-[#94A3B8]">
                  Wave horizontally anytime to reset the active letter.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
