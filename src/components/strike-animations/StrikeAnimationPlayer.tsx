import { strikeAnimations } from "./registry";
import type { StrikeAnimationId } from "./types";

type StrikeAnimationPlayerProps = {
  animationId: StrikeAnimationId;
  elapsed: number;
};

export default function StrikeAnimationPlayer({
  animationId,
  elapsed,
}: StrikeAnimationPlayerProps) {
  const animation = strikeAnimations[animationId];
  const Animation = animation.component;

  return (
    <Animation elapsed={Math.max(0, Math.min(animation.duration, elapsed))} />
  );
}