"use client";

import { useSyncExternalStore } from "react";
import { environmentScene } from "@/config/environment";
import { scoringConsole } from "@/config/scoringConsole";
import styles from "./ScoringConsole.module.css";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function calibrationEnabled() {
  return process.env.NODE_ENV === "development" &&
    new URLSearchParams(window.location.search).get("debug") === "console";
}

const { bounds, glassPath, viewBox, textTransform } = scoringConsole;

export default function ScoringConsole() {
  const debug = useSyncExternalStore(subscribe, calibrationEnabled, () => false);

  return (
    <svg
      className={styles.layer}
      viewBox={environmentScene.viewBox}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <svg {...bounds} viewBox={viewBox} preserveAspectRatio="none">
        <defs>
          <clipPath id="console-glass">
            <path d={glassPath} />
          </clipPath>
          <radialGradient id="console-phosphor" r="65%">
            <stop stopColor="#193d28" />
            <stop offset="0.75" stopColor="#0b2217" />
            <stop offset="1" stopColor="#041009" />
          </radialGradient>
          <pattern id="console-scan" width="1" height="3" patternUnits="userSpaceOnUse">
            <rect width="1" height="1" opacity="0.13" />
          </pattern>
        </defs>
        <g clipPath="url(#console-glass)">
          {/* Let the original glass reflections show through the phosphor. */}
          <rect width="100%" height="100%" fill="url(#console-phosphor)" opacity="0.89" />
          <g className={styles.terminal} transform={textTransform} textAnchor="middle">
            <text x="63" y="18" fontSize="11">BIG BOWLER BRAND</text>
            <path d="M11 23 H115" stroke="currentColor" opacity="0.45" />
            <text x="63" y="37" fontSize="12">WELCOME, BOWLER</text>
            <text x="63" y="50" fontSize="9.5" opacity="0.84">LANES 01 &amp; 02 READY</text>
            <text x="59" y="68" fontSize="12">PRESS TO BEGIN</text>
            <rect className={styles.cursor} x="112" y="59" width="6" height="10" />
          </g>
          <rect width="100%" height="100%" fill="url(#console-scan)" />
        </g>
        {debug && <path d={glassPath} fill="none" stroke="#ff6557" strokeWidth="2" />}
      </svg>
      {debug && (
        <g fill="#ffdf84" fontFamily="monospace">
          <rect {...bounds} fill="none" stroke="#ffdf84" strokeWidth="0.001" />
          <svg
            x={bounds.x - 0.49}
            y={bounds.y}
            width="0.48"
            height={bounds.height}
            viewBox="0 0 452 82"
            preserveAspectRatio="none"
            fontSize="22"
          >
            <rect width="452" height="82" fill="#100d0c" opacity="0.92" />
            <text x="12" y="32">
              CONSOLE · X {bounds.x.toFixed(6)} Y {bounds.y.toFixed(6)}
            </text>
            <text x="12" y="65">
              W {bounds.width.toFixed(6)} H {bounds.height.toFixed(6)}
            </text>
          </svg>
        </g>
      )}
    </svg>
  );
}
