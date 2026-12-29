"use client";

import { useEffect, useRef } from "react";
import { Point3D } from "@/types/game";
import { sanitizeLandmarks } from "@/utils/landmarkNormalizer";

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

    // Normalize landmarks into canvas space (0..1 -> 0..width/height).
    // Center around centroid, scale to fit 70% of card.
    // Sanitize NaN/Infinity and guard flat/degenerate axes so a 1D pose
    // (e.g. all-x-equal) never collapses into a vertical line or NaN.
    const clean = sanitizeLandmarks(landmarks);

    const xs = clean.map((lm) => lm.x);
    const ys = clean.map((lm) => lm.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    const EPS = 1e-4;
    const rangeX = maxX - minX;
    const rangeY = maxY - minY;

    // eff* are the effective min/max used for centering & scaling.
    let useX = xs;
    let useY = ys;
    let effMinX = minX;
    let effMaxX = maxX;
    let effMinY = minY;
    let effMaxY = maxY;

    const n = clean.length;
    const last = Math.max(n - 1, 1);
    if (!Number.isFinite(rangeX) || rangeX < EPS) {
      // Flat X axis: fabricate a nominal spread so the skeleton stays 2D.
      const span = Number.isFinite(rangeY) && rangeY >= EPS ? rangeY : 1;
      const mid = (minX + maxX) / 2;
      useX = clean.map((_, i) => mid + ((i / last) - 0.5) * span * 0.5);
      effMinX = mid - span * 0.25;
      effMaxX = mid + span * 0.25;
    }
    if (!Number.isFinite(rangeY) || rangeY < EPS) {
      // Flat Y axis: fabricate a nominal spread so the skeleton stays 2D.
      const span = Number.isFinite(rangeX) && rangeX >= EPS ? rangeX : 1;
      const mid = (minY + maxY) / 2;
      useY = clean.map((_, i) => mid + ((i / last) - 0.5) * span * 0.5);
      effMinY = mid - span * 0.25;
      effMaxY = mid + span * 0.25;
    }

    const scale =
      Math.min(0.7 / (effMaxX - effMinX), 0.7 / (effMaxY - effMinY)) *
      Math.min(width, height);
    const cx = (effMinX + effMaxX) / 2;
    const cy = (effMinY + effMaxY) / 2;

    const toCanvasX = (x: number) => width / 2 + (x - cx) * scale;
    const toCanvasY = (y: number) => height / 2 + (y - cy) * scale;

    // Precomputed canvas points for every joint (index-aligned with `clean`).
    const pts = clean.map((_, i) => ({
      x: toCanvasX(useX[i]),
      y: toCanvasY(useY[i]),
    }));

    ctx.save();
    if (mirrored) {
      ctx.scale(-1, 1);
      ctx.translate(-width, 0);
    }

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw bones (teal with orange outline for contrast)
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const pa = pts[startIdx];
      const pb = pts[endIdx];
      const ax = pa.x;
      const ay = pa.y;
      const bx = pb.x;
      const by = pb.y;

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
    for (let i = 0; i < clean.length; i++) {
      const p = pts[i];
      const x = p.x;
      const y = p.y;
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
