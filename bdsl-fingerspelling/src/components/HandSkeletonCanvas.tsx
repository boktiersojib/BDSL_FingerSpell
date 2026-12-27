"use client";

import { useEffect, useRef } from "react";
import { Point3D } from "@/types/game";

interface HandSkeletonCanvasProps {
  landmarks: Point3D[] | null;
  matchPercent?: number;
  mirrored?: boolean;
}

const HAND_CONNECTIONS: [number, number][] = [
  // Thumb
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  // Index
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  // Middle
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  // Ring
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  // Pinky
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  // Palm bridge
  [5, 9],
  [9, 13],
  [13, 17],
];

const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

export function HandSkeletonCanvas({
  landmarks,
  matchPercent = 0,
  mirrored = true,
}: HandSkeletonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);

    if (!landmarks || landmarks.length !== 21) {
      return;
    }

    const isConfirmed = matchPercent >= 85;
    const isWarm = matchPercent >= 55;

    const boneColor = isConfirmed
      ? "rgba(16, 185, 129, 0.96)"
      : isWarm
        ? "rgba(249, 115, 22, 0.95)"
        : "rgba(20, 184, 166, 0.95)";

    const jointFill = isConfirmed
      ? "#10B981"
      : isWarm
        ? "#F97316"
        : "#14B8A6";

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw outer contrast halo + bone connectors
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      const ax = a.x * width;
      const ay = a.y * height;
      const bx = b.x * width;
      const by = b.y * height;

      ctx.strokeStyle = "rgba(10, 13, 18, 0.65)";
      ctx.lineWidth = 6 * dpr;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = boneColor;
      ctx.lineWidth = 3.2 * dpr;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Draw 21 landmark nodes
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const x = lm.x * width;
      const y = lm.y * height;
      const radius = (FINGERTIPS.has(i) ? 6.5 : i === 0 ? 7 : 4.5) * dpr;

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = FINGERTIPS.has(i) ? "#F8FAFC" : jointFill;
      ctx.fill();
      ctx.lineWidth = 2.2 * dpr;
      ctx.strokeStyle = FINGERTIPS.has(i) ? jointFill : "#0A0D12";
      ctx.stroke();
    }

    ctx.restore();
  }, [landmarks, matchPercent]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 h-full w-full ${
        mirrored ? "-scale-x-100" : ""
      }`}
    />
  );
}
