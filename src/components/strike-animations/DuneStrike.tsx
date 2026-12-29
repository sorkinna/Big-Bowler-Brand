"use client";

import type { StrikeAnimationProps } from "./types";

const assetRoot = "/images/strike-animations/dune";

export const duneStrikeAssetPaths = [
  `${assetRoot}/desert.png`,
  `${assetRoot}/sandworm-ride.png`,
  `${assetRoot}/pin.png`,
  `${assetRoot}/dust-1.png`,
  `${assetRoot}/dust-2.png`,
  `${assetRoot}/strike-title.png`,
] as const;

type Pin = {
  x: number;
  y: number;
  width: number;
  height: number;
  order: number;
  flies: boolean;
  direction: -1 | 1;
};

type PinState = Pin & {
  index: number;
  xNow: number;
  yNow: number;
  rotation: number;
  opacity: number;
  reacted: boolean;
};

const canvas = { width: 320, height: 240 } as const;
const pins: readonly Pin[] = [
  { x: 267, y: 132, width: 7, height: 24, order: 9, flies: false, direction: 1 },
  { x: 257, y: 145, width: 8, height: 27, order: 8, flies: false, direction: -1 },
  { x: 277, y: 145, width: 8, height: 27, order: 7, flies: false, direction: 1 },
  { x: 247, y: 158, width: 9, height: 31, order: 6, flies: true, direction: -1 },
  { x: 267, y: 158, width: 9, height: 31, order: 5, flies: false, direction: 1 },
  { x: 287, y: 158, width: 9, height: 31, order: 4, flies: true, direction: 1 },
  { x: 237, y: 171, width: 10, height: 35, order: 0, flies: true, direction: -1 },
  { x: 257, y: 171, width: 10, height: 35, order: 1, flies: false, direction: -1 },
  { x: 277, y: 171, width: 10, height: 35, order: 2, flies: false, direction: 1 },
  { x: 297, y: 171, width: 10, height: 35, order: 3, flies: true, direction: 1 },
];

const pinReactionStagger = 0.035;
const pinReactionDuration = 0.4;
const wormWidth = 182;
const wormHeight = wormWidth * (227 / 520);
const wormStartX = -190;
const wormEndX = 332;
const wormMouthOffsetX = (489 / 520) * wormWidth;
const wormY = 122;
const wormChargeStart = 0.5;
const wormChargeDuration = 3;
const wormTravelExponent = 1.55;
const firstPinContactX = 254;
const pinCollisionProgress =
  ((firstPinContactX - wormMouthOffsetX - wormStartX) /
    (wormEndX - wormStartX)) **
  (1 / wormTravelExponent);
const pinCollisionStart =
  wormChargeStart + wormChargeDuration * pinCollisionProgress;

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function easeOut(value: number) {
  return 1 - (1 - value) ** 3;
}

function getPinStates(elapsed: number): PinState[] {
  return pins.map((pin, index) => {
    const trigger = pinCollisionStart + pin.order * pinReactionStagger;
    const rawProgress = clamp((elapsed - trigger) / pinReactionDuration);
    const progress = easeOut(rawProgress);
    const centerX = pin.x + pin.width / 2;
    const centerY = pin.y + pin.height / 2;
    const scatterDistance = 24 + (index % 3) * 10;
    const xNow = pin.flies
      ? centerX + pin.direction * scatterDistance * progress
      : centerX - 4 * progress;
    const yNow = pin.flies
      ? centerY - (36 + (index % 3) * 9) * progress + 18 * progress ** 2
      : centerY + 3 * progress;
    const rotation = pin.direction * (pin.flies ? 300 + (index % 3) * 55 : 115) * progress;
    const opacity = pin.flies
      ? 1 - clamp((rawProgress - 0.68) / 0.32)
      : 1 - clamp(rawProgress / 0.48);

    return {
      ...pin,
      index,
      xNow,
      yNow,
      rotation,
      opacity,
      reacted: elapsed >= trigger,
    };
  });
}

