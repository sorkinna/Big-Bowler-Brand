import DuneStrike from "./DuneStrike";
import type { StrikeAnimationDefinition, StrikeAnimationId } from "./types";

export const strikeAnimations = {
  "the-spice-must-bowl": {
    id: "the-spice-must-bowl",
    name: "The Spice Must Bowl",
    duration: 5.5,
    component: DuneStrike,
  },
} as const satisfies Record<StrikeAnimationId, StrikeAnimationDefinition>;

export type { StrikeAnimationId } from "./types";