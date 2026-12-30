"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";
import {
  crtScreenDesign,
  crtScreens,
  strikeTimelineSettings,
} from "@/config/environment";
import StrikeAnimationPlayer from "@/components/strike-animations/StrikeAnimationPlayer";
import { duneStrikeAssetPaths } from "@/components/strike-animations/DuneStrike";

type ScoreRow = {
  name: string;
  rolls: readonly string[];
  total: number;
};

const laneScores: Record<"lane-1" | "lane-2", readonly ScoreRow[]> = {
  "lane-1": [
    {
      name: "M. RIVERA",
      rolls: ["X", "8/", "9-", "X", "7/", "X", "8-", "9/", "X", "7/"],
      total: 172,
    },
    {
      name: "J. WALKER",
      rolls: ["9/", "X", "8/", "7-", "X", "9/", "X", "8/", "9-", "X"],
      total: 171,
    },
  ],
  "lane-2": [
    {
      name: "A. PARK",
      rolls: ["X", "X", "8/", "9-", "X", "8/", "X", "9/", "8-", "X"],
      total: 181,
    },
    {
      name: "D. REED",
      rolls: ["7/", "X", "9/", "X", "8-", "X", "X", "7/", "X", "9/"],
      total: 185,
    },
  ],
};

const updatedLaneOneScores: readonly ScoreRow[] = [
  {
    name: "M. RIVERA",
    rolls: ["X", "X", "X", "X", "X", "X", "X", "X", "X", "X"],
    total: 300,
  },
  {
    name: "J. WALKER",
    rolls: ["9/", "X", "8/", "X", "9/", "X", "X", "9/", "X", "8/"],
    total: 226,
  },
];

function subscribeToCRTDebug(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function getCRTDebugSnapshot() {
  return (
    process.env.NODE_ENV === "development" &&
    new URLSearchParams(window.location.search).get("debug") === "crt"
  );
}

function getServerCRTDebugSnapshot() {
  return false;
}

function useStrikeTimeline(reducedMotion: boolean | null) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;

    let frame = 0;
    let elapsedBeforePause = 0;
    let cycleStartedAt = performance.now();

    const tick = (now: number) => {
      if (document.hidden) return;
      const cycleElapsed =
        (elapsedBeforePause + (now - cycleStartedAt) / 1000) %
        strikeTimelineSettings.cycleDuration;
      const frameStep = 1 / strikeTimelineSettings.renderFramesPerSecond;
      setElapsed(Math.floor(cycleElapsed / frameStep) * frameStep);
      frame = requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) {
        elapsedBeforePause =
          (elapsedBeforePause + (performance.now() - cycleStartedAt) / 1000) %
          strikeTimelineSettings.cycleDuration;
      } else {
        cycleStartedAt = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reducedMotion]);

  return elapsed;
}

function usePreloadDuneAssets() {
  const imageCache = useRef<HTMLImageElement[]>([]);

  useEffect(() => {
    imageCache.current = duneStrikeAssetPaths.map((src) => {
      const image = new Image();
      image.src = src;
      return image;
    });
  }, []);
}

function ScoreGrid({
  laneId,
  laneLabel,
  updated = false,
}: {
  laneId: "lane-1" | "lane-2";
  laneLabel: string;
  updated?: boolean;
}) {
  const players = laneId === "lane-1" && updated
    ? updatedLaneOneScores
    : laneScores[laneId];

  return (
    <g className="crt-screen__score-grid">
      <text className="crt-screen__lane-title" x="160" y="44" textAnchor="middle">
        {laneLabel.toUpperCase()}
      </text>
      <line className="crt-screen__row-divider" x1="10" x2="310" y1="112" y2="112" />
      {players.map((player, row) => {
        const rowY = 49 + row * 69;
        return (
          <g className="crt-screen__player-row" key={player.name}>
            <text className="crt-screen__player-name" x="11" y={rowY + 13}>
              {player.name}
            </text>
            <text className="crt-screen__total-label" x="280" y={rowY + 26} textAnchor="middle">
              TOTAL
            </text>
            {player.rolls.map((roll, frame) => {
              const x = 10 + frame * 23.4;
              return (
                <g key={`${player.name}-${frame}`}>
                  <rect
                    className="crt-screen__frame-cell"
                    x={x}
                    y={rowY + 18}
                    width="23.4"
                    height="34"
                  />
                  <text
                    className="crt-screen__frame-label"
                    x={x + 11.7}
                    y={rowY + 28}
                    textAnchor="middle"
                  >
                    {frame + 1}
                  </text>
                  <text
                    className="crt-screen__roll"
                    x={x + 11.7}
                    y={rowY + 47}
                    textAnchor="middle"
                  >
                    {roll}
                  </text>
                </g>
              );
            })}
            <text className="crt-screen__total" x="280" y={rowY + 51} textAnchor="middle">
              {player.total}
            </text>
          </g>
        );
      })}
    </g>
  );
}

