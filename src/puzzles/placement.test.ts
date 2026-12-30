import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { levels } from '../lessons/index.ts'
import type { Level } from '../lessons/types.ts'
import { newSave, type Answer } from '../save.ts'
import { pickPuzzle } from './pick.ts'
import { estimateFrom, finishPlacement, INITIAL_ESTIMATE, levelFor, nextTopic, PLACEMENT_COUNT } from './placement.ts'
import { TOPICS, type PuzzleRow, type Topic } from './topics.ts'

const ALL_TOPICS = Object.keys(TOPICS) as Topic[]

function loadRealPuzzles(): Record<Topic, PuzzleRow[]> {
  const dir = resolve('public/puzzles')
  const out = {} as Record<Topic, PuzzleRow[]>
  for (const topic of ALL_TOPICS) {
    out[topic] = JSON.parse(readFileSync(resolve(dir, `${topic}.json`), 'utf8')) as PuzzleRow[]
  }
  return out
}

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

const PUZZLES = loadRealPuzzles()

function runPlacement(truth: number | 'all-right' | 'all-wrong', seed: number): Answer[] {
  const random = rng(seed)
  const answers: Answer[] = []
  const exclude = new Set<string>()
  for (let i = 0; i < PLACEMENT_COUNT; i++) {
    const topic = nextTopic(answers, random)
    const estimate = estimateFrom(answers)
    const row = pickPuzzle(PUZZLES[topic], estimate, exclude, random)!
    exclude.add(row[0])
    const correct =
      truth === 'all-right'
        ? true
        : truth === 'all-wrong'
          ? false
          : random() < 1 / (1 + 10 ** ((row[3] - truth) / 400))
    answers.push({ id: row[0], topic, rating: row[3], correct })
  }
  return answers
}

describe('estimateFrom', () => {
  it('starts at 800 and moves in smaller steps over time', () => {
    expect(estimateFrom([])).toBe(INITIAL_ESTIMATE)
    const firstStep = Math.abs(estimateFrom([{ id: '1', topic: 'fork', rating: 800, correct: true }]) - 800)
    const lateAnswers: Answer[] = Array.from({ length: 11 }, (_, i) => ({
      id: `p${i}`,
      topic: 'fork',
      rating: 800,
      correct: i % 2 === 0,
    }))
    const beforeLast = estimateFrom(lateAnswers)
    const afterLast = estimateFrom([...lateAnswers, { id: 'last', topic: 'fork', rating: beforeLast, correct: true }])
    const lastStep = Math.abs(afterLast - beforeLast)
    expect(firstStep).toBeGreaterThan(lastStep * 2)
  })

  it('recomputes the same result regardless of reloads', () => {
    const answers = runPlacement(950, 7)
    expect(estimateFrom(answers)).toBe(estimateFrom([...answers]))
    expect(estimateFrom(answers.slice(0, 6))).toBe(estimateFrom(answers.slice(0, 6)))
  })

  it('places all-wrong at level 1 and all-right at a high level', () => {
    const wrong = runPlacement('all-wrong', 1)
    expect(levelFor(estimateFrom(wrong), levels)).toBe(1)

    const right = runPlacement('all-right', 1)
    expect(levelFor(estimateFrom(right), levels)).toBeGreaterThanOrEqual(levels.length - 1)
  })
})

describe('nextTopic', () => {
  it('varies topics within suitable ranges and uses each topic at most twice', () => {
    const answers = runPlacement(1000, 11)
    const counts = new Map<Topic, number>()
    for (const a of answers) counts.set(a.topic, (counts.get(a.topic) ?? 0) + 1)
    expect(counts.size).toBeGreaterThanOrEqual(6)
    for (const count of counts.values()) {
      expect(count).toBeLessThanOrEqual(2)
    }
  })

  it('picks topics whose difficulty range suits the current estimate', () => {
    const random = rng(3)
    const highAnswers: Answer[] = Array.from({ length: 4 }, (_, i) => ({
      id: `h${i}`,
      topic: 'fork',
      rating: 1100 + i * 50,
      correct: true,
    }))
    const est = estimateFrom(highAnswers)
    const chosen = nextTopic(highAnswers, random)
    const [lo, hi] = TOPICS[chosen]
    expect(est).toBeGreaterThanOrEqual(lo - 100)
    expect(est).toBeLessThanOrEqual(hi + 100)
  })
})

