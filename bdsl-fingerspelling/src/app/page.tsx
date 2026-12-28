"use client";

import { useCallback, useMemo, useState } from "react";
import { BDSL_LEVELS } from "@/data/bdslLevels";
import { useHandLandmarker } from "@/hooks/useHandLandmarker";
import { BdslWord, GameState, HandPreference, LevelStats } from "@/types/game";
import { CameraCalibrator } from "@/components/CameraCalibrator";
import { GameArena } from "@/components/GameArena";
import { HandSelector } from "@/components/HandSelector";
import { LandingScreen } from "@/components/LandingScreen";
import { LevelGrid } from "@/components/LevelGrid";
import { LevelSummary } from "@/components/LevelSummary";
import { Navbar } from "@/components/Navbar";

export default function HomePage() {
  const [gameState, setGameState] = useState<GameState>("LANDING");
  const [handPreference, setHandPreference] = useState<HandPreference>("RIGHT");
  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const [unlockedUpToLevel, setUnlockedUpToLevel] = useState<number>(1);
  const [completedLevels, setCompletedLevels] = useState<
    Record<number, LevelStats>
  >({});
  const [lastLevelStats, setLastLevelStats] = useState<LevelStats | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [modelMode, setModelMode] = useState<"tfjs" | "heuristic">("heuristic");
  const [selectedWord, setSelectedWord] = useState<BdslWord | null>(null);
  const [playSessionKey, setPlaySessionKey] = useState<number>(0);

  // Keep webcam + MediaPipe active during calibration and live gameplay
  const cameraEnabled =
    gameState === "CAMERA_SETUP" || gameState === "PLAYING";

  const {
    videoRef,
    landmarkData,
    handDetected,
    isLoadingModel,
    cameraReady,
    error,
    retryCamera,
  } = useHandLandmarker({
    enabled: cameraEnabled,
    handPreference,
  });

  const activeLevel = useMemo(
    () => BDSL_LEVELS.find((lvl) => lvl.id === currentLevelId) ?? BDSL_LEVELS[0],
    [currentLevelId]
  );

  const handleSelectHand = useCallback((hand: HandPreference) => {
    setHandPreference(hand);
    setGameState("CAMERA_SETUP");
  }, []);

  const handleCalibrated = useCallback(() => {
    setGameState("LEVEL_SELECT");
  }, []);

  const handleStartLevel = useCallback((levelId: number) => {
    setCurrentLevelId(levelId);
    setSelectedWord(null);
    setPlaySessionKey((k) => k + 1);
    setGameState("PLAYING");
  }, []);

  const handleStartWord = useCallback((levelId: number, word: BdslWord) => {
    setCurrentLevelId(levelId);
    setSelectedWord(word);
    setPlaySessionKey((k) => k + 1);
    setGameState("PLAYING");
  }, []);

  const handleLevelComplete = useCallback(
    (stats: LevelStats) => {
      setLastLevelStats(stats);
      if (!selectedWord) {
        setCompletedLevels((prev) => ({
          ...prev,
          [stats.levelId]: stats,
        }));
        setUnlockedUpToLevel((prev) =>
          Math.min(BDSL_LEVELS.length, Math.max(prev, stats.levelId + 1))
        );
      }
      setGameState("LEVEL_COMPLETE");
    },
    [selectedWord]
  );

  const handleRetryLevel = useCallback(() => {
    setPlaySessionKey((k) => k + 1);
    setGameState("PLAYING");
  }, []);

  const handleNextLevel = useCallback(() => {
    const nextId = Math.min(BDSL_LEVELS.length, currentLevelId + 1);
    setCurrentLevelId(nextId);
    setSelectedWord(null);
    setPlaySessionKey((k) => k + 1);
    setGameState("PLAYING");
  }, [currentLevelId]);

  const handleGoLevels = useCallback(() => {
    setGameState("LEVEL_SELECT");
  }, []);

  const handleGoPractice = useCallback(() => {
    setPlaySessionKey((k) => k + 1);
    setGameState("PLAYING");
  }, []);

  return (
    <div className="min-h-screen bg-transparent text-[#F8FAFC]">
      <Navbar
        gameState={gameState}
        currentLevelId={currentLevelId}
        handPreference={gameState === "LANDING" ? null : handPreference}
        soundEnabled={soundEnabled}
        modelMode={modelMode}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onGoHome={() => setGameState("LANDING")}
        onGoLevels={handleGoLevels}
        onGoPractice={handleGoPractice}
      />

      <main>
        {gameState === "LANDING" && (
          <LandingScreen onStartLearning={() => setGameState("HAND_SELECTION")} />
        )}

        {gameState === "HAND_SELECTION" && (
          <HandSelector
            selectedHand={handPreference}
            onSelectHand={handleSelectHand}
            onBack={() => setGameState("LANDING")}
          />
        )}

        {gameState === "CAMERA_SETUP" && (
          <CameraCalibrator
            videoRef={videoRef}
            landmarkData={landmarkData}
            handDetected={handDetected}
            isLoadingModel={isLoadingModel}
            cameraReady={cameraReady}
            error={error}
            handPreference={handPreference}
            onRetry={retryCamera}
            onCalibrated={handleCalibrated}
            onBack={() => setGameState("HAND_SELECTION")}
          />
        )}

        {gameState === "LEVEL_SELECT" && (
          <LevelGrid
            unlockedUpToLevel={unlockedUpToLevel}
            completedLevels={completedLevels}
            handPreference={handPreference}
            onSelectLevel={handleStartLevel}
            onSelectWord={handleStartWord}
            onChangeHand={() => setGameState("HAND_SELECTION")}
          />
        )}

        {gameState === "PLAYING" && (
          <GameArena
            key={`${activeLevel.id}-${selectedWord?.word ?? "all"}-${playSessionKey}`}
            level={activeLevel}
            selectedWord={selectedWord}
            handPreference={handPreference}
            soundEnabled={soundEnabled}
            videoRef={videoRef}
            landmarkData={landmarkData}
            handDetected={handDetected}
            cameraReady={cameraReady}
            onModeChange={setModelMode}
            onLevelComplete={handleLevelComplete}
            onExitToLevels={() => setGameState("LEVEL_SELECT")}
          />
        )}

        {gameState === "LEVEL_COMPLETE" && lastLevelStats && (
          <LevelSummary
            level={activeLevel}
            stats={lastLevelStats}
            hasNextLevel={currentLevelId < BDSL_LEVELS.length}
            onRetry={handleRetryLevel}
            onNextLevel={handleNextLevel}
            onAllLevels={() => setGameState("LEVEL_SELECT")}
          />
        )}
      </main>
    </div>
  );
}
