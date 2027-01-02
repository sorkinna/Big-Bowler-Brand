export type Player = { id: string; displayName: string };
export type BowlingSession = { id: string; season: number; date: string };
export type GameScore = {
  id: string;
  playerId: string;
  sessionId: string;
  gameNumber: number | null;
  score: number;
};

export type WorkbookScore = GameScore & {
  worksheet: string;
  cell: string;
};

export type BowlingHistory = {
  players: Player[];
  sessions: BowlingSession[];
  gameScores: GameScore[];
};
