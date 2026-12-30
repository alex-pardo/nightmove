// The lesson checker: fails when a lesson teaches wrong chess.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess, validateFen, type Move, type Square } from 'chess.js'
import { afterAll, describe, expect, it } from 'vitest'
import { analyse, setTransport, stopEngine, type ScoredMove } from '../chess/engine.ts'
import { levels } from './index.ts'
import { sample } from './sample.ts'
import type { Arrow, Step } from './types.ts'

const script = fileURLToPath(new URL('../../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
setTransport((onLine, onError) => {
  const proc = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'ignore'] })
  createInterface({ input: proc.stdout }).on('line', onLine)
  proc.on('error', onError)
  proc.on('exit', () => onError(new Error('engine exited')))
  proc.stdin.on('error', () => {})
  return { send: (line) => void proc.stdin.write(line + '\n'), close: () => void proc.kill() }
})
afterAll(stopEngine)

const DEPTH = 12
const MAX_TEXT = 200

/**
 * Exceptions to the engine rules, by 'lesson-id:step number'. Keep this very short.
 * `alsoGood`: moves as good as the accepted ones that the step deliberately leaves out.
 * `noEngine`: skip the engine rules for the step.
 */
const EXCEPTIONS: Record<string, { alsoGood?: string[]; noEngine?: true; reason: string }> = {
  'forgotten-rules:2': { alsoGood: ['Nxd4'], reason: 'The exercise is to castle; taking d4 is just as good.' },
  'no-stalemate:4': { alsoGood: ['Kc6'], reason: 'The exercise is which piece to promote to; the king move also wins.' },
  'sample:2': { noEngine: true, reason: 'Screen-test lesson: with a queen up, almost every move wins.' },
}

