import { afterEach, describe, expect, it, vi } from 'vitest'
import { newSave } from '../save.ts'
import { difficultyFor, recordPuzzle, strengthOf } from './rating.ts'
import { loadTopic, pickPuzzle, pickTopic } from './pick.ts'
import type { PuzzleRow, Topic } from './topics.ts'

const row = (id: string, rating: number): PuzzleRow => [id, '', '', rating]

afterEach(() => vi.unstubAllGlobals())

describe('pickPuzzle', () => {
  const rows = [row('a', 700), row('b', 800), row('c', 1000)]

  it('chooses within 100 points of the strength', () => {
    expect(pickPuzzle(rows, 800, new Set(), () => 0)?.[0]).toBe('a')
    expect(pickPuzzle(rows, 800, new Set(), () => 0.99)?.[0]).toBe('b')
    const near = new Set<string>()
    for (let i = 0; i < 200; i++) near.add(pickPuzzle(rows, 800, new Set(), () => i / 200)![0])
    expect([...near].sort()).toEqual(['a', 'b'])
  })

  it('never returns an excluded puzzle', () => {
    for (let i = 0; i < 50; i++) {
      expect(pickPuzzle(rows, 800, new Set(['a']), Math.random)?.[0]).toBe('b')
    }
  })

  it('widens the range by 50 steps until something is near enough', () => {
    expect(pickPuzzle([row('far', 1000)], 800, new Set())?.[0]).toBe('far') // 200 away
    expect(pickPuzzle([row('far', 1000), row('farther', 1300)], 800, new Set(), () => 0)?.[0]).toBe('far')
  })

  it('returns null only when every puzzle is excluded or there are none', () => {
    expect(pickPuzzle(rows, 800, new Set(['a', 'b', 'c']))).toBeNull()
    expect(pickPuzzle([], 800, new Set())).toBeNull()
  })
})

