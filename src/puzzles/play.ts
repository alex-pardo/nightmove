// The rules of a puzzle: positions, and whether a move is right.
import { Chess, type Square } from 'chess.js'

type Promotion = 'q' | 'r' | 'b' | 'n'

function parseUci(uci: string): { from: Square; to: Square; promotion?: Promotion } {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    ...(uci.length === 5 ? { promotion: uci[4] as Promotion } : {}),
  }
}

export function playUci(fen: string, uci: string): { fen: string; lastMove: [Square, Square]; mate: boolean } | null {
  const chess = new Chess(fen)
  const moved = chess.move(parseUci(uci))
  if (!moved) return null
  return { fen: chess.fen(), lastMove: [moved.from, moved.to], mate: chess.isCheckmate() }
}

export function positionAt(startFen: string, moves: string[], moveIndex: number) {
  const chess = new Chess(startFen)
  let lastMove: [Square, Square] | undefined
  const limit = Math.max(0, Math.min(moveIndex, moves.length))
  for (let i = 0; i < limit; i++) {
    const moved = chess.move(parseUci(moves[i]))
    if (moved) lastMove = [moved.from, moved.to]
  }
  return { fen: chess.fen(), lastMove }
}

type MoveDecision =
  | { kind: 'mate'; nextMoveIndex: number; fen: string; lastMove: [Square, Square] }
  | { kind: 'right'; nextMoveIndex: number; final: boolean; fen: string; lastMove: [Square, Square] }
  | { kind: 'wrong' }

export function evaluatePuzzleMove(fen: string, moves: string[], moveIndex: number, playedUci: string): MoveDecision {
  const after = playUci(fen, playedUci)
  if (!after) return { kind: 'wrong' }
  if (after.mate) {
    return { kind: 'mate', nextMoveIndex: moves.length, fen: after.fen, lastMove: after.lastMove }
  }
  if (playedUci !== moves[moveIndex]) return { kind: 'wrong' }
  const nextMoveIndex = moveIndex + 1
  return {
    kind: 'right',
    nextMoveIndex,
    final: nextMoveIndex >= moves.length,
    fen: after.fen,
    lastMove: after.lastMove,
  }
}

export function isPuzzleFinished(moveIndex: number, totalMoves: number): boolean {
  return moveIndex >= totalMoves
}

export function isOpponentTurn(moveIndex: number, totalMoves: number): boolean {
  return !isPuzzleFinished(moveIndex, totalMoves) && moveIndex % 2 === 0
}
