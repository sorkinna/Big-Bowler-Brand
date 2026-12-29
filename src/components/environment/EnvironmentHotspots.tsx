"use client";

import { useState, useSyncExternalStore } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { environmentScene } from "@/config/environment";
import type {
  EnvironmentHotspot,
  HotspotId,
  NormalizedPoint,
} from "@/types/environment";

type EnvironmentHotspotsProps = {
  hotspots: readonly EnvironmentHotspot[];
  onSelect: (hotspot: EnvironmentHotspot) => void;
  disabled?: boolean;
  visible?: boolean;
};

const debugColors: Record<HotspotId, string> = {
  "overhead-monitors": "#efad4f",
  "scoring-console": "#79c9a2",
  "ball-rack": "#79b6d1",
  "trophy-cabinet": "#df8290",
  "bulletin-board": "#d8c16f",
};

function subscribeToDebugQuery(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function getDebugQuerySnapshot() {
  return (
    process.env.NODE_ENV === "development" &&
    new URLSearchParams(window.location.search).get("debug") === "hotspots"
  );
}

function getServerDebugQuerySnapshot() {
  return false;
}

export default function EnvironmentHotspots({
  hotspots,
  onSelect,
  disabled = false,
  visible = true,
}: EnvironmentHotspotsProps) {
  const debugMode = useSyncExternalStore(
    subscribeToDebugQuery,
    getDebugQuerySnapshot,
    getServerDebugQuerySnapshot,
  );
  const [pointerPoint, setPointerPoint] = useState<NormalizedPoint | null>(null);
  const [hoveredId, setHoveredId] = useState<HotspotId | null>(null);
  const [focusedId, setFocusedId] = useState<HotspotId | null>(null);

  function updatePointerPoint(event: ReactPointerEvent<SVGSVGElement>) {
    if (!debugMode) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    setPointerPoint({
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    });
  }

  const contextId = visible ? (hoveredId ?? focusedId) : null;
  const contextHotspot = hotspots.find((hotspot) => hotspot.id === contextId);

  return (
    <div
      className={`environment-hotspots${visible ? "" : " environment-hotspots--inactive"}`}
      aria-hidden={!visible}
    >
      <svg
        className="environment-scene__overlays"
        viewBox={environmentScene.viewBox}
        preserveAspectRatio={environmentScene.preserveAspectRatio}
        aria-hidden="true"
        onPointerMove={updatePointerPoint}
        onPointerDown={updatePointerPoint}
      >
        {hotspots.map((hotspot) => {
          const active =
            hoveredId === hotspot.id ||
            focusedId === hotspot.id;
          const debugColor = debugColors[hotspot.id];

          return (
            <g key={hotspot.id}>
              {hotspot.polygons.map((polygon, index) => (
                <polygon
                  key={`${hotspot.id}-${index}`}
                  className={[
                    "environment-hotspot",
                    active && "is-active",
                    focusedId === hotspot.id && "is-keyboard-focused",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-hotspot-id={hotspot.id}
                  points={polygon.map(({ x, y }) => `${x},${y}`).join(" ")}
                  fill={debugMode ? debugColor : "transparent"}
                  fillOpacity={debugMode ? 0.24 : 0}
                  stroke={debugMode ? debugColor : "transparent"}
                  strokeWidth={debugMode ? 0.0025 : 0.003}
                  pointerEvents={disabled ? "none" : "all"}
                  vectorEffect="non-scaling-stroke"
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") setHoveredId(hotspot.id);
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") setHoveredId(null);
                  }}
                  onClick={() => {
                    if (disabled) return;
                    setHoveredId(null);
                    setFocusedId(null);
                    onSelect(hotspot);
                  }}
                />
              ))}
              {debugMode && (
                <text
                  className="environment-hotspots__debug-label"
                  x={hotspot.cameraFocus.x}
                  y={hotspot.cameraFocus.y}
                  textAnchor="middle"
                >
                  {hotspot.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {contextHotspot && (
        <span
          className="environment-hotspots__context-label"
          style={{
            left: `${contextHotspot.cameraFocus.x * 100}%`,
            top: `${contextHotspot.cameraFocus.y * 100}%`,
            transform:
              contextHotspot.cameraFocus.x > 0.74
                ? "translate(-100%, -125%)"
                : contextHotspot.cameraFocus.x < 0.17
                  ? "translate(0, -125%)"
                  : "translate(-50%, -125%)",
          }}
        >
          {contextHotspot.name}
        </span>
      )}

      {debugMode && visible && (
        <output className="environment-hotspots__coordinates" aria-live="polite">
          {pointerPoint
            ? `Scene x ${pointerPoint.x.toFixed(3)} · y ${pointerPoint.y.toFixed(3)}`
            : "Move or tap to inspect scene coordinates"}
        </output>
      )}

      <nav
        className="environment-hotspots__accessible-nav"
        aria-label="Bowling alley destinations"
      >
        {hotspots.map((hotspot) => (
          <button
            key={hotspot.id}
            type="button"
            data-hotspot-button={hotspot.id}
            aria-label={`${hotspot.name}. ${hotspot.accessibleDescription}`}
            disabled={disabled}
            onPointerDown={() => {
              setHoveredId(null);
              setFocusedId(null);
            }}
            onFocus={(event) => {
              setFocusedId(
                event.currentTarget.matches(":focus-visible")
                  ? hotspot.id
                  : null,
              );
            }}
            onBlur={() => setFocusedId(null)}
            onClick={(event) => {
              if (disabled) return;
              setHoveredId(null);
              const keyboardActivation =
                event.detail === 0 &&
                event.currentTarget.matches(":focus-visible");
              setFocusedId(keyboardActivation ? hotspot.id : null);
              onSelect(hotspot);
            }}
          >
            {hotspot.name}
          </button>
        ))}
      </nav>
    </div>
  );
}