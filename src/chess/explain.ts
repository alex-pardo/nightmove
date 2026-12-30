import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Topic } from '../puzzles/topics.ts'
import type { ScoredMove } from './engine.ts'

export interface Explanation {
  text: string // one or two short plain sentences
  arrows: { from: Square; to?: Square; color: 'green' | 'red' }[] // red = their threat, green = the better move; no `to` = circle a square
  topic: Topic | null // null for the general text
}

export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 } as const

function play(chess: Chess, uci: string): Move {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}

const canTake = (chess: Chess, square: Square) => chess.moves({ verbose: true }).some((m) => m.to === square && m.captured)

/** "knight to f3 (Nf3)"; `suffix` adds ", check" or ", checkmate". */
function words(m: Move, suffix = true): string {
  let text = m.isKingsideCastle()
    ? 'castle on the king side'
    : m.isQueensideCastle()
      ? 'castle on the queen side'
      : `${NAME[m.piece]} ${m.captured ? 'takes' : 'to'} ${m.to}`
  if (m.promotion) text += ` and becomes a ${NAME[m.promotion]}`
  if (suffix) text += m.san.endsWith('#') ? ', checkmate' : m.san.endsWith('+') ? ', check' : ''
  return `${text} (${m.san})`
}

export function moveInWords(fen: string, uci: string): string {
  try {
    return words(play(new Chess(fen), uci))
  } catch {
    return uci
  }
}

/**
 * Material the first mover of `line` gains (negative: loses). Reads 7 half-moves, then on to the end of
 * any captures. null when the line stops in the middle of an exchange, so nothing can be claimed.
 */
// ponytail: a fixed window of the engine's line; a capture that only comes later is not counted.
function material(fen: string, line: string[]): number | null {
  const chess = new Chess(fen)
  let balance = 0
  let last: Move | undefined
  for (const [i, uci] of line.entries()) {
    const m = play(chess, uci)
    if (i >= 7 && !m.captured && !m.promotion) {
      chess.undo()
      break
    }
    const gain = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0)
    balance += i % 2 ? -gain : gain
    last = m
  }
  return last?.captured && canTake(chess, last.to) ? null : balance
}

/** The two or more pieces the engine's line shows being forked by line[0], or null. `gain` is what the line wins. */
function fork(fen: string, line: string[], gain: number | null) {
  if (gain === null || gain < 2 || line.length < 3) return null
  const chess = new Chess(fen)
  const move = play(chess, line[0]!)
  const them: Color = move.color === 'w' ? 'b' : 'w'
  const forker = move.promotion ?? move.piece
  const targets = chess
    .board()
    .flat()
    .filter((p) => p !== null)
    .filter(
      (p) =>
        p.color === them &&
        p.type !== 'p' &&
        chess.attackers(p.square, move.color).includes(move.to) &&
        (p.type === 'k' || VALUE[p.type] > VALUE[forker] || !chess.isAttacked(p.square, them)),
    )
    .sort((a, b) => VALUE[b.type] - VALUE[a.type])
  if (targets.length < 2) return null
  // A pinned forker does not really attack.
  const king = chess.findPiece({ type: 'k', color: move.color })[0]!
  const pinned = new Chess(chess.fen())
  pinned.remove(move.to)
  if (forker !== 'k' && pinned.isAttacked(king, them)) return null
  // The engine's line must really cash in: the same piece takes one of the targets next.
  play(chess, line[1]!)
  const next = play(chess, line[2]!)
  if (next.from !== move.to || !targets.some((t) => t.square === next.to && t.type === next.captured)) return null
  const names = targets.map((t) => NAME[t.type])
  return { move, names: `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`, squares: targets.map((t) => t.square) }
}

