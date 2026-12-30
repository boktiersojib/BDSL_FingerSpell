"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, RefreshCw, Scan, Video } from "lucide-react";

interface VideoReferencePlayerProps {
  classId?: number;
  letter: string;
  mirrored?: boolean;
}

/**
 * VideoReferencePlayer
 *
 * Lightweight HTML5 <video> reference player for BDSL49 sign videos.
 * Expects video files at `/videos/bdsl/<classId>.mp4`. When no video file
 * exists for the target letter/class, renders a clean fallback state.
 *
 * Controls: play/pause, loop, speed toggle (0.5x / 1x).
 *
 * This component is intentionally memoization-friendly: its props
 * (classId, letter, mirrored) do not change on every prediction tick, so
 * React.memo at the call site prevents the live prediction loop from
 * forcing re-renders of the video player.
 */

export function VideoReferencePlayer({
  classId,
  letter,
  mirrored = true,
}: VideoReferencePlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mountedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<"0.5x" | "1x">("1x");
  const [loop, setLoop] = useState(true);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const videoSrc = classId != null ? `/videos/bdsl/${classId}.mp4` : null;

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {
        // Autoplay may be blocked until user interaction.
        setPlaying(false);
      });
      setPlaying(true);
    } else {
      video.pause();
      setPlaying(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const video = videoRef.current;
    if (!video) return;

    video.style.transform = mirrored ? "scaleX(-1)" : "scaleX(1)";

    const onError = () => {
      setError(true);
      setLoaded(false);
    };
    const onLoaded = () => {
      setLoaded(true);
      setError(false);
    };
    const onEnded = () => {
      setPlaying(false);
    };

    video.addEventListener("error", onError);
    video.addEventListener("loadedmetadata", onLoaded);
    video.addEventListener("ended", onEnded);

    video.playbackRate = speed === "0.5x" ? 0.5 : 1;
    video.loop = loop;

    if (playing && videoSrc) {
      video.play().catch(() => {
        setPlaying(false);
      });
    } else if (!playing) {
      video.pause();
    }

    return () => {
      video.removeEventListener("error", onError);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("ended", onEnded);
      video.pause();
      video.src = "";
      video.load();
    };
  }, [videoSrc, playing, speed, loop, mirrored]);

  // Re-point the <video> src when the class/letter changes.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoSrc) return;
    video.src = videoSrc;
    video.load();
    setError(false);
    setLoaded(false);
  }, [videoSrc]);

  if (!videoSrc || error) {
    return (
      <div
        className="flex flex-col items-center justify-center h-full w-full bg-[#0A0D12] rounded-2xl border border-white/[0.08]"
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full border border-white/[0.08] bg-[#0A0D12]/50 mb-3"
        >
          <Video className="h-8 w-8 text-[#94A3B8]" />
        </div>
        <p className="text-xs font-bold text-[#94A3B8] mb-1">
          No reference video for {letter}
        </p>
        <p className="text-[10px] text-[#94A3B8]/70 max-w-xs text-center">
          Add{" "}
          <code className="text-teal-400">
            /videos/bdsl/{classId ?? 0}.mp4
          </code>{" "}
          to enable the video reference.
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full min-h-[240px] bg-[#0A0D12] rounded-2xl border border-white/[0.08] overflow-hidden"
    >
      <video
        ref={videoRef}
        className="block w-full h-full object-cover"
        playsInline
        muted
      />
      {!loaded && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A0D12]/80"
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full border border-teal-500/30 bg-teal-500/5 mb-2"
          >
            <Scan className="h-5 w-5 text-teal-400 animate-pulse" />
          </div>
          <p className="text-xs text-[#94A3B8]">
            Loading reference video…
          </p>
        </div>
      )}
      <div
        className="absolute bottom-0 left-0 right-0 p-2 bg-[#0A0D12]/90 backdrop-blur-sm border-t border-white/[0.05] flex flex-wrap items-center justify-between gap-2"
      >
        <button
          type="button"
          onClick={togglePlay}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#0A0D12] text-[#F8FAFC] hover:border-teal-500/40 hover:text-teal-400"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setLoop((l) => !l)}
          className={`flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#0A0D12] text-[#F8FAFC] ${
            loop ? "border-teal-500/40 text-teal-400" : ""
          } hover:border-teal-500/40 hover:text-teal-400`}
          aria-label={loop ? "Loop on" : "Loop off"}
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setSpeed((s) => (s === "1x" ? "0.5x" : "1x"))}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.12] bg-[#0A0D12] text-[#F8FAFC] hover:border-orange-500/40 hover:text-orange-400"
          aria-label={`Speed ${speed}`}
        >
          {speed}
        </button>
      </div>
    </div>
  );
}
