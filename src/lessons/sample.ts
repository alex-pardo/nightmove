// One lesson with every step type, for e2e/lesson.spec.ts. Only reachable in development.
import type { Lesson } from './types.ts'

export const sample: Lesson = {
  id: 'sample',
  title: 'Sample lesson',
  topic: 'hangingPiece',
  steps: [
    {
      kind: 'show',
      fen: '4k3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1',
      text: 'This black pawn has no protector. Your queen can see it.',
      arrows: ['d2d5', 'd5 red'],
    },
    {
      kind: 'move',
      fen: '4k3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1',
      text: 'Take the free pawn.',
      accept: ['Qxd5'],
      right: 'The pawn had no protector, so you win it for nothing.',
      wrong: { Qd4: 'This only walks up to the pawn. Take it now.' },
      otherwise: 'That leaves the pawn on the board. Look along the d-file.',
    },
    {
      kind: 'tap',
      fen: '4k3/8/8/2p2p2/8/8/8/4K3 w - - 0 1',
      text: 'Tap every black pawn.',
      squares: ['c5', 'f5'],
      right: 'Both pawns found.',
      wrong: { e8: 'That is the king, not a pawn.' },
      otherwise: 'There is no black pawn there.',
    },
    {
      kind: 'choice',
      fen: '4k3/8/8/3p4/8/8/3Q4/4K3 w - - 0 1',
      text: 'What should you check before every move?',
      options: [
        { text: 'What can they take?', right: true, why: 'Always look for pieces without a protector.', arrows: ['d2d5'] },
        { text: 'Which move looks nice?', why: 'A nice-looking move can still lose a piece.' },
      ],
    },
    {
      kind: 'playout',
      goal: 'checkmate',
      fen: '7k/8/8/8/8/8/R7/1R4K1 w - - 0 1',
      text: 'Checkmate with your two rooks.',
      right: 'The rooks took away one rank each.',
      hint: 'One rook holds the seventh rank. The other gives check.',
    },
    {
      kind: 'playout',
      goal: 'promotion',
      fen: '8/4P3/8/8/8/1k6/8/4K3 w - - 0 1',
      text: 'Turn your pawn into a queen.',
      right: 'The new queen is safe.',
    },
  ],
}
