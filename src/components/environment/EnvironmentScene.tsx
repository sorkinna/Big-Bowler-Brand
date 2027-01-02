"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import EnvironmentCamera from "@/components/environment/EnvironmentCamera";
import EnvironmentBackground from "@/components/environment/EnvironmentBackground";
import DestinationShell from "../destinations/DestinationShell";
import Competition from "../destinations/competition/Competition";
import Scoreboard from "../destinations/Scoreboard";
import ScoringConsole from "./ScoringConsole";
import EnvironmentHotspots from "@/components/environment/EnvironmentHotspots";
import StrikeAnimationPreview from "@/components/strike-animations/StrikeAnimationPreview";
import {
  environmentCameraSettings,
  environmentArtwork,
  environmentHotspots,
} from "@/config/environment";
import type { EnvironmentHotspot, HotspotId } from "@/types/environment";
import type { SceneDimensions } from "@/types/environment";

type CameraPhase = "idle" | "approaching" | "destination" | "returning";

export default function EnvironmentScene() {
  const viewportRef = useRef<HTMLElement>(null);
  const destinationTitleRef = useRef<HTMLHeadingElement>(null);
  const destinationBackRef = useRef<HTMLButtonElement>(null);
  const previousPhaseRef = useRef<CameraPhase>("idle");
  const focusRestoreRef = useRef<HotspotId | null>(null);
  const [frameSize, setFrameSize] = useState<SceneDimensions | null>(null);
  const [artworkSize, setArtworkSize] = useState<SceneDimensions>({
    width: environmentArtwork.width,
    height: environmentArtwork.height,
  });
  const [selectedHotspot, setSelectedHotspot] =
    useState<EnvironmentHotspot | null>(null);
  const [phase, setPhase] = useState<CameraPhase>("idle");
  const fullScreen = selectedHotspot?.destination === "scoreboard" || selectedHotspot?.destination === "competition";
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const observer = new ResizeObserver(([entry]) => {
      setFrameSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const scale =
    frameSize && artworkSize
      ? Math.min(
          frameSize.width / artworkSize.width,
          frameSize.height / artworkSize.height,
        )
      : 0;

  const sceneViewportStyle =
    frameSize && artworkSize
      ? {
          width: artworkSize.width * scale,
          height: artworkSize.height * scale,
        }
      : undefined;

  useEffect(() => {
    if (phase === "approaching" || (phase === "destination" && !fullScreen)) {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        if (selectedHotspot) focusRestoreRef.current = selectedHotspot.id;
        setPhase("returning");
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [phase, selectedHotspot, fullScreen]);

  useEffect(() => {
    if (phase === "destination") {
      destinationTitleRef.current?.focus();
    } else if (
      phase === "idle" &&
      previousPhaseRef.current === "returning" &&
      focusRestoreRef.current
    ) {
      const hotspotId = focusRestoreRef.current;
      focusRestoreRef.current = null;
      requestAnimationFrame(() => {
        viewportRef.current
          ?.querySelector<HTMLButtonElement>(
            `[data-hotspot-button="${hotspotId}"]`,
          )
          ?.focus();
      });
    }

    previousPhaseRef.current = phase;
  }, [phase]);

  function handleSelect(hotspot: EnvironmentHotspot) {
    if (phase !== "idle") return;
    setSelectedHotspot(hotspot);
    setPhase("approaching");
  }

  function handleCameraComplete() {
    if (phase === "approaching") {
      setPhase("destination");
    } else if (phase === "returning") {
      setPhase("idle");
      setSelectedHotspot(null);
    }
  }

  function handleBack() {
    if (!selectedHotspot || phase === "returning") return;
    focusRestoreRef.current = selectedHotspot.id;
    setPhase("returning");
  }

  const isReturning = phase === "returning";
  const cameraActive = phase !== "idle";
  const cameraFocus =
    selectedHotspot && phase !== "returning"
      ? selectedHotspot.cameraFocus
      : null;
  const cameraZoom =
    selectedHotspot?.cameraZoom ?? environmentCameraSettings.defaultZoom;

  return (
    <main
      className="environment-scene"
      aria-label="Big Bowler Brand bowling alley"
      ref={viewportRef}
    >
      {sceneViewportStyle && (
        <section
          className="environment-scene__frame"
          style={sceneViewportStyle}
        >
            <EnvironmentCamera
              focus={cameraFocus}
              zoom={cameraZoom}
              size={sceneViewportStyle}
              viewport={sceneViewportStyle}
              returning={isReturning}
              reducedMotion={shouldReduceMotion === true}
              onAnimationComplete={handleCameraComplete}
            >
              <EnvironmentBackground onLoad={setArtworkSize} cameraActive={cameraActive} />
              <ScoringConsole />
              <EnvironmentHotspots
                hotspots={environmentHotspots}
                disabled={phase !== "idle"}
                visible={!cameraActive}
                onSelect={handleSelect}
              />
            </EnvironmentCamera>
        </section>
      )}
      <AnimatePresence initial={false}>
        {phase === "destination" && selectedHotspot && fullScreen && (
          <DestinationShell
            key={selectedHotspot.destination}
            terminal={selectedHotspot.destination === "competition"}
            title={selectedHotspot.name}
            onBack={handleBack}
          >
            {selectedHotspot.destination === "competition" ? <Competition /> : <Scoreboard />}
          </DestinationShell>
        )}
        {phase === "destination" && selectedHotspot && !fullScreen && (
          <motion.section
            key={selectedHotspot.destination}
            className="environment-destination"
            role="dialog"
            aria-modal="true"
            aria-labelledby="environment-destination-title"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{
              duration: shouldReduceMotion
                ? 0
                : environmentCameraSettings.destinationDuration,
              ease: environmentCameraSettings.easing,
            }}
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              if (
                (event.shiftKey && event.target === destinationTitleRef.current) ||
                (!event.shiftKey && event.target === destinationBackRef.current)
              ) {
                event.preventDefault();
                if (event.shiftKey) destinationBackRef.current?.focus();
                else destinationTitleRef.current?.focus();
              }
            }}
          >
            <h1
              id="environment-destination-title"
              ref={destinationTitleRef}
              tabIndex={0}
            >
              {selectedHotspot.name}
            </h1>
            <p>This club destination is being prepared.</p>
            <button
              ref={destinationBackRef}
              type="button"
              onClick={handleBack}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Back to alley
            </button>
          </motion.section>
        )}
      </AnimatePresence>
      <StrikeAnimationPreview />
    </main>
  );
}