type CRTProps = {
  // Undefined selects the illustrative homepage clock. Null shows the score.
  strikeElapsed?: number | null;
  updated?: boolean;
};

export default function CRTScoreboards({ strikeElapsed, updated }: CRTProps) {
  const debugMode = useSyncExternalStore(
    subscribeToCRTDebug,
    getCRTDebugSnapshot,
    getServerCRTDebugSnapshot,
  );
  const reducedMotion = useReducedMotion();
  const elapsed = useStrikeTimeline(strikeElapsed !== undefined || reducedMotion);
  const { laneOneAnimationStart, animationDuration, updatedScoreStart } =
    strikeTimelineSettings;
  const offset = elapsed - laneOneAnimationStart;
  const celebration = strikeElapsed === undefined
    ? (offset >= 0 && offset < animationDuration ? offset : null)
    : strikeElapsed;
  usePreloadDuneAssets();

  return (
    <svg
      className="environment-crt__layer"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {crtScreens.map((screen) => {
        const clipId = `crt-glass-${screen.id}`;
        const glowId = `crt-glow-${screen.id}`;
        const edgeId = `crt-edge-${screen.id}`;
        const reflectionId = `crt-reflection-${screen.id}`;
        const scanlineId = `crt-scanlines-${screen.id}`;
        const screenBounds = screen.bounds;
        const laneOneScoreUpdated =
          screen.id === "lane-1" && (updated ?? elapsed >= updatedScoreStart);

        return (
          <svg
            key={screen.id}
            className="crt-screen"
            x={screenBounds.x}
            y={screenBounds.y}
            width={screenBounds.width}
            height={screenBounds.height}
            viewBox={crtScreenDesign.viewBox}
            preserveAspectRatio="none"
            overflow="hidden"
          >
            <defs>
              <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                <path d={screen.localGlassPath} />
              </clipPath>
              <radialGradient id={glowId} cx="50%" cy="43%" r="76%">
                <stop offset="0%" stopColor="#2878ff" />
                <stop offset="58%" stopColor="#1154d8" />
                <stop offset="100%" stopColor="#05266f" />
              </radialGradient>
              <radialGradient id={edgeId} cx="50%" cy="48%" r="72%">
                <stop offset="58%" stopColor="#020a27" stopOpacity="0" />
                <stop offset="100%" stopColor="#010719" stopOpacity="0.72" />
              </radialGradient>
              <linearGradient id={reflectionId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e4efff" stopOpacity="0.2" />
                <stop offset="45%" stopColor="#c0d8ff" stopOpacity="0.045" />
                <stop offset="100%" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <pattern
                id={scanlineId}
                width="2"
                height="4"
                patternUnits="userSpaceOnUse"
              >
                <rect width="2" height="1" fill="#c8dbff" fillOpacity="0.16" />
              </pattern>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              {screen.id === "lane-1" && celebration !== null ? (
                <StrikeAnimationPlayer
                  animationId="the-spice-must-bowl"
                  elapsed={celebration}
                />
              ) : (
                <>
                  <rect width="320" height="220" fill={`url(#${glowId})`} />
                  <ScoreGrid
                    laneId={screen.id}
                    laneLabel={screen.label}
                    updated={laneOneScoreUpdated}
                  />
                </>
              )}
              <path
                d="M 15 22 C 58 4 99 5 155 8 L 112 24 C 74 23 45 38 25 68 Z"
                fill={`url(#${reflectionId})`}
              />
              <rect
                width="320"
                height="220"
                fill={`url(#${scanlineId})`}
                opacity="0.62"
              />
              <rect width="320" height="220" fill={`url(#${edgeId})`} />
              <path
                className="crt-screen__glass-edge"
                d={screen.localGlassPath}
              />
            </g>

            {debugMode && (
              <g className="crt-screen__debug">
                <path d={screen.localGlassPath} />
                {screen.calibrationPoints.map((point, index) => (
                  <circle
                    key={index}
                    cx={point.x * 320}
                    cy={point.y * 220}
                    r="5"
                  />
                ))}
                <text x="10" y="18">
                  {screen.label}
                </text>
              </g>
            )}
          </svg>
        );
      })}
    </svg>
  );
}