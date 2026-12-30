// Lichess theme tags, with the difficulty range the levels use them at (spec section 5).
export const TOPICS = {
  hangingPiece: [400, 1050],
  mateIn1: [400, 850],
  backRankMate: [600, 850],
  fork: [750, 1050],
  pin: [750, 1000],
  skewer: [750, 1000],
  opening: [850, 1050],
  discoveredAttack: [950, 1200],
  doubleCheck: [950, 1200],
  capturingDefender: [950, 1200],
  trappedPiece: [950, 1200],
  mateIn2: [1050, 1300],
  kingsideAttack: [1050, 1300],
  defensiveMove: [1050, 1300],
  pawnEndgame: [1100, 1400],
  rookEndgame: [1100, 1400],
  promotion: [1100, 1400],
  advancedPawn: [1100, 1400],
} as const satisfies Record<string, readonly [number, number]>

export type Topic = keyof typeof TOPICS

/** One row of public/puzzles/<topic>.json: id, FEN before the opponent's move, UCI moves separated by spaces (the first is the opponent's), difficulty. */
export type PuzzleRow = [id: string, fen: string, moves: string, rating: number]