function PinSprite({ pin }: { pin: PinState }) {
  return (
    <g
      transform={`translate(${(pin.xNow - pin.width / 2).toFixed(2)} ${(pin.yNow - pin.height / 2).toFixed(2)}) rotate(${pin.rotation.toFixed(1)} ${pin.width / 2} ${pin.height / 2})`}
      opacity={pin.opacity}
    >
      <image
        href={`${assetRoot}/pin.png`}
        width={pin.width}
        height={pin.height}
        imageRendering="pixelated"
      />
    </g>
  );
}

export default function DuneStrike({ elapsed }: StrikeAnimationProps) {
  const travelProgress = clamp(
    (elapsed - wormChargeStart) / wormChargeDuration,
  );
  const travel = travelProgress ** wormTravelExponent;
  const wormX = wormStartX + (wormEndX - wormStartX) * travel;
  const bob = elapsed >= wormChargeStart && elapsed < 3.5
    ? Math.sin((elapsed - wormChargeStart) * 9) * 0.85
    : 0;
  const titleReveal = easeOut(clamp((elapsed - 3.5) / 0.38));
  const collisionShake = elapsed >= 2.5 && elapsed < 2.76
    ? Math.sin(elapsed * 86) * (1 - clamp((elapsed - 2.5) / 0.26)) * 0.8
    : 0;
  const trailOpacity = elapsed >= 0.75 && elapsed < 3.5
    ? 0.2 + (Math.sin(elapsed * 8) + 1) * 0.07
    : 0;
  const pinStates = getPinStates(elapsed);
  const titleWidth = 380;
  const titleHeight = titleWidth * (215 / 835);

  return (
    <svg
      className="strike-animation-canvas"
      viewBox={`0 0 ${canvas.width} ${canvas.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="The Spice Must Bowl strike celebration"
    >
      <rect width={canvas.width} height={canvas.height} fill="#1b1623" />
      <g transform={`translate(${collisionShake.toFixed(2)} 0)`}>
        <image
          href={`${assetRoot}/desert.png`}
          width={canvas.width}
          height={canvas.height}
          preserveAspectRatio="none"
          imageRendering="pixelated"
        />

        {elapsed < 3.5 && pinStates
          .filter((pin) => !pin.flies || !pin.reacted)
          .map((pin) => <PinSprite key={`pin-behind-${pin.index}`} pin={pin} />)}

        {elapsed >= 0.75 && elapsed < 3.5 && (
          <g opacity={trailOpacity}>
            <image
              href={`${assetRoot}/dust-1.png`}
              x={wormX - 34}
              y="163"
              width="34"
              height="26"
              imageRendering="pixelated"
            />
            <image
              href={`${assetRoot}/dust-2.png`}
              x={wormX - 24}
              y="171"
              width="42"
              height="32"
              imageRendering="pixelated"
            />
          </g>
        )}

        {elapsed >= 0.5 && elapsed < 3.5 && (
          <image
            href={`${assetRoot}/sandworm-ride.png`}
            x={wormX}
            y={wormY + bob}
            width={wormWidth}
            height={wormHeight}
            preserveAspectRatio="none"
            imageRendering="pixelated"
          />
        )}

        {elapsed < 3.5 && pinStates
          .filter((pin) => pin.flies && pin.reacted)
          .map((pin) => <PinSprite key={`pin-flight-${pin.index}`} pin={pin} />)}

        {elapsed >= 3.5 && (
          <g opacity={titleReveal}>
            <ellipse
              cx="160"
              cy="119"
              rx="153"
              ry="53"
              fill="#171019"
              opacity="0.78"
            />
            <image
              href={`${assetRoot}/strike-title.png`}
              x={(canvas.width - titleWidth) / 2}
              y={(canvas.height - titleHeight) / 2}
              width={titleWidth}
              height={titleHeight}
              preserveAspectRatio="none"
              imageRendering="pixelated"
            />
          </g>
        )}
      </g>
    </svg>
  );
}