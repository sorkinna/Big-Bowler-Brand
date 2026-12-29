import type {
  EnvironmentArtwork,
  EnvironmentHotspot,
} from "@/types/environment";

export const environmentArtwork: EnvironmentArtwork = {
  src: "/images/environment/alley-reference.png",
  alt: "A vintage neighborhood bowling alley, home of the Big Bowler Brand club",
  width: 942,
  height: 1670,
};

export const environmentScene = {
  viewBox: "0 0 1 1",
  preserveAspectRatio: "none",
} as const;

export const environmentCameraSettings = {
  defaultZoom: 1,
  transitionDuration: 0.72,
  returnDuration: 0.58,
  destinationDuration: 0.2,
  easing: [0.22, 1, 0.36, 1] as [number, number, number, number],
} as const;

export const environmentHotspots = [
  {
    id: "overhead-monitors",
    name: "Scoreboard",
    destination: "scoreboard",
    accessibleDescription:
      "Open club scores, statistics, rankings, and historical results from either overhead monitor.",
    polygons: [
      [
        { x: 0.491, y: 0.178 },
        { x: 0.505, y: 0.173 },
        { x: 0.712, y: 0.173 },
        { x: 0.727, y: 0.181 },
        { x: 0.727, y: 0.271 },
        { x: 0.713, y: 0.28 },
        { x: 0.506, y: 0.28 },
        { x: 0.491, y: 0.272 },
      ],
      [
        { x: 0.74, y: 0.181 },
        { x: 0.755, y: 0.172 },
        { x: 0.954, y: 0.172 },
        { x: 0.971, y: 0.18 },
        { x: 0.971, y: 0.268 },
        { x: 0.956, y: 0.277 },
        { x: 0.755, y: 0.277 },
        { x: 0.74, y: 0.268 },
      ],
    ],
    cameraFocus: { x: 0.731, y: 0.225 },
    cameraZoom: 1.25,
  },
  {
    id: "scoring-console",
    name: "Competition",
    destination: "competition",
    accessibleDescription:
      "Open team creation, matchups, handicaps, and score entry at the scoring console.",
    polygons: [
      [
        { x: 0.711, y: 0.609 },
        { x: 0.95, y: 0.618 },
        { x: 0.986, y: 0.622 },
        { x: 0.998, y: 0.628 },
        { x: 0.999, y: 0.925 },
        { x: 0.983, y: 0.944 },
        { x: 0.738, y: 0.944 },
        { x: 0.709, y: 0.932 },
        { x: 0.709, y: 0.791 },
        { x: 0.72, y: 0.769 },
        { x: 0.715, y: 0.747 },
      ],
    ],
    cameraFocus: { x: 0.856, y: 0.785 },
    cameraZoom: 1.2,
  },
  {
    id: "ball-rack",
    name: "Players",
    destination: "players",
    accessibleDescription:
      "Open player profiles and comparisons at the rack of bowling balls.",
    polygons: [
      [
        { x: 0.208, y: 0.496 },
        { x: 0.221, y: 0.477 },
        { x: 0.246, y: 0.468 },
        { x: 0.27, y: 0.467 },
        { x: 0.295, y: 0.459 },
        { x: 0.315, y: 0.462 },
        { x: 0.338, y: 0.454 },
        { x: 0.365, y: 0.454 },
        { x: 0.381, y: 0.464 },
        { x: 0.394, y: 0.477 },
        { x: 0.4, y: 0.49 },
        { x: 0.399, y: 0.575 },
        { x: 0.389, y: 0.586 },
        { x: 0.207, y: 0.593 },
        { x: 0.205, y: 0.569 },
        { x: 0.205, y: 0.518 },
      ],
    ],
    cameraFocus: { x: 0.302, y: 0.519 },
    cameraZoom: 1.3,
  },
  {
    id: "trophy-cabinet",
    name: "Hall of Fame",
    destination: "hall-of-fame",
    accessibleDescription:
      "Open club records, achievements, and championship history in the trophy cabinet.",
    polygons: [
      [
        { x: 0, y: 0.245 },
        { x: 0.035, y: 0.252 },
        { x: 0.266, y: 0.26 },
        { x: 0.266, y: 0.447 },
        { x: 0.253, y: 0.465 },
        { x: 0, y: 0.467 },
      ],
    ],
    cameraFocus: { x: 0.133, y: 0.35 },
    cameraZoom: 1.25,
  },
  {
    id: "bulletin-board",
    name: "Club News",
    destination: "club-news",
    accessibleDescription:
      "Open upcoming events and club announcements on the bulletin board.",
    polygons: [
      [
        { x: 0.268, y: 0.283 },
        { x: 0.395, y: 0.294 },
        { x: 0.398, y: 0.42 },
        { x: 0.396, y: 0.431 },
        { x: 0.268, y: 0.43 },
      ],
    ],
    cameraFocus: { x: 0.332, y: 0.357 },
    cameraZoom: 1.25,
  },
] as const satisfies readonly EnvironmentHotspot[];