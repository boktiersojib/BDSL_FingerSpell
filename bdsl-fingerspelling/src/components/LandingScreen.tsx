"use client";

import { motion } from "framer-motion";
import {
  ArrowRight,
  Cpu,
  Hand,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface LandingScreenProps {
  onStartLearning: () => void;
}

const PREVIEW_TILES = [
  { letter: "অ", roman: "Shor-o", active: false },
  { letter: "আ", roman: "Shor-a", active: false },
  { letter: "ক", roman: "Ko", active: false },
  { letter: "ম", roman: "Mo", active: false },
  { letter: "ব", roman: "Bo", active: false },
  { letter: "র", roman: "Ro", active: false },
];

export function LandingScreen({ onStartLearning }: LandingScreenProps) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
        {/* Left Hero Column */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="space-y-6 lg:col-span-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-700/20 bg-teal-700/10 px-3.5 py-1.5 text-xs font-bold text-teal-800">
            <Sparkles className="h-3.5 w-3.5 text-terracotta-600" />
            <span>BDSL49 Dataset • 37 Bangla Letters • 4 Progressive Levels</span>
          </div>

          <h1 className="font-bangla text-4xl font-bold leading-tight text-slate-900 sm:text-5xl lg:text-[3.35rem]">
            বাংলা ইশারা ভাষা শিখুন
          </h1>

          <p className="text-lg font-bold tracking-tight text-teal-800 sm:text-xl">
            Learn Bangla Sign Language Fingerspelling in Real Time
          </p>

          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            Practice every Bangla vowel and consonant with instant webcam hand
            tracking, visual finger-shape guides, and interactive word
            spelling—running 100% locally in your browser.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={onStartLearning}
              className="inline-flex items-center gap-2.5 rounded-2xl bg-teal-700 px-6 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.99]"
            >
              <span>Start Learning</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="inline-flex items-center gap-2 rounded-2xl border border-cream-300 bg-white px-4 py-3 text-xs font-semibold text-slate-600">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Zero video leaves your device</span>
            </div>
          </div>

          {/* 3 Feature Highlight Cards */}
          <div className="grid gap-3.5 pt-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-soft">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700/10 text-teal-700">
                <Cpu className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-slate-900">
                MediaPipe + TF.js
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                21-point 3D hand tracking paired with a lightweight local MLP
                classifier.
              </p>
            </div>

            <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-soft">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-terracotta-600/10 text-terracotta-600">
                <Hand className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-slate-900">
                37 Bangla Letters
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Organized into 4 guided levels with meaningful Bangla words to
                spell.
              </p>
            </div>

            <div className="rounded-2xl border border-cream-300 bg-white p-4 shadow-soft">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700">
                <Sparkles className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Hold-to-Confirm
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Hold ≥85% match for 1.0 second to score points and unlock the
                next letter.
              </p>
            </div>
          </div>
        </motion.div>

        {/* Right Interactive Preview Card */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="lg:col-span-5"
        >
          <div className="rounded-[2rem] border border-cream-300 bg-white p-5 shadow-soft sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Interactive Preview
              </span>
              <span className="rounded-full bg-cream-200 px-3 py-1 font-bangla text-xs font-bold text-slate-700">
                শব্দ: কলম (Pen)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {PREVIEW_TILES.map((item) => (
                <div
                  key={item.letter}
                  className="flex flex-col items-center justify-center rounded-2xl border border-cream-200 bg-cream-50 py-4 text-center"
                >
                  <span className="font-bangla text-3xl font-bold text-slate-800">
                    {item.letter}
                  </span>
                  <span className="mt-1 text-[11px] font-medium text-slate-500">
                    {item.roman}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-2xl border border-cream-200 bg-cream-50/80 p-4">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-600">Live Match Confidence</span>
                <span className="text-emerald-600">94% • Confirmed</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-cream-200">
                <div className="h-full w-[94%] rounded-full bg-emerald-500" />
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500">
                Wave horizontally anytime to reset the active letter.
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}