import { environmentArtwork } from "./environment";
import type { NormalizedRect } from "@/types/environment";

// Inset from the glass edge on the approved artwork. The local path follows
// the curved crown, taper at the top and slight drop toward the right.
const width = 126;
const height = 82;

export const scoringConsole = {
  bounds: {
    x: 722 / environmentArtwork.width,
    y: 1065 / environmentArtwork.height,
    width: width / environmentArtwork.width,
    height: height / environmentArtwork.height,
  } satisfies NormalizedRect,
  viewBox: `0 0 ${width} ${height}`,
  glassPath: `M 63 0 C 99 0 117 4 120 12
    Q 126 29 125 57 L 124 73 Q 124 78 118 79
    Q 95 82 69 82 Q 21 81 5 76 Q 1 75 1 69
    Q -1 38 4 13 C 5 4 19 0 63 0 Z`,
  textTransform: "matrix(1 0.016 -0.018 1 1 -1)",
} as const;
