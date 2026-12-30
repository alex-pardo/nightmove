// Plays each opponent strength against the one below it and writes docs/bot-strength.md.
// Usage: npm run bot:check -- [games per pair, even, default 100]
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { Chess } from 'chess.js'
import { BOT_DEPTH, pickMove } from '../src/chess/bot.ts'
import { analyse, setTransport, stopEngine, type ScoredMove } from '../src/chess/engine.ts'

const WORKERS = 6 // at most this many games, each with its own engine, at a time
const PLY_LIMIT = 200 // games that reach this many plies are scored as draws
const BIG_MISTAKE = 300 // cp; a move losing more than this is a big mistake
const MATE_CP = 1000 // mates count as this many cp when measuring loss
const SEED = 2026
const SELF = fileURLToPath(import.meta.url)
const STOCKFISH = fileURLToPath(new URL('../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
const DOC = new URL('../docs/bot-strength.md', import.meta.url)

/** Mulberry32: a tiny seeded generator, so every game can be replayed exactly. */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Job {
  pair: number // the weaker strength; the stronger one is pair + 1
  game: number
  seed: number // games 2k and 2k+1 share an opening, with colors swapped
}
interface SideStats {
  strength: number
  moves: number
  loss: number // summed cp loss over this side's moves
  big: number // moves losing more than BIG_MISTAKE
}
interface GameResult {
  pair: number
  score: 0 | 0.5 | 1 // for the stronger side
  sides: SideStats[]
}

/** Loss of `uci` against the best move, in cp from the mover's view. */
function lossOf(moves: ScoredMove[], uci: string): number {
  const value = (m: ScoredMove) => (m.mate === null ? m.cp! : Math.sign(m.mate) * MATE_CP)
  const played = moves.find((m) => m.uci === uci)
  if (!played) throw new Error(`${uci} is not among the analysed moves`)
  return value(moves[0]!) - value(played)
}

async function playGame({ pair, game, seed }: Job): Promise<GameResult> {
  const random = rng(seed)
  const strongerIsWhite = game % 2 === 0
  const chess = new Chess()
  for (let i = 0; i < 2; i++) {
    const legal = chess.moves()
    chess.move(legal[Math.floor(random() * legal.length)]!)
  }
  const sides = { stronger: pair + 1, weaker: pair }
  const stats = { stronger: emptyStats(sides.stronger), weaker: emptyStats(sides.weaker) }
  while (!chess.isGameOver() && chess.history().length < PLY_LIMIT) {
    const isStronger = (chess.turn() === 'w') === strongerIsWhite
    const who = isStronger ? 'stronger' : 'weaker'
    const moves = await analyse(chess.fen(), { depth: BOT_DEPTH })
    const uci = pickMove(moves, sides[who], random)
    const loss = lossOf(moves, uci)
    const side = stats[who]
    side.moves++
    side.loss += loss
    if (loss > BIG_MISTAKE) side.big++
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined })
  }
  // The side to move is the one that was mated, if the game ended by checkmate.
  let score: 0 | 0.5 | 1 = 0.5
  if (chess.isCheckmate()) score = (chess.turn() === 'w') === strongerIsWhite ? 0 : 1
  return { pair, score, sides: [stats.stronger, stats.weaker] }
}

function emptyStats(strength: number): SideStats {
  return { strength, moves: 0, loss: 0, big: 0 }
}

/** Each worker owns one engine, so the games it plays do not share analysis state. */
function useLocalEngine(): void {
  setTransport((onLine, onError) => {
    const proc = spawn(process.execPath, [STOCKFISH], { stdio: ['pipe', 'pipe', 'ignore'] })
    createInterface({ input: proc.stdout }).on('line', onLine)
    proc.on('error', onError)
    proc.on('exit', () => onError(new Error('engine exited')))
    proc.stdin.on('error', () => {})
    return { send: (line) => void proc.stdin.write(line + '\n'), close: () => void proc.kill() }
  })
}

function runWorker(queue: Job[], results: GameResult[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(SELF)
    const next = () => worker.postMessage(queue.shift() ?? null) // null tells the worker to stop
    worker.on('message', (result: GameResult) => {
      results.push(result)
      next()
    })
    worker.on('error', reject)
    worker.on('exit', () => resolve())
    next()
  })
}

async function main(): Promise<void> {
  const gamesPerPair = Number(process.argv[2] ?? 100)
  if (!Number.isInteger(gamesPerPair) || gamesPerPair < 2 || gamesPerPair % 2) {
    console.error('Usage: npm run bot:check -- <games per pair, even number>')
    process.exitCode = 1
    return
  }
  const queue: Job[] = []
  for (let pair = 0; pair < 10; pair++) {
    for (let game = 0; game < gamesPerPair; game++) {
      queue.push({ pair, game, seed: SEED + pair * 1000 + Math.floor(game / 2) })
    }
  }
  const started = Date.now()
  const results: GameResult[] = []
  await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, () => runWorker(queue, results)))

  const steps = Array.from({ length: 10 }, (_, pair) => {
    const games = results.filter((r) => r.pair === pair)
    const wins = games.filter((g) => g.score === 1).length
    const draws = games.filter((g) => g.score === 0.5).length
    const losses = games.filter((g) => g.score === 0).length
    const score = games.reduce((sum, g) => sum + g.score, 0) / games.length
    return { pair, wins, draws, losses, score }
  })

  // Per strength: average over every game the strength played, each game counting once per side.
  const sideGames = results.flatMap((r) => r.sides.filter((s) => s.moves > 0))
  const strengths = Array.from({ length: 11 }, (_, strength) => {
    const mine = sideGames.filter((s) => s.strength === strength)
    const cpl = mine.reduce((sum, s) => sum + s.loss / s.moves, 0) / mine.length
    const big = mine.reduce((sum, s) => sum + s.big, 0) / mine.length
    return { strength, cpl, big }
  })

  const lines = [
    '# Opponent strength check',
    '',
    `Each row plays strength n+1 against strength n, ${gamesPerPair} games per pair (colors alternate; games 2k and 2k+1 share an opening). Engine depth ${BOT_DEPTH}, seed ${SEED}.`,
    `Games that reach ${PLY_LIMIT} plies are scored as draws. Loss is the engine's cp loss from its own analysis; mates count as ${MATE_CP} cp; big mistakes lose more than ${BIG_MISTAKE} cp.`,
    '',
    '## Each step',
    '',
    '| Step (stronger vs weaker) | Score % of stronger | Wins | Draws | Losses |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...steps.map((s) => `| ${s.pair + 1} vs ${s.pair} | ${(100 * s.score).toFixed(1)} | ${s.wins} | ${s.draws} | ${s.losses} |`),
    '',
    '## Per strength',
    '',
    '| Strength | Average cp loss per game | Big mistakes per game |',
    '| ---: | ---: | ---: |',
    ...strengths.map((s) => `| ${s.strength} | ${s.cpl.toFixed(1)} | ${s.big.toFixed(2)} |`),
    '',
  ]
  const out = lines.join('\n')
  writeFileSync(DOC, out)
  console.log(out)
  console.log(`Saved docs/bot-strength.md in ${((Date.now() - started) / 1000).toFixed(0)}s.`)
}

if (isMainThread) {
  await main()
  stopEngine()
} else {
  useLocalEngine()
  parentPort!.on('message', async (job: Job | null) => {
    if (job === null) {
      stopEngine()
      parentPort!.close()
      return
    }
    parentPort!.postMessage(await playGame(job))
  })
}
