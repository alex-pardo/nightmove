// The data format lessons are written in. A lesson is only data: no screen code.
import type { Square } from 'chess.js'
import type { Topic } from '../puzzles/topics.ts'

export type { Square }

export interface Level {
  id: number
  title: string
  topics: readonly Topic[]
  difficulty: readonly [number, number]
  lessons: Lesson[]
}

export interface Lesson {
  /** Unique over all levels, e.g. 'forks'. */
  id: string
  title: string
  topic?: Topic
  steps: Step[]
}

type Color = 'green' | 'red' | 'blue' | 'yellow'
/** 'e2e4' is an arrow, 'e2' a circle; add a colour with a space: 'e2e4 red'. */
export type Arrow = `${Square}${'' | Square}${'' | ` ${Color}`}`

/** SAN moves ('Nf3', 'exd5', 'O-O', 'e8=Q'). A trailing + or # is optional. */
type San = string

export type Step = {
  fen: string
  text: string
  /** The side to move is at the bottom unless this is set. */
  flip?: true
} & (
  | { kind: 'show'; arrows?: Arrow[] }
  | {
      kind: 'move'
      accept: San[]
      right: string
      /** Explanations for particular wrong moves; `otherwise` covers all the rest. */
      wrong?: Record<San, string>
      otherwise: string
      arrows?: Arrow[]
    }
  | { kind: 'tap'; squares: Square[]; right: string; wrong?: Partial<Record<Square, string>>; otherwise: string }
  | { kind: 'choice'; options: { text: string; right?: true; why: string; arrows?: Arrow[] }[] }
  /** Win from here against Stockfish. The player is the side to move in `fen`. */
  | { kind: 'playout'; goal: 'checkmate' | 'promotion'; right: string; hint?: string }
)
