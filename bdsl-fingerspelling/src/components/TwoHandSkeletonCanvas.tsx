"use client";

import { useEffect, useRef } from "react";
import { Point3D } from "@/types/game";

interface TwoHandSkeletonCanvasProps {
  left: Point3D[] | null;
  right: Point3D[] | null;
  isMatched?: boolean;
  mirrored?: boolean;
  flipXApplied?: boolean;
}

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [5, 9],
  [9, 13],
  [13, 17],
];

const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

function drawHand(
  ctx: CanvasRenderingContext2D,
  landmarks: Point3D[],
  width: number,
  height: number,
  dpr: number,
  boneColor: string,
  jointFill: string,
  label: string,
  flipXApplied: boolean
) {
  const px = (p: Point3D) => (flipXApplied ? 1 - p.x : p.x) * width;
  const py = (p: Point3D) => p.y * height;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = landmarks[startIdx];
    const b = landmarks[endIdx];
    const ax = px(a);
    const ay = py(a);
    const bx = px(b);
    const by = py(b);

    ctx.strokeStyle = "rgba(10, 13, 18, 0.7)";
    ctx.lineWidth = 5.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    ctx.strokeStyle = boneColor;
    ctx.lineWidth = 3 * dpr;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const x = px(lm);
    const y = py(lm);
    const r = (FINGERTIPS.has(i) ? 4.8 : i === 0 ? 5.2 : 3.2) * dpr;

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = jointFill;
    ctx.fill();
    ctx.lineWidth = 1.4 * dpr;
    ctx.strokeStyle = "#0A0D12";
    ctx.stroke();
  }

  // Subtle hand slot label near wrist (keep text readable even under mirrored container)
  const wx = px(landmarks[0]);
  const wy = Math.min(height - 12 * dpr, py(landmarks[0]) + 18 * dpr);
  ctx.translate(wx, wy);
  ctx.scale(-1, 1);
  ctx.font = `700 ${10 * dpr}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(10, 13, 18, 0.78)";
  ctx.fillRect(-10 * dpr, -9 * dpr, 20 * dpr, 13 * dpr);
  ctx.fillStyle = jointFill;
  ctx.fillText(label, 0, 1 * dpr);

  ctx.restore();
}

export function TwoHandSkeletonCanvas({
  left,
  right,
  isMatched = false,
  mirrored = true,
  flipXApplied = false,
}: TwoHandSkeletonCanvasProps) {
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

    if (left && left.length === 21) {
      drawHand(
        ctx,
        left,
        width,
        height,
        dpr,
        isMatched ? "rgba(16, 185, 129, 0.96)" : "rgba(20, 184, 166, 0.95)",
        isMatched ? "#10B981" : "#14B8A6",
        "L",
        flipXApplied
      );
    }

    if (right && right.length === 21) {
      drawHand(
        ctx,
        right,
        width,
        height,
        dpr,
        isMatched ? "rgba(16, 185, 129, 0.96)" : "rgba(249, 115, 22, 0.95)",
        isMatched ? "#10B981" : "#F97316",
        "R",
        flipXApplied
      );
    }
  }, [left, right, isMatched, flipXApplied]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 h-full w-full ${
        mirrored ? "-scale-x-100" : ""
      }`}
    />
  );
}
