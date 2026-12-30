import { describe, expect, it } from 'vitest'
import { newSave } from '../save.ts'
import { difficultyFor, addDays, dueToday, recordPuzzle, strengthOf, today } from './rating.ts'

const DAY = '2026-12-30'
const P = { id: 'a', topic: 'fork' as const, rating: 800 }
const elo = (s: number, r: number, score: number) => s + 40 * (score - 1 / (1 + 10 ** ((r - s) / 400)))

describe('strengthOf', () => {
  it('uses the placement estimate until the topic has its own strength', () => {
    const save = newSave()
    expect(strengthOf(save, 'fork')).toBe(800)
    recordPuzzle(save, P, 'solved', DAY)
    expect(strengthOf(save, 'fork')).toBeCloseTo(820, 5)
    expect(strengthOf(save, 'pin')).toBe(800)
  })
})

describe('recordPuzzle: Elo', () => {
  it('moves by K=40 times (score - expected), with hints at half', () => {
    const solved = newSave()
    recordPuzzle(solved, P, 'solved', DAY)
    expect(strengthOf(solved, 'fork')).toBeCloseTo(820, 5)

    const missed = newSave()
    recordPuzzle(missed, P, 'missed', DAY)
    expect(strengthOf(missed, 'fork')).toBeCloseTo(780, 5)

    const hinted = newSave()
    recordPuzzle(hinted, P, 'hinted', DAY)
    expect(strengthOf(hinted, 'fork')).toBeCloseTo(800, 5)
  })

  it('uses the expected score from the rating gap', () => {
    const save = newSave()
    save.placement.estimate = 1000 // rating 800 is 200 below: expected is 0.7597
    recordPuzzle(save, P, 'solved', DAY)
    expect(strengthOf(save, 'fork')).toBeCloseTo(1009.61, 1)
  })
})

describe('recordPuzzle: recent, solved and misses in a row', () => {
  it('keeps the last 10 results, counting only solved as true', () => {
    const save = newSave()
    for (let i = 0; i < 11; i++) recordPuzzle(save, { ...P, id: `p${i}` }, 'solved', DAY)
    recordPuzzle(save, P, 'missed', DAY)
    const { recent } = save.topics.fork!
    expect(recent).toHaveLength(10)
    expect(recent.slice(0, 9).every(Boolean)).toBe(true)
    expect(recent[9]).toBe(false)
  })

  it('adds solved and hinted ids to solved once, never missed ids', () => {
    const save = newSave()
    recordPuzzle(save, P, 'solved', DAY)
    recordPuzzle(save, P, 'solved', DAY)
    recordPuzzle(save, { ...P, id: 'b' }, 'hinted', DAY)
    recordPuzzle(save, { ...P, id: 'c' }, 'missed', DAY)
    expect(save.solved).toEqual(['a', 'b'])
  })

  it('counts misses in a row, reset by solved or hinted', () => {
    const save = newSave()
    recordPuzzle(save, P, 'missed', DAY)
    recordPuzzle(save, P, 'missed', DAY)
    expect(save.topics.fork!.missesInRow).toBe(2)
    recordPuzzle(save, P, 'hinted', DAY)
    expect(save.topics.fork!.missesInRow).toBe(0)
    recordPuzzle(save, P, 'missed', DAY)
    recordPuzzle(save, P, 'solved', DAY)
    expect(save.topics.fork!.missesInRow).toBe(0)
  })

  it('serves puzzles 150 easier after 3 misses in a row, until one is solved', () => {
    const save = newSave()
    const s = elo(elo(elo(800, 800, 0), 800, 0), 800, 0)
    expect(recordPuzzle(save, P, 'missed', DAY)).toEqual({ struggling: false })
    expect(recordPuzzle(save, P, 'missed', DAY)).toEqual({ struggling: false })
    expect(difficultyFor(save, 'fork')).toBe(strengthOf(save, 'fork'))
    expect(recordPuzzle(save, P, 'missed', DAY)).toEqual({ struggling: true })
    expect(strengthOf(save, 'fork')).toBeCloseTo(s, 5)
    expect(difficultyFor(save, 'fork')).toBeCloseTo(s - 150, 5)
    expect(recordPuzzle(save, P, 'missed', DAY)).toEqual({ struggling: false })
    recordPuzzle(save, P, 'solved', DAY)
    expect(difficultyFor(save, 'fork')).toBe(strengthOf(save, 'fork'))
  })
})