const bare = (san: string) => san.replace(/[+#]/g, '')
const SQUARE = /^[a-h][1-8]$/

function fenProblems(fen: string): string[] {
  const valid = validateFen(fen)
  if (!valid.ok) return [`illegal position: ${valid.error}`]
  const chess = new Chess(fen)
  const waiting = chess.turn() === 'w' ? 'b' : 'w'
  const king = chess.findPiece({ type: 'k', color: waiting })[0]!
  if (chess.isAttacked(king, chess.turn())) return ['illegal position: the side not to move is in check']
  const home = { K: 'e1 h1', Q: 'e1 a1', k: 'e8 h8', q: 'e8 a8' } as const
  for (const [flag, squares] of Object.entries(home)) {
    const [k, r] = squares.split(' ') as [Square, Square]
    const color = flag === flag.toUpperCase() ? 'w' : 'b'
    const is = (at: Square, type: string) => chess.get(at)?.type === type && chess.get(at)?.color === color
    if (fen.split(' ')[2]!.includes(flag) && !(is(k, 'k') && is(r, 'r')))
      return [`illegal position: castling right ${flag} without king and rook at home`]
  }
  return []
}

/** `score` is comparable across moves; a mate beats any centipawn score. */
const score = ({ cp, mate }: ScoredMove) => (mate === null ? cp! : mate > 0 ? 100_000 - mate : -100_000 - mate)

async function moveProblems(
  step: Extract<Step, { kind: 'move' }>,
  alsoGood: string[],
  noEngine: boolean,
): Promise<string[]> {
  const out: string[] = []
  const legal = new Chess(step.fen).moves({ verbose: true })
  const find = (san: string): Move | undefined => {
    const move = legal.find((m) => bare(m.san) === bare(san))
    if (!move) out.push(`illegal move: ${san}`)
    return move
  }
  const accept = step.accept.map(find).filter((m) => m !== undefined)
  const wrong = Object.keys(step.wrong ?? {}).map(find).filter((m) => m !== undefined)
  if (!step.accept.length) out.push('no accepted move')
  for (const m of wrong) if (accept.includes(m)) out.push(`${m.san} is both accepted and wrong`)
  if (out.length || noEngine) return out

  const analysed = await analyse(step.fen, { depth: DEPTH })
  const of = (m: Move) => analysed.find((a) => a.uci === m.lan)!
  const best = analysed[0]!
  const winsByMate = best.mate !== null && best.mate > 0
  const show = (a: ScoredMove) => (a.mate === null ? `${a.cp}cp` : `mate ${a.mate}`)

  for (const m of accept) {
    const a = of(m)
    const good = winsByMate ? a.mate !== null && a.mate > 0 : score(best) - score(a) <= 80
    if (!good) out.push(`bad accepted move: ${m.san} (${show(a)}, best ${show(best)})`)
  }
  for (const m of wrong) {
    const a = of(m)
    const worse = winsByMate ? !(a.mate !== null && a.mate > 0) : score(best) - score(a) >= 100
    if (!worse) out.push(`"wrong" move is not clearly worse: ${m.san} (${show(a)}, best ${show(best)})`)
  }
  const top = Math.max(...accept.map((m) => score(of(m))))
  // Mates: only a mate as quick as ours is "just as good".
  const margin = top > 90_000 ? 0 : 30
  for (const m of legal) {
    if (accept.includes(m) || alsoGood.some((san) => bare(san) === bare(m.san))) continue
    const a = of(m)
    if (score(a) >= top - margin) out.push(`missing from accept: ${m.san} (${show(a)})`)
  }
  return out
}

/** Everything wrong with one step; [] when it is fine. */
export async function problems(step: Step, exception?: (typeof EXCEPTIONS)[string]): Promise<string[]> {
  const out = fenProblems(step.fen)
  if (out.length) return out // never give the engine an illegal position

  const texts: (string | undefined)[] = [step.text]
  const arrows: Arrow[] = []
  if (step.kind === 'show') arrows.push(...(step.arrows ?? []))
  else if (step.kind === 'move') {
    arrows.push(...(step.arrows ?? []))
    texts.push(step.right, step.otherwise, ...Object.values(step.wrong ?? {}))
    out.push(...(await moveProblems(step, exception?.alsoGood ?? [], exception?.noEngine ?? false)))
  } else if (step.kind === 'tap') {
    const wrong = Object.keys(step.wrong ?? {})
    texts.push(step.right, step.otherwise, ...Object.values(step.wrong ?? {}))
    if (!step.squares.length) out.push('no squares to tap')
    if (new Set(step.squares).size !== step.squares.length) out.push('repeated square')
    for (const s of [...step.squares, ...wrong]) if (!SQUARE.test(s)) out.push(`bad square: ${s}`)
    for (const s of wrong) if ((step.squares as string[]).includes(s)) out.push(`${s} is both right and wrong`)
  } else if (step.kind === 'choice') {
    if (step.options.length < 2 || step.options.length > 4) out.push('needs 2 to 4 options')
    if (step.options.filter((o) => o.right).length !== 1) out.push('needs exactly one right option')
    for (const o of step.options) {
      if (!o.why.trim()) out.push(`option "${o.text}" has no why`)
      texts.push(o.text, o.why)
      arrows.push(...(o.arrows ?? []))
    }
  } else if (step.kind === 'playout') {
    texts.push(step.right, step.hint)
    const [best] = await analyse(step.fen, { depth: DEPTH, lines: 1 })
    if (!best || !(best.mate === null ? best.cp! >= 300 : best.mate > 0)) out.push('the side to move is not winning')
  }

  for (const arrow of arrows)
    if (!/^([a-h][1-8]){1,2}( (green|red|blue|yellow))?$/.test(arrow)) out.push(`bad arrow: ${arrow}`)
  for (const text of texts)
    if (text !== undefined && text.length > MAX_TEXT) out.push(`text too long (${text.length}): ${text}`)
  return out
}

const lessons = levels.flatMap((level) => level.lessons)

describe('lessons', { timeout: 30_000 }, () => {
  it('have unique ids', () => {
    const ids = [...lessons, sample].map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each([...lessons, sample])('$id', async (lesson) => {
    const out: string[] = []
    if (lesson !== sample) {
      if (lesson.steps.length < 5 || lesson.steps.length > 10) out.push(`${lesson.steps.length} steps, needs 5 to 10`)
      if (lesson.steps.some((_, i) => lesson.steps.slice(i, i + 3).filter((s) => s.kind === 'show').length === 3))
        out.push('more than two show steps in a row')
    }
    for (const [i, step] of lesson.steps.entries()) {
      const found = await problems(step, EXCEPTIONS[`${lesson.id}:${i + 1}`])
      out.push(...found.map((p) => `${lesson.id} step ${i + 1}: ${p}`))
    }
    expect(out).toEqual([])
  })
})

describe('the checker', { timeout: 30_000 }, () => {
  const FREE_QUEEN = '6k1/5ppp/8/3q4/8/2N5/5PPP/3R2K1 w - - 0 1' // Nxd5 and Rxd5 both win the queen
  const move = (fen: string, accept: string[]): Step => ({
    kind: 'move',
    fen,
    text: 't',
    accept,
    right: 'r',
    otherwise: 'o',
  })

  it('catches an illegal position', async () => {
    // White to move while Black is in check.
    expect(await problems(move('7k/8/5QK1/8/8/8/8/8 w - - 0 1', ['Qf8']))).toEqual([
      'illegal position: the side not to move is in check',
    ])
    expect((await problems(move('8/8/8/8/8/8/8/4K3 w - - 0 1', ['Kd1'])))[0]).toMatch(/^illegal position/)
  })

  it('catches an illegal move', async () => {
    expect(await problems(move(FREE_QUEEN, ['Nxe8']))).toContain('illegal move: Nxe8')
  })

  it('catches a bad accepted move', async () => {
    expect((await problems(move(FREE_QUEEN, ['Nxd5', 'Rxd5', 'h3']))).join()).toMatch(/bad accepted move: h3/)
  })

  it('catches a missing equally good move', async () => {
    expect((await problems(move(FREE_QUEEN, ['Nxd5']))).join()).toMatch(/missing from accept: Rxd5/)
    expect(await problems(move(FREE_QUEEN, ['Nxd5', 'Rxd5']))).toEqual([])
  })
})
