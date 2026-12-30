export type Bowler = {
  id: string;
  displayName: string;
  videoSrc: string;
  thumbnailSrc?: string;
  // Seconds from the beginning of this clip.
  events: {
    ballRelease?: number;
    pinImpact: number;
    pinsetterReset?: number;
    ballReturn?: number;
  };
  holdForStrike?: boolean;
};

export const bowlers = {
  prototype: {
    id: "prototype",
    displayName: "Prototype Bowler",
    videoSrc: "/videos/environment/bowler-prototype.mp4",
    events: { pinImpact: 5.4 }, // Provisional first visible pin movement.
    holdForStrike: true,
  },
} satisfies Record<string, Bowler>;
