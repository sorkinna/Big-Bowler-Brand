"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import EnvironmentBackground from "@/components/environment/EnvironmentBackground";
import EnvironmentHotspots from "@/components/environment/EnvironmentHotspots";
import { environmentHotspots } from "@/config/environment";
import type { SceneDimensions } from "@/types/environment";
import type { DestinationId } from "@/types/environment";

export default function EnvironmentScene() {
  const frameRef = useRef<HTMLElement>(null);
  const [frameSize, setFrameSize] = useState<SceneDimensions | null>(null);
  const [artworkSize, setArtworkSize] = useState<SceneDimensions | null>(null);
  const [selectedDestination, setSelectedDestination] =
    useState<DestinationId | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const observer = new ResizeObserver(([entry]) => {
      setFrameSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const scale =
    frameSize && artworkSize
      ? Math.min(
          frameSize.width / artworkSize.width,
          frameSize.height / artworkSize.height,
        )
      : 0;

  const planeStyle =
    frameSize && artworkSize
      ? {
          width: artworkSize.width * scale,
          height: artworkSize.height * scale,
        }
      : undefined;

  const selectedHotspot = environmentHotspots.find(
    (hotspot) => hotspot.destination === selectedDestination,
  );

  useEffect(() => {
    if (!selectedDestination) return;
    const timeout = setTimeout(() => setSelectedDestination(null), 5000);
    return () => clearTimeout(timeout);
  }, [selectedDestination]);

  return (
    <main className="environment-scene" aria-label="Big Bowler Brand bowling alley">
      <section className="environment-scene__frame" ref={frameRef}>
        <EnvironmentBackground onLoad={setArtworkSize} />
        {planeStyle && (
          <div className="environment-scene__plane" style={planeStyle}>
            <EnvironmentHotspots
              hotspots={environmentHotspots}
              onSelect={(hotspot) =>
                setSelectedDestination(hotspot.destination)
              }
            />
          </div>
        )}
        {selectedHotspot && (
          <div
            className="environment-selection"
            id="selected-destination"
            role="status"
            aria-live="polite"
          >
            <span>{selectedHotspot.name} selected</span>
            <button
              type="button"
              aria-label="Dismiss selected destination"
              onClick={() => setSelectedDestination(null)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>
    </main>
  );
}