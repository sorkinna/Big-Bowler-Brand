"use client";

import type { ReactNode } from "react";
import { motion } from "motion/react";
import { environmentCameraSettings } from "@/config/environment";
import type { NormalizedPoint, SceneDimensions } from "@/types/environment";

type EnvironmentCameraProps = {
  children: ReactNode;
  focus: NormalizedPoint | null;
  zoom: number;
  size: SceneDimensions;
  viewport: SceneDimensions;
  returning: boolean;
  reducedMotion: boolean;
  onAnimationComplete: () => void;
};

export default function EnvironmentCamera({
  children,
  focus,
  zoom,
  size,
  viewport,
  returning,
  reducedMotion,
  onAnimationComplete,
}: EnvironmentCameraProps) {
  const minimumCoverZoom = Math.max(
    viewport.width / size.width,
    viewport.height / size.height,
  );
  const targetZoom = focus
    ? Math.max(zoom, minimumCoverZoom)
    : environmentCameraSettings.defaultZoom;
  const maxTranslateX = Math.max(
    0,
    (size.width * targetZoom - viewport.width) / 2,
  );
  const maxTranslateY = Math.max(
    0,
    (size.height * targetZoom - viewport.height) / 2,
  );
  const focusX = focus ? (0.5 - focus.x) * size.width * targetZoom : 0;
  const focusY = focus ? (0.5 - focus.y) * size.height * targetZoom : 0;
  const target = {
    x: Math.max(-maxTranslateX, Math.min(maxTranslateX, focusX)),
    y: Math.max(-maxTranslateY, Math.min(maxTranslateY, focusY)),
    scale: targetZoom,
  };

  return (
    <motion.div
      className="environment-camera__content"
      initial={false}
      animate={target}
      transition={{
        duration: reducedMotion
          ? 0
          : returning
            ? environmentCameraSettings.returnDuration
            : environmentCameraSettings.transitionDuration,
        ease: environmentCameraSettings.easing,
      }}
      onAnimationComplete={onAnimationComplete}
    >
      {children}
    </motion.div>
  );
}