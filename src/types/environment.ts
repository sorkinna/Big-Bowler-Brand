export type SceneDimensions = {
  width: number;
  height: number;
};

export type EnvironmentArtwork = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export type HotspotId =
  | "overhead-monitors"
  | "scoring-console"
  | "ball-rack"
  | "trophy-cabinet"
  | "bulletin-board";

export type DestinationId =
  | "scoreboard"
  | "competition"
  | "players"
  | "hall-of-fame"
  | "club-news";

export type NormalizedPoint = {
  x: number;
  y: number;
};

export type HotspotPolygon = readonly NormalizedPoint[];

export type NormalizedRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CRTScreenGeometry = {
  id: "lane-1" | "lane-2";
  label: "Lane 1" | "Lane 2";
  bounds: NormalizedRect;
  localGlassPath: string;
  calibrationPoints: readonly NormalizedPoint[];
};

export type EnvironmentHotspot = {
  id: HotspotId;
  name: string;
  destination: DestinationId;
  accessibleDescription: string;
  polygons: readonly HotspotPolygon[];
  cameraFocus: NormalizedPoint;
  cameraZoom?: number;
};