describe('loadTopic', () => {
  it('fetches the topic file under the base URL and caches it', async () => {
    const json: PuzzleRow[] = [row('x', 900)]
    const fetchMock = vi.fn((_url: string) => Promise.resolve(new Response(JSON.stringify(json))))
    vi.stubGlobal('fetch', fetchMock)
    expect(await loadTopic('fork')).toEqual(json)
    expect(await loadTopic('fork')).toEqual(json)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(`${import.meta.env.BASE_URL}puzzles/fork.json`)
  })

  it('gives up on a stalled download and tries again next time', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort(new Error('too slow')))
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      init?.signal?.aborted ? Promise.reject(init.signal.reason) : Promise.resolve(new Response('[]')))
    vi.stubGlobal('fetch', fetchMock)
    await expect(loadTopic('skewer')).rejects.toThrow('too slow')
    expect(await loadTopic('skewer')).toEqual([])
  })

  it('rejects a failed download, does not cache it, and tries again next time', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(new Response('[]', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([row('y', 950)])))
    vi.stubGlobal('fetch', fetchMock)
    await expect(loadTopic('pin')).rejects.toThrow('network')
    await expect(loadTopic('pin')).rejects.toThrow('HTTP 500')
    expect(await loadTopic('pin')).toEqual([row('y', 950)])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('pickTopic', () => {
  const levels: Record<number, readonly Topic[]> = {
    1: ['hangingPiece', 'mateIn1', 'fork', 'pin'],
    2: ['opening'],
    3: ['pawnEndgame'],
  }

  it('with no earlier level, always uses the current level', () => {
    const save = newSave()
    for (const r of [0, 0.5, 0.99]) {
      expect(['hangingPiece', 'mateIn1', 'fork', 'pin']).toContain(pickTopic(save, 1, levels, () => r))
    }
  })

  it('70% of the time uses the current level, 30% one of the 3 weakest earlier topics', () => {
    const save = newSave()
    save.topics.hangingPiece = { strength: 300, recent: [], missesInRow: 0 }
    save.topics.mateIn1 = { strength: 400, recent: [], missesInRow: 0 }
    save.topics.fork = { strength: 500, recent: [], missesInRow: 0 }
    save.topics.pin = { strength: 900, recent: [], missesInRow: 0 }
    expect(pickTopic(save, 2, levels, () => 0.5)).toBe('opening')
    expect(pickTopic(save, 2, levels, () => 0.69)).toBe('opening')
    // 0.9 chooses the earlier pool; then 0.99 picks index 2 of the 3 weakest (fork), never pin
    const seq = [0.9, 0.99]
    expect(pickTopic(save, 2, levels, () => seq.shift()!)).toBe('fork')
    const seq2 = [0.9, 0]
    expect(pickTopic(save, 2, levels, () => seq2.shift()!)).toBe('hangingPiece')
  })

  it('within the current level, favours the topic with the fewest recent results', () => {
    const save = newSave()
    save.topics.hangingPiece = { strength: 800, recent: [true, true, true], missesInRow: 0 }
    save.topics.mateIn1 = { strength: 800, recent: [true, true, true, true], missesInRow: 0 }
    save.topics.fork = { strength: 900, recent: [], missesInRow: 0 }
    save.topics.pin = { strength: 700, recent: [true], missesInRow: 0 }
    expect(pickTopic(save, 1, { 1: levels[1]! }, () => 0.1)).toBe('fork')
  })

  it('a level with no topics is mixed review of all earlier levels', () => {
    const save = newSave()
    const withEmpty = { ...levels, 2: [] as Topic[] }
    const earlier = ['hangingPiece', 'mateIn1', 'fork', 'pin']
    for (const r of [0, 0.3, 0.6, 0.99]) {
      expect(earlier).toContain(pickTopic(save, 2, withEmpty, () => r))
    }
    expect(pickTopic(save, 2, withEmpty, () => 0)).toBe('hangingPiece')
    expect(pickTopic(save, 2, withEmpty, () => 0.99)).toBe('pin')
  })

  it('ignores levels above the current one', () => {
    const save = newSave()
    save.topics.opening = { strength: 100, recent: [], missesInRow: 0 }
    // level 2 (earlier pool = level 1 only): 0.9 goes to the earlier pool, never to level 3's pawnEndgame
    expect(['hangingPiece', 'mateIn1', 'fork', 'pin']).toContain(pickTopic(save, 2, levels, () => 0.9))
    expect(pickTopic(save, 1, levels, () => 0.5)).not.toBe('pawnEndgame')
  })

  it('does not assume 8 levels, and treats a missing level as empty', () => {
    const save = newSave()
    expect(pickTopic(save, 3, levels, () => 0.5)).toBe('pawnEndgame')
    expect(pickTopic(save, 9, levels, () => 0)).toBe('hangingPiece')
  })

  it('throws when there is nothing to choose from', () => {
    expect(() => pickTopic(newSave(), 1, { 1: [] }, () => 0)).toThrow()
  })
})

// Simulated players: each answers by the Elo probability of their true strength.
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

const ROWS: PuzzleRow[] = Array.from({ length: 1101 }, (_, i) => row(`p${i}`, 400 + i)) // ratings 400 to 1500

/** Mean strength over puzzles 60 to 100 (after each answer), for one seed. */
function simulate(truth: number, start: number, seed: number): number {
  const random = rng(seed)
  const save = newSave()
  save.placement.estimate = start
  let sum = 0
  for (let n = 1; n <= 100; n++) {
    const puzzle = pickPuzzle(ROWS, difficultyFor(save, 'fork'), new Set(save.solved), random)!
    const solvedProb = 1 / (1 + 10 ** ((puzzle[3] - truth) / 400))
    const result = random() < solvedProb ? 'solved' : 'missed'
    recordPuzzle(save, { id: puzzle[0], topic: 'fork', rating: puzzle[3] }, result, '2026-12-30')
    if (n >= 60) sum += strengthOf(save, 'fork')
  }
  return sum / 41
}

describe('simulated players', () => {
  const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1)
  for (const truth of [600, 900, 1200]) {
    for (const offset of [-300, 300]) {
      it(`truth ${truth}, starting ${offset > 0 ? 'above' : 'below'} by 300: ends within 30 points on average`, () => {
        const mean = SEEDS.reduce((s, seed) => s + simulate(truth, truth + offset, seed), 0) / SEEDS.length
        expect(Math.abs(mean - truth)).toBeLessThanOrEqual(30)
      })
    }
  }
})