/** What each side gives up when `line` is an exchange on one square that the first mover comes out of worse. */
function lostTrade(fen: string, line: string[]) {
  const chess = new Chess(fen)
  const first = play(chess, line[0]!)
  const reply = play(chess, line[1]!)
  if (!reply.captured || (first.captured && reply.to !== first.to)) return null
  const square = reply.to
  const gave: PieceSymbol[] = [reply.captured]
  const got: PieceSymbol[] = first.captured ? [first.captured] : []
  let last = reply
  for (const [i, uci] of line.slice(2).entries()) {
    const m = play(chess, uci)
    if (m.to !== square || !m.captured) break
    ;(i % 2 ? gave : got).push(m.captured)
    last = m
  }
  if (first.promotion || last.promotion || !got.length) return null
  if (last === reply && !first.captured) return null // nothing came back: not a trade
  // Equal pieces cancel out.
  for (let i = gave.length - 1; i >= 0; i--) {
    const j = got.indexOf(gave[i]!)
    if (j >= 0) {
      gave.splice(i, 1)
      got.splice(j, 1)
    }
  }
  const sum = (pieces: PieceSymbol[]) => pieces.reduce((total, p) => total + VALUE[p], 0)
  const loss = sum(gave) - sum(got)
  return loss > 0 && got.length ? { gave, got, loss, reply } : null
}

function listPieces(pieces: PieceSymbol[]): string {
  return pieces.map((p) => `a ${NAME[p]} (${VALUE[p]})`).join(' and ')
}

/** Higher is better for the side to move. */
const score = ({ cp, mate }: ScoredMove) => (mate === null ? cp! : mate > 0 ? 1e5 - mate : -1e5 - mate)

const arrow = (m: Move, color: 'green' | 'red') => ({ from: m.from, to: m.to, color })

const FALLBACK: Explanation = { text: 'Have another look at this move.', arrows: [], topic: null }

/** `before` = scored moves in `fen` (what the player could have done), `after` = scored moves for the opponent once `played` is on the board. Both sorted best first, from the mover's view. */
export function explain(fen: string, played: string, before: ScoredMove[], after: ScoredMove[]): Explanation {
  try {
    return rules(fen, played, before, after)
  } catch {
    return { ...FALLBACK }
  }
}

