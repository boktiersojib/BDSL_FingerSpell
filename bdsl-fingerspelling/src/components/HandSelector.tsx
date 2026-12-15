"use client";

import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { HandPreference } from "@/types/game";

interface HandSelectorProps {
  selectedHand: HandPreference | null;
  onSelectHand: (hand: HandPreference) => void;
  onBack: () => void;
}

export function HandSelector({
  selectedHand,
  onSelectHand,
  onBack,
}: HandSelectorProps) {
  const options: {
    value: HandPreference;
    title: string;
    bangla: string;
    description: string;
    mirrored: boolean;
  }[] = [
    {
      value: "LEFT",
      title: "Left Hand",
      bangla: "বাম হাত",
      description:
        "Mirrors all reference hand diagrams and automatically flips live X-coordinates (1 - x) for seamless tracking.",
      mirrored: true,
    },
    {
      value: "RIGHT",
      title: "Right Hand",
      bangla: "ডান হাত",
      description:
        "Uses standard right-hand reference guides and native canonical coordinates from the BDSL49 model.",
      mirrored: false,
    },
  ];

  return (
    <section className="mx-auto flex min-h-[calc(100vh-72px)] max-w-4xl flex-col justify-center px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex w-fit items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-600 transition hover:bg-cream-200 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mb-8 text-center">
        <span className="inline-block rounded-full bg-terracotta-600/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-terracotta-700">
          Step 1 of 2 • Setup
        </span>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Choose Your Signing Hand
        </h2>
        <p className="mt-2 font-bangla text-base text-slate-600">
          আপনি কোন হাতে ইশারা করতে স্বাচ্ছন্দ্যবোধ করেন তা নির্বাচন করুন
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {options.map((opt) => {
          const isSelected = selectedHand === opt.value;
          return (
            <motion.button
              key={opt.value}
              type="button"
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSelectHand(opt.value)}
              className={`group relative flex flex-col items-center rounded-3xl border-2 bg-white p-7 text-center shadow-card transition ${
                isSelected
                  ? "border-teal-700 ring-4 ring-teal-700/10"
                  : "border-cream-300 hover:border-teal-700/50"
              }`}
            >
              {isSelected && (
                <CheckCircle2 className="absolute right-5 top-5 h-6 w-6 text-teal-700" />
              )}

              <div className="mb-5 flex h-36 w-36 items-center justify-center rounded-3xl border border-cream-200 bg-cream-50 p-3 transition-transform group-hover:scale-105">
                <img
                  src="/hands-svg/1.svg"
                  alt={`${opt.title} guide`}
                  className={`h-full w-full object-contain ${
                    opt.mirrored ? "-scale-x-100" : ""
                  }`}
                />
              </div>

              <span className="font-bangla text-lg font-bold text-terracotta-600">
                {opt.bangla}
              </span>
              <h3 className="mt-0.5 text-xl font-extrabold text-slate-900">
                {opt.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                {opt.description}
              </p>

              <span className="mt-5 inline-flex items-center rounded-xl bg-teal-700/10 px-4 py-2 text-xs font-bold text-teal-800 transition group-hover:bg-teal-700 group-hover:text-white">
                Use {opt.title}
              </span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
