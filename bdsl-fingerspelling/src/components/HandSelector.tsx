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
        className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-white/[0.08] bg-[#11161F]/85 px-4 py-1.5 text-sm font-semibold text-[#94A3B8] transition hover:border-orange-500/40 hover:text-[#F8FAFC]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </button>

      <div className="mb-8 text-center">
        <span className="inline-block rounded-full border border-orange-500/30 bg-orange-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-orange-400">
          Step 1 of 2 • Setup
        </span>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-4xl">
          Choose Your Signing Hand
        </h2>
        <p className="mt-2 font-bangla text-base text-[#94A3B8]">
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
              className={`group relative flex flex-col items-center rounded-3xl border bg-[#11161F]/90 p-7 text-center shadow-card backdrop-blur-md transition ${
                isSelected
                  ? "border-orange-500 shadow-glow-orange"
                  : "border-white/[0.08] hover:border-teal-500/50"
              }`}
            >
              {isSelected && (
                <CheckCircle2 className="absolute right-5 top-5 h-6 w-6 text-orange-400" />
              )}

              <div className="mb-5 flex h-36 w-36 items-center justify-center rounded-3xl border border-white/15 bg-[#F8FAFC]/95 p-3 shadow-inner transition-transform group-hover:scale-105">
                <img
                  src="/hands-svg/1.svg"
                  alt={`${opt.title} guide`}
                  className={`h-full w-full object-contain ${
                    opt.mirrored ? "-scale-x-100" : ""
                  }`}
                />
              </div>

              <span className="font-bangla text-lg font-bold text-orange-400">
                {opt.bangla}
              </span>
              <h3 className="mt-0.5 text-xl font-extrabold text-[#F8FAFC]">
                {opt.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#94A3B8]">
                {opt.description}
              </p>

              <span className="mt-5 inline-flex items-center rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2 text-xs font-bold text-orange-400 transition group-hover:bg-orange-500 group-hover:text-white">
                Use {opt.title}
              </span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
