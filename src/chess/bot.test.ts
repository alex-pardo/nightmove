import { describe, expect, it } from 'vitest'
import type { ScoredMove } from './engine.ts'
import { pickMove } from './bot.ts'

// Synthetic move lists, sorted best first. No engine needed.
const move = (uci: string, cp: number | null, mate: number | null = null): ScoredMove => ({
  uci,
  cp: mate === null ? cp : null,
  mate,
  pv: [uci],
})

/** 20 moves, best +30, the last few hang material. */
const quiet: ScoredMove[] = [30, 25, 20, 10, 0, -10, -20, -30, -50, -80, -120, -150, -200, -250, -300, -320, -400, -500, -700, -900].map(
  (cp, i) => move(`m${i}`, cp),
)
const STRENGTHS = Array.from({ length: 21 }, (_, i) => i / 2)

/** Mulberry32: a tiny seeded generator, so tests and the check script are reproducible. */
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

/** Loss in cp against the best move, as the bot sees it (mates count as 1000 cp). */
const lossOf = (moves: ScoredMove[], uci: string): number => {
  const cp = (m: ScoredMove) => (m.mate === null ? m.cp! : Math.sign(m.mate) * 1000)
  return cp(moves[0]!) - cp(moves.find((m) => m.uci === uci)!)
}

const draws = (moves: ScoredMove[], strength: number, n: number, seedBase = 1) =>
  Array.from({ length: n }, (_, i) => pickMove(moves, strength, rng(seedBase + i)))

describe('pickMove', () => {
  it('gives the same move for the same seed', () => {
    for (const s of [0, 4, 10]) {
      for (let seed = 1; seed <= 20; seed++) {
        expect(pickMove(quiet, s, rng(seed))).toBe(pickMove(quiet, s, rng(seed)))
      }
    }
  })

  it('always plays a mate in one from strength 3 up', () => {
    const mating = [move('mate', null, 1), move('good', 400), move('ok', 390), move('bad', -200)]
    for (const s of STRENGTHS.filter((s) => s >= 3)) {
      for (let seed = 1; seed <= 200; seed++) expect(pickMove(mating, s, rng(seed))).toBe('mate')
    }
  })

  it('gives away a piece sometimes at strength 0 and almost never at strength 10', () => {
    const giveaways = (s: number) => draws(quiet, s, 1000).filter((uci) => lossOf(quiet, uci) >= 300).length
    const at0 = giveaways(0)
    expect(at0).toBeGreaterThanOrEqual(10)
    expect(at0).toBeLessThanOrEqual(400)
    expect(giveaways(10)).toBeLessThanOrEqual(2)
  })

  it('gets less costly as strength rises', () => {
    const averageLoss = (s: number) => {
      const picks = draws(quiet, s, 2000)
      return picks.reduce((sum, uci) => sum + lossOf(quiet, uci), 0) / picks.length
    }
    const losses = [0, 2, 4, 6, 8, 10].map(averageLoss)
    for (let i = 1; i < losses.length; i++) expect(losses[i]).toBeLessThan(losses[i - 1]!)
  })

  it('avoids being mated at high strength, even when winning or losing', () => {
    const mated = [move('a', 50), move('b', 40), move('c', 30), move('gets-mated', null, -1), move('d', 0)]
    const winning = [move('w1', 1500), move('w2', 1480), move('w3', 1400), move('gets-mated', null, -2)]
    const lost = [move('l1', -2000), move('l2', -2100), move('gets-mated', null, -1)]
    for (const moves of [mated, winning]) {
      for (const s of [8, 9, 10]) expect(draws(moves, s, 1000)).not.toContain('gets-mated')
    }
    // Lost on the board: being mated is still worse than the alternatives.
    expect(draws(lost, 10, 1000)).not.toContain('gets-mated')
  })

  it('keeps the best of several clearly winning moves ahead at high strength', () => {
    // Near the cap, a 1500 cp line and a 3000 cp line should not look the same.
    const winning = [move('huge', 3000), move('big', 1500), move('small', 1000)]
    expect(draws(winning, 10, 500).every((uci) => uci === 'huge')).toBe(true)
  })

  it('returns the only legal move at any strength', () => {
    const only = [move('e2e4', 12)]
    for (const s of STRENGTHS) expect(pickMove(only, s, rng(7))).toBe('e2e4')
  })

  it('still returns a legal move when every move loses', () => {
    const losing = [move('x', -500), move('y', -600), move('z', -700)]
    const legal = new Set(losing.map((m) => m.uci))
    for (const s of STRENGTHS) {
      for (let seed = 1; seed <= 50; seed++) expect(legal.has(pickMove(losing, s, rng(seed)))).toBe(true)
    }
    expect(draws(losing, 10, 100)).not.toContain('z')
  })
})
