import { Chess } from 'chess.js'

/** Scores are from the side to move's view; mate > 0 means the side to move mates in N. */
export interface ScoredMove {
  uci: string
  cp: number | null
  mate: number | null
  pv: string[]
}

export class Cancelled extends Error {
  constructor() {
    super('Analysis cancelled')
    this.name = 'Cancelled'
  }
}

export interface Transport {
  send(line: string): void
  close(): void
}
export type TransportFactory = (onLine: (line: string) => void, onError: (error: Error) => void) => Transport

const workerTransport: TransportFactory = (onLine, onError) => {
  // The worker loads the .wasm file with the same name from the same folder.
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  worker.onmessage = (e) => onLine(String(e.data))
  const failed = () => onError(new Error('The chess engine failed to load or crashed'))
  worker.onerror = failed
  // A failed .wasm download is not reported by the worker, so check that the file is reachable.
  fetch(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.wasm`, { method: 'HEAD' })
    .then((r) => r.ok || failed(), failed)
  return { send: (line) => worker.postMessage(line), close: () => worker.terminate() }
}

let factory = workerTransport
/** For tests, which run the engine in Node. */
export function setTransport(next: TransportFactory): void {
  stopEngine()
  factory = next
}

/** Longest silence from the engine before giving up. Covers the first download on a slow phone. */
const SILENCE_MS = 30_000

interface Job {
  fen: string
  depth: number
  lines: number
  cancelled: boolean
  resolve(moves: ScoredMove[]): void
  reject(error: Error): void
}

let engine: Transport | null = null
let running: Job | null = null // the engine owes us a bestmove for this one, even if cancelled
let queued: Job | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let depths = new Map<number, Map<string, ScoredMove>>()
let complete: ScoredMove[] = []

export function analyse(fen: string, options: { depth?: number; lines?: number } = {}): Promise<ScoredMove[]> {
  return new Promise((resolve, reject) => {
    cancel()
    const legal = new Chess(fen).moves().length // throws on a bad FEN
    if (legal === 0) return resolve([])
    const lines = Math.min(options.lines ?? legal, legal)
    queued = { fen, depth: options.depth ?? 8, lines, cancelled: false, resolve, reject }
    if (!running) startQueued()
  })
}

export function stopEngine(): void {
  cancel()
  running = null
  shutDown()
}

function cancel(): void {
  queued?.reject(new Cancelled())
  queued = null
  if (running && !running.cancelled) {
    running.cancelled = true
    running.reject(new Cancelled())
    engine?.send('stop')
  }
}

function shutDown(): void {
  clearTimeout(timer)
  engine?.close()
  engine = null
}

function fail(error: Error): void {
  const job = running
  running = null
  shutDown()
  job?.reject(error) // a no-op if it was already cancelled
  startQueued()
}

function watch(): void {
  clearTimeout(timer)
  timer = setTimeout(() => fail(new Error('The chess engine did not answer')), SILENCE_MS)
}

function startQueued(): void {
  const job = queued
  if (!job) return
  queued = null
  running = job
  depths = new Map()
  complete = []
  try {
    if (!engine) {
      // Output from an engine we have already dropped is ignored.
      const next: Transport = factory(
        (line) => engine === next && read(line),
        (error) => engine === next && fail(error),
      )
      engine = next
    }
    engine.send(`setoption name MultiPV value ${job.lines}`)
    engine.send(`position fen ${job.fen}`)
    engine.send(`go depth ${job.depth}`)
    watch()
  } catch (error) {
    fail(error as Error)
  }
}

function read(line: string): void {
  if (!running) return
  watch()
  if (line.startsWith('bestmove')) {
    const job = running
    running = null
    clearTimeout(timer)
    if (!job.cancelled) {
      if (complete.length) job.resolve(complete.sort((a, b) => rank(b) - rank(a)))
      else job.reject(new Error('The chess engine returned no moves'))
    }
    startQueued()
    return
  }
  const info = /^info depth (\d+) .*? score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*? pv (.+)$/.exec(line)
  if (!info) return
  const [, depth, kind, value, pvText] = info
  const pv = pvText!.trim().split(' ')
  const moves = depths.get(Number(depth)) ?? new Map<string, ScoredMove>()
  depths.set(Number(depth), moves)
  moves.set(pv[0]!, { uci: pv[0]!, cp: kind === 'cp' ? Number(value) : null, mate: kind === 'mate' ? Number(value) : null, pv })
  // A depth counts only once every requested line has reached it.
  if (moves.size === running.lines) complete = [...moves.values()]
}

/** Higher is better: quick mates, then centipawns, then the slowest way to be mated. */
function rank({ cp, mate }: ScoredMove): number {
  if (mate === null) return cp!
  return mate > 0 ? 1e6 - mate : -1e6 - mate
}
