"use client";

import { useEffect, useRef } from "react";
import { Point3D } from "@/types/game";

/**
 * HandCanvas2DFallback
 *
 * Crisp 2D canvas rendering of a 21-joint BDSL49 hand skeleton.
 * Used as the default (and guaranteed-visible) renderer for
 * AvatarSignPlayer. Draws teal bones + orange joints with labels
 * for Class ID and Pose source. Never depends on WebGL.
 */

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

interface HandCanvas2DFallbackProps {
  landmarks: Point3D[] | null;
  classId?: number;
  letter?: string;
  poseSource?: "csv" | "fallback";
  mirrored?: boolean;
}

export function HandCanvas2DFallback({
  landmarks,
  classId,
  letter,
  poseSource = "csv",
  mirrored = true,
}: HandCanvas2DFallbackProps) {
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

    // Background card surface (matches #0A0D12 obsidian)
    ctx.fillStyle = "#0A0D12";
    ctx.fillRect(0, 0, width, height);

    // If no landmarks, draw a clear placeholder so the box is never blank
    if (!landmarks || landmarks.length !== 21) {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "bold 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No pose data", width / 2, height / 2);
      ctx.fillText("Waiting for landmark sample…", width / 2, height / 2 + 20);
      return;
    }

    // Normalize landmarks into canvas space (0..1 -> 0..width/height)
    // Center around centroid, scale to fit 70% of card
    const xs = landmarks.map((lm) => lm.x);
    const ys = landmarks.map((lm) => lm.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const rangeX = maxX - minX || 1;
    const rangeY = maxY - minY || 1;
    const scale = Math.min(0.7 / rangeX, 0.7 / rangeY) * Math.min(width, height);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const toCanvasX = (x: number) => width / 2 + (x - cx) * scale;
    const toCanvasY = (y: number) => height / 2 + (y - cy) * scale;

    ctx.save();
    if (mirrored) {
      ctx.scale(-1, 1);
      ctx.translate(-width, 0);
    }

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw bones (teal with orange outline for contrast)
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      const ax = toCanvasX(a.x);
      const ay = toCanvasY(a.y);
      const bx = toCanvasX(b.x);
      const by = toCanvasY(b.y);

      // Outer halo
      ctx.strokeStyle = "#0A0D12";
      ctx.lineWidth = 7 * dpr;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      // Teal bone
      ctx.strokeStyle = "#14B8A6";
      ctx.lineWidth = 4 * dpr;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Draw joints
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const x = toCanvasX(lm.x);
      const y = toCanvasY(lm.y);
      const radius = FINGERTIPS.has(i) ? 7 * dpr : i === 0 ? 8 * dpr : 5.5 * dpr;

      // Joint shadow/halo
      ctx.beginPath();
      ctx.arc(x, y, radius + 2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(10, 13, 18, 0.6)";
      ctx.fill();

      // Orange joint fill
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = FINGERTIPS.has(i) ? "#F97316" : "#14B8A6";
      ctx.fill();
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = "#F8FAFC";
      ctx.stroke();
    }

    ctx.restore();

    // Labels overlay (HTML/CSS layer handles text, canvas just draws the skeleton)
  }, [landmarks, classId, letter, poseSource, mirrored]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}
