import type { ComponentType } from "react";

export type StrikeAnimationId = "the-spice-must-bowl";

export type StrikeAnimationProps = {
  elapsed: number;
};

export type StrikeAnimationDefinition = {
  id: StrikeAnimationId;
  name: string;
  duration: number;
  component: ComponentType<StrikeAnimationProps>;
};