describe('recordPuzzle: come-back queue', () => {
  it('a miss is due one day later at step 0', () => {
    const save = newSave()
    recordPuzzle(save, P, 'missed', DAY)
    expect(save.comeBack).toEqual([{ id: 'a', topic: 'fork', due: '2026-12-31', step: 0 }])
  })

  it('a new miss on a puzzle already in the queue replaces its entry and restarts the sequence', () => {
    const save = newSave()
    recordPuzzle(save, P, 'missed', DAY)
    recordPuzzle(save, P, 'solved', '2027-01-01')
    recordPuzzle(save, P, 'missed', '2027-01-05')
    expect(save.comeBack).toEqual([{ id: 'a', topic: 'fork', due: '2027-01-06', step: 0 }])
  })

  it('solving or hinting moves it to 3 days, then 7 days, then removes it', () => {
    const save = newSave()
    recordPuzzle(save, P, 'missed', DAY)
    recordPuzzle(save, P, 'hinted', '2026-12-31')
    expect(save.comeBack).toEqual([{ id: 'a', topic: 'fork', due: '2027-01-03', step: 1 }])
    recordPuzzle(save, P, 'solved', '2027-01-03')
    expect(save.comeBack).toEqual([{ id: 'a', topic: 'fork', due: '2027-01-10', step: 2 }])
    recordPuzzle(save, P, 'solved', '2027-01-10')
    expect(save.comeBack).toEqual([])
  })

  it('a miss at step 2 goes back to step 0', () => {
    const save = newSave()
    recordPuzzle(save, P, 'missed', DAY)
    recordPuzzle(save, P, 'solved', DAY)
    recordPuzzle(save, P, 'solved', DAY)
    recordPuzzle(save, P, 'missed', DAY)
    expect(save.comeBack).toEqual([{ id: 'a', topic: 'fork', due: '2026-12-31', step: 0 }])
  })

  it('leaves other puzzles and solving a puzzle not in the queue alone', () => {
    const save = newSave()
    recordPuzzle(save, { ...P, id: 'b' }, 'missed', DAY)
    recordPuzzle(save, P, 'solved', DAY)
    expect(save.comeBack.map((c) => c.id)).toEqual(['b'])
  })
})

describe('recordPuzzle: repair countdown', () => {
  it('goes down by one whatever the result, and is removed at 0', () => {
    const save = newSave()
    save.repair = [
      { topic: 'fork', left: 2 },
      { topic: 'pin', left: 1 },
    ]
    recordPuzzle(save, P, 'missed', DAY)
    expect(save.repair).toEqual([
      { topic: 'fork', left: 1 },
      { topic: 'pin', left: 1 },
    ])
    recordPuzzle(save, P, 'solved', DAY)
    expect(save.repair).toEqual([{ topic: 'pin', left: 1 }])
  })

  it('does nothing without an entry for the topic', () => {
    const save = newSave()
    save.repair = [{ topic: 'pin', left: 1 }]
    recordPuzzle(save, P, 'solved', DAY)
    expect(save.repair).toEqual([{ topic: 'pin', left: 1 }])
  })
})

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addDays('2026-12-30', 0)).toBe('2026-12-30')
  })

  it('handles leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01')
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2100-02-28', 1)).toBe('2100-03-01') // 2100 is not a leap year
  })

  it('is not affected by the 28 March daylight-saving change in Europe (2027)', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28')
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29')
    expect(addDays('2027-03-28', 7)).toBe('2027-04-04')
  })
})

describe('today', () => {
  it('gives the local calendar day', () => {
    expect(today(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(today(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
    expect(today(new Date(2028, 1, 29, 12))).toBe('2028-02-29')
  })

  it('gives the local day on the 28 March daylight-saving change (2027)', () => {
    expect(today(new Date(2027, 2, 28, 0, 30))).toBe('2027-03-28')
    expect(today(new Date(2027, 2, 28, 2, 30))).toBe('2027-03-28') // 02:30 does not exist in Europe; still the 28th
    expect(today(new Date(2027, 2, 28, 23, 59))).toBe('2027-03-28')
  })
})

describe('dueToday', () => {
  it('lists entries due on or before today, oldest first, at most 5', () => {
    const save = newSave()
    save.comeBack = [
      { id: 'future', topic: 'fork', due: '2027-01-05', step: 0 },
      { id: 'd3', topic: 'fork', due: '2026-12-28', step: 1 },
      { id: 'd1', topic: 'fork', due: '2026-12-20', step: 0 },
      { id: 'd2', topic: 'pin', due: '2026-12-30', step: 0 },
      { id: 'd4', topic: 'pin', due: '2026-12-22', step: 2 },
      { id: 'd5', topic: 'pin', due: '2026-12-21', step: 0 },
      { id: 'd6', topic: 'pin', due: '2026-12-23', step: 0 },
    ]
    expect(dueToday(save, DAY).map((c) => c.id)).toEqual(['d1', 'd5', 'd4', 'd6', 'd3'])
    expect(save.comeBack).toHaveLength(7)
  })

  it('is empty when nothing is due', () => {
    const save = newSave()
    save.comeBack = [{ id: 'later', topic: 'fork', due: '2027-01-02', step: 0 }]
    expect(dueToday(save, DAY)).toEqual([])
  })
})