describe('levelFor', () => {
  it('does not assume 8 levels', () => {
    const custom: Level[] = [
      { id: 1, title: 'One', topics: ['fork'], difficulty: [400, 700], lessons: [] },
      { id: 2, title: 'Two', topics: ['pin'], difficulty: [700, 1000], lessons: [] },
      { id: 3, title: 'Three', topics: ['mateIn2'], difficulty: [1000, 1300], lessons: [] },
      { id: 10, title: 'Ten', topics: ['pawnEndgame'], difficulty: [1300, 1600], lessons: [] },
    ]
    expect(levelFor(420, custom)).toBe(1)
    expect(levelFor(800, custom)).toBe(2)
    expect(levelFor(1200, custom)).toBe(3)
    expect(levelFor(1550, custom)).toBe(10)
    expect(levelFor(900, [custom[0]])).toBe(1)
  })
})

describe('finishPlacement', () => {
  it('sets placement done, topic strengths, level statuses, bot strength, and clears current', () => {
    const save = newSave()
    save.current = { kind: 'placement' }
    save.levels[1] = { status: 'later', lessonsDone: ['l1-1'], recent: [true], gameReviewed: true }
    save.placement.answers = [
      { id: 'a1', topic: 'fork', rating: 800, correct: true },
      { id: 'a2', topic: 'fork', rating: 950, correct: true },
      { id: 'a3', topic: 'pin', rating: 850, correct: false },
    ]
    const expectedEst = estimateFrom(save.placement.answers)
    finishPlacement(save, levels, 3)

    expect(save.placement.done).toBe(true)
    expect(save.placement.estimate).toBe(expectedEst)
    expect(save.current).toBeNull()

    expect(save.topics.fork!.strength).toBeGreaterThan(expectedEst)
    expect(save.topics.pin!.strength).toBeLessThan(expectedEst)
    expect(save.topics.skewer).toBeUndefined()

    expect(save.levels[1]).toEqual({ status: 'skipped', lessonsDone: ['l1-1'], recent: [true], gameReviewed: true })
    expect(save.levels[2]).toEqual({ status: 'skipped', lessonsDone: [], recent: [], gameReviewed: false })
    expect(save.levels[3]).toEqual({ status: 'current', lessonsDone: [], recent: [], gameReviewed: false })
    expect(save.levels[4].status).toBe('later')
    expect(save.levels[8].status).toBe('later')
  })

  it('computes bot strength linearly from estimate, rounded to 0.5 and clamped to 0..6', () => {
    const check = (answers: Answer[], expectedBot: number) => {
      const s = newSave()
      s.placement.answers = answers
      finishPlacement(s, levels, 1)
      expect(s.bot.strength).toBe(expectedBot)
    }
    // Est = 800 -> (200/800)*5 = 1.25 -> 1.5
    check([], 1.5)
    // Low estimate <= 600 -> 0
    check(
      [
        { id: '1', topic: 'mateIn1', rating: 600, correct: false },
        { id: '2', topic: 'mateIn1', rating: 500, correct: false },
        { id: '3', topic: 'mateIn1', rating: 450, correct: false },
      ],
      0,
    )
    // High estimate -> clamped at 6
    check(
      Array.from({ length: 12 }, (_, i) => ({
        id: `h${i}`,
        topic: 'pawnEndgame' as const,
        rating: 1350,
        correct: true,
      })),
      6,
    )
  })
})

describe('simulated players', () => {
  it('places at least 90% of 400 players (450..1400) in the right level or adjacent', () => {
    const total = 400
    let ok = 0
    for (let i = 0; i < total; i++) {
      const truth = 450 + (950 * i) / (total - 1)
      const answers = runPlacement(truth, i + 100)
      const placed = levelFor(estimateFrom(answers), levels)
      const expected = levelFor(truth, levels)
      const placedIdx = levels.findIndex((l) => l.id === placed)
      const expectedIdx = levels.findIndex((l) => l.id === expected)
      if (Math.abs(placedIdx - expectedIdx) <= 1) ok++
    }
    const rate = ok / total
    console.log(`Placement accuracy (+/-1 level over ${total} simulated players): ${(rate * 100).toFixed(1)}%`)
    expect(rate).toBeGreaterThanOrEqual(0.9)
  })
})