function rules(fen: string, played: string, before: ScoredMove[], after: ScoredMove[]): Explanation {
  const chess = new Chess(fen)
  const mine = play(chess, played)
  const position = chess.fen()
  const opponent = mine.color === 'w' ? 'Black' : 'White'
  if (chess.isCheckmate()) return { text: 'That is checkmate, so you win.', arrows: [], topic: null }

  const best = before[0]
  const reply = after[0]
  const bestMove = best && best.uci !== played ? play(new Chess(fen), best.uci) : null
  const theirs = reply ? play(new Chess(position), reply.uci) : null
  const green = bestMove ? [arrow(bestMove, 'green')] : []
  const red = theirs ? [arrow(theirs, 'red')] : []
  const answer = (text: string, arrows: Explanation['arrows'], topic: Topic | null): Explanation => ({ text, arrows, topic })

  // 1. Allowed mate.
  if (theirs && reply!.mate !== null && reply!.mate > 0) {
    const text =
      reply!.mate === 1 && theirs.san.endsWith('#')
        ? `This lets ${opponent} play ${words(theirs)}.`
        : `After this, ${opponent} can force checkmate in ${reply!.mate} moves.`
    return answer(text, [...red, ...green], 'defensiveMove')
  }

  // 2. Missed mate. Without the opponent's lines we cannot tell whether a longer mate is still there.
  const mate = best?.mate ?? 0
  if (bestMove && mate > 0) {
    const kept = reply ? reply.mate !== null && reply.mate < 0 && -reply.mate < mate : mate > 1 && !chess.isDraw()
    if (!kept && (mate > 1 || bestMove.san.endsWith('#'))) {
      const text =
        mate === 1
          ? `You had checkmate here with ${words(bestMove, false)}.`
          : `You could have forced checkmate in ${mate} moves, starting with ${words(bestMove, false)}.`
      return answer(text, green, mate === 1 ? 'mateIn1' : mate === 2 ? 'mateIn2' : null)
    }
  }

  const stalemate = chess.isStalemate()
  const line = reply ? [played, ...(reply.pv.length ? reply.pv : [reply.uci])] : [played]
  const net = reply ? material(fen, line) : null
  const bestLine = bestMove ? (best!.pv.length ? best!.pv : [best!.uci]) : []
  const bestNet = bestMove ? material(fen, bestLine) : null
  const worse = net !== null && bestNet !== null && net < bestNet
  // A move that is the engine's choice, or that leads to their mate, gave nothing away by mistake.
  const sound = best?.uci === played || (reply?.mate ?? 0) < 0

  if (!sound) {
    // 3. A piece left unprotected.
    if (theirs?.captured && !mine.captured && !theirs.isEnPassant() && net !== null && net <= -VALUE[theirs.captured]) {
      const board = new Chess(position)
      play(board, reply!.uci)
      if (!canTake(board, theirs.to)) {
        const guarded = new Chess(position).attackers(theirs.to, mine.color).length > 0
        return answer(
          `Your ${NAME[theirs.captured]} on ${theirs.to} ${guarded ? 'is not really protected' : 'has no protector'}, so ${theirs.piece === theirs.captured ? 'their' : 'the'} ${NAME[theirs.piece]} takes it for free.`,
          [...red, ...green],
          'hangingPiece',
        )
      }
    }

    // 4. A free piece missed.
    if (bestMove?.captured && !bestMove.isEnPassant() && worse && bestNet >= VALUE[bestMove.captured]) {
      const board = new Chess(fen)
      play(board, best!.uci)
      if (!canTake(board, bestMove.to)) {
        const them = bestMove.color === 'w' ? 'b' : 'w'
        const guarded = new Chess(fen).attackers(bestMove.to, them).length > 0
        return answer(
          `The ${NAME[bestMove.captured]} on ${bestMove.to} was ${guarded ? 'not really protected' : 'unprotected'}. Your ${NAME[bestMove.piece]} could take it.`,
          green,
          'hangingPiece',
        )
      }
    }

    // 5. A fork allowed, or missed.
    const allowed = reply && net !== null && net <= -2 ? fork(position, line.slice(1), material(position, line.slice(1))) : null
    if (allowed) {
      return answer(
        `This lets ${opponent} play ${words(allowed.move)}. Their ${NAME[allowed.move.promotion ?? allowed.move.piece]} then attacks your ${allowed.names} at the same time.`,
        [...red, ...allowed.squares.map((to) => ({ from: allowed.move.to, to, color: 'red' as const })), ...green],
        'fork',
      )
    }
    const missed = bestMove && worse ? fork(fen, bestLine, bestNet) : null
    if (missed) {
      return answer(
        `You could have played ${words(missed.move)}. Your ${NAME[missed.move.promotion ?? missed.move.piece]} would then attack their ${missed.names} at the same time.`,
        green,
        'fork',
      )
    }

    // 6. A lost trade.
    const trade = line.length > 1 && net !== null ? lostTrade(fen, line) : null
    if (trade && net! <= -trade.loss) {
      return answer(
        `You gave ${listPieces(trade.gave)} for ${listPieces(trade.got)}.`,
        [arrow(trade.reply, 'red'), ...green],
        'hangingPiece',
      )
    }
  }

  // 7. General.
  const own = before.find((m) => m.uci === played)
  const gap = !bestMove ? 0 : own ? score(best!) - score(own) : reply ? score(best!) + score(reply) : 0
  const better = bestMove && gap >= 50 ? ` Better was ${words(bestMove)}.` : ''
  const arrows = better ? green : []
  if (stalemate) return answer(`This is stalemate, so the game is a draw.${better}`, arrows, null)
  if (net !== null && net < 0 && !sound) {
    const prize = net === -1 ? 'wins a pawn' : `comes out ${-net} points ahead in captured pieces`
    return answer(`After this, ${opponent} ${prize}.${better}`, [...red, ...arrows], null)
  }
  if (reply && (better || !best) && score(reply) >= 70) return answer(`This gives ${opponent} a better position.${better}`, arrows, null)
  if (better) return answer(`There was a stronger move here.${better}`, arrows, null)
  if (best?.uci === played) return answer('That was the best move here.', [], null)
  if (bestMove && (own || reply)) return answer('This move is about as good as the best one.', [], null)
  return { ...FALLBACK }
}
