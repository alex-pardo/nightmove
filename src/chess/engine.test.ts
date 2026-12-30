import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { afterAll, describe, expect, it } from 'vitest'
import { analyse, Cancelled, setTransport, stopEngine } from './engine.ts'

// The real engine; in Node its script speaks UCI over stdin and stdout.
const script = fileURLToPath(new URL('../../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
let child: ChildProcess
let spawned = 0

setTransport((onLine, onError) => {
  const proc = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'ignore'] })
  child = proc
  spawned++
  createInterface({ input: proc.stdout }).on('line', onLine)
  proc.on('error', onError)
  proc.on('exit', () => onError(new Error('engine exited')))
  proc.stdin.on('error', () => {})
  return { send: (line) => void proc.stdin.write(line + '\n'), close: () => void proc.kill() }
})
afterAll(stopEngine)

const START = new Chess().fen()
const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' // Ra8 mates

describe('engine', { timeout: 15_000 }, () => {
  it('scores all 20 moves from the start, best first', async () => {
    const moves = await analyse(START)
    expect(moves.map((m) => m.uci).sort()).toEqual(
      new Chess().moves({ verbose: true }).map((m) => m.lan).sort(),
    )
    for (const m of moves) {
      expect(m.mate).toBeNull()
      expect(m.pv[0]).toBe(m.uci)
    }
    const scores = moves.map((m) => m.cp!)
    expect(scores).toEqual([...scores].sort((a, b) => b - a))
  })

  it('honours lines', async () => {
    expect(await analyse(START, { lines: 3 })).toHaveLength(3)
  })

  it('reports mate in 1 as mate 1 and best', async () => {
    const moves = await analyse(BACK_RANK)
    expect(moves[0]).toMatchObject({ uci: 'a1a8', mate: 1, cp: null })
  })

  it('gives negative mate when being mated', async () => {
    // Black's only move is Kb8, then Rh8 mates.
    const moves = await analyse('k7/7R/1K6/8/8/8/8/8 b - - 0 1')
    expect(moves).toHaveLength(1)
    expect(moves[0]).toMatchObject({ uci: 'a8b8', mate: -1, cp: null })
  })

  it('scores from black view when black moves', async () => {
    const [best] = await analyse('4k3/8/8/8/8/8/8/QQ2K3 b - - 0 1', { depth: 4 })
    expect(best!.mate === null ? best!.cp! < -500 : best!.mate < 0).toBe(true)
    const [winning] = await analyse('qq2k3/8/8/8/8/8/8/4K3 b - - 0 1', { depth: 4 })
    expect(winning!.mate === null ? winning!.cp! > 500 : winning!.mate > 0).toBe(true)
  })

  it('returns [] for stalemate and checkmate', async () => {
    expect(await analyse('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual([])
    expect(await analyse('R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1')).toEqual([])
  })

  it('cancels the old request without leaking its output', async () => {
    const old = expect(analyse(START, { depth: 40 })).rejects.toBeInstanceOf(Cancelled)
    await new Promise((r) => setTimeout(r, 300))
    const moves = await analyse(BACK_RANK)
    await old
    expect(moves[0]!.uci).toBe('a1a8')
    expect(moves).toHaveLength(new Chess(BACK_RANK).moves().length)
  })

  it('runs only the last of five rapid requests', async () => {
    const results = await Promise.allSettled([
      analyse(START),
      analyse(START),
      analyse(START),
      analyse(START),
      analyse(BACK_RANK),
    ])
    for (const r of results.slice(0, 4)) expect(r).toMatchObject({ status: 'rejected', reason: expect.any(Cancelled) })
    expect(results[4]).toMatchObject({ status: 'fulfilled', value: expect.arrayContaining([expect.objectContaining({ uci: 'a1a8' })]) })
  })

  it('rejects on a crash and recovers on the next call', async () => {
    const job = analyse(START, { depth: 40 })
    const before = spawned
    child.kill('SIGKILL')
    const error = await job.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(Cancelled)
    expect(await analyse(START)).toHaveLength(20)
    expect(spawned).toBe(before + 1)
  })
})
