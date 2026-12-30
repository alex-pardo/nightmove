import { describe, expect, it } from 'vitest'
import { levels } from './lessons/index.ts'
import type { Lesson, Level } from './lessons/types.ts'
import { advance, choosePuzzle, currentLevel, finishGame, finishPuzzle, finishTestOut, lessonToRepeat, puzzleDifficulty, whatsNext } from './next.ts'
import type { PuzzleRow, Topic } from './puzzles/topics.ts'
import { newSave, parseSave, type Save } from './save.ts'

const DAY = '2026-12-30'
const lesson = (id: string, topic?: Topic): Lesson => ({ id, title: id, topic, steps: [] })
const two: Level[] = [
  { id: 1, title: 'One', topics: ['hangingPiece', 'mateIn1'], difficulty: [400, 700], lessons: [lesson('a'), lesson('b', 'mateIn1')] },
  { id: 2, title: 'Two', topics: ['fork', 'pin'], difficulty: [750, 1000], lessons: [] },
]

function placed(change: (s: Save) => void = () => {}): Save {
  const s = newSave()
  s.placement.done = true
  s.levels[1] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
  change(s)
  return s
}
const eight = () => Array<boolean>(8).fill(true)
const next = (s: Save, l = two) => whatsNext(s, l, DAY)
const kind = (s: Save, l = two) => {
  const n = next(s, l)
  return n.kind === 'start' ? n.activity.kind : n.kind
}

describe('rules, first match wins', () => {
  const full = placed((s) => {
    s.placement.done = false
    s.current = { kind: 'game', pgn: '', color: 'w', strength: 0, takebacksLeft: 3 }
    s.repair = [{ topic: 'fork', left: 3 }]
    s.comeBack = [{ id: 'x', topic: 'pin', due: DAY, step: 0 }]
  })

  it('1 unfinished, then the test, repair, come-back, lesson, puzzles, game', () => {
    const s = structuredClone(full)
    expect(next(s)).toEqual({ kind: 'resume', reason: 'Your game is waiting' })
    s.current = null
    expect(kind(s)).toBe('placement')
    s.placement.done = true
    expect(next(s)).toEqual({ kind: 'puzzle', topic: 'fork', reason: '3 fork puzzles: you missed one in your last game' })
    s.repair = [{ topic: 'fork', left: 0 }]
    expect(next(s)).toMatchObject({ activity: { kind: 'puzzle', id: 'x', topic: 'pin' }, reason: '1 missed puzzle is due again today' })
    s.comeBack[0].due = '2026-12-31'
    expect(next(s)).toMatchObject({ activity: { kind: 'lesson', id: 'a', step: 0 }, reason: 'Next lesson: a' })
    s.levels[1].lessonsDone = ['a', 'b']
    s.levels[1].recent = [true, false, true]
    expect(next(s)).toEqual({ kind: 'puzzle', reason: 'Puzzles: 2 of 8 solved' })
    s.levels[1].recent = eight()
    expect(next(s)).toMatchObject({ activity: { kind: 'game', color: 'w', takebacksLeft: 3 } })
  })

  it('7 the next level once everything is done', () => {
    const s = placed((s) => (s.levels[1] = { status: 'current', lessonsDone: ['a', 'b'], recent: eight(), gameReviewed: true }))
    expect(next(s)).toEqual({ kind: 'puzzle', reason: 'Puzzles: 0 of 8 solved' })
    expect(s.levels[1].status).toBe('current') // whatsNext changes nothing
  })

  it('a level without lessons offers puzzles, then a game', () => {
    const s = placed((s) => (s.levels = { 1: { status: 'done', lessonsDone: [], recent: [], gameReviewed: true } }))
    expect(kind(s)).toBe('puzzle')
    s.levels[2] = { status: 'current', lessonsDone: [], recent: eight(), gameReviewed: false }
    expect(kind(s)).toBe('game')
  })
})

describe('levels', () => {
  it('a 9th level needs no other code', () => {
    const nine = [...levels, { id: 9, title: 'More', topics: ['fork'], difficulty: [1200, 1500], lessons: [lesson('deep')] } as Level]
    const s = placed((s) => {
      for (const l of levels) s.levels[l.id] = { status: 'done', lessonsDone: [], recent: [], gameReviewed: true }
    })
    expect(next(s, nine)).toMatchObject({ reason: 'Next lesson: deep' })
  })

  it('finishing level 1 step by step moves to level 2', () => {
    const s = placed()
    s.levels[1].lessonsDone = ['a', 'b']
    for (let i = 0; i < 8; i++) finishPuzzle(s, two, { id: `p${i}`, topic: 'mateIn1', rating: 500 }, 'solved', DAY)
    expect(currentLevel(s, two)!.id).toBe(1)
    s.games.push({ date: DAY, pgn: '1. e4 *', result: 'loss', strength: 0, mistakes: 0 })
    finishGame(s, two)
    expect(s.levels[1].status).toBe('done')
    expect(s.levels[2].status).toBe('current')
    expect(parseSave(JSON.stringify(s))).not.toBeNull()
  })

  it('counts only the level’s topics at its difficulty, keeping 10', () => {
    const s = placed()
    const add = (topic: Topic, rating: number) => finishPuzzle(s, two, { id: 'p', topic, rating }, 'missed', DAY)
    add('fork', 500)
    add('mateIn1', 299)
    expect(s.levels[1].recent).toEqual([])
    for (let i = 0; i < 12; i++) add('mateIn1', 300)
    expect(s.levels[1].recent).toHaveLength(10)
  })

  it('skipped levels stay skipped', () => {
    const three: Level[] = [...two, { id: 3, title: 'Three', topics: ['skewer'], difficulty: [750, 1000], lessons: [] }]
    const s = placed((s) => {
      s.levels[1] = { status: 'current', lessonsDone: ['a', 'b'], recent: eight(), gameReviewed: true }
      s.levels[2] = { status: 'skipped', lessonsDone: [], recent: [], gameReviewed: false }
    })
    advance(s, three)
    advance(s, three)
    expect([1, 2, 3].map((id) => s.levels[id].status)).toEqual(['done', 'skipped', 'current'])
  })

  it('after the last level: 5 solved puzzles, a game, and again', () => {
    const s = placed((s) => {
      for (const id of [1, 2]) s.levels[id] = { status: 'done', lessonsDone: [], recent: [], gameReviewed: true }
    })
    const solve = (n: number) => {
      for (let i = 0; i < n; i++) s.solved.push(`s${s.solved.length}`)
    }
    for (let round = 0; round < 2; round++) {
      solve(4)
      expect(kind(s)).toBe('puzzle')
      solve(1)
      expect(kind(s)).toBe('game')
      s.games.push({ date: DAY, pgn: '1. e4 *', result: 'win', strength: 0, mistakes: 0 })
      finishGame(s, two)
      expect(kind(s)).toBe('puzzle')
    }
  })
})

describe('puzzles', () => {
  const row = (id: string, rating: number): PuzzleRow => [id, '', '', rating]

  it('limits difficulty to the level, and drops 150 after limiting', () => {
    const s = placed((s) => (s.placement.estimate = 1300))
    expect(puzzleDifficulty(s, two[0], 'mateIn1')).toBe(700)
    expect(puzzleDifficulty(s, two[0], 'fork')).toBe(1300)
    s.topics.mateIn1 = { strength: 1300, recent: [], missesInRow: 3 }
    expect(puzzleDifficulty(s, two[0], 'mateIn1')).toBe(550)
    s.topics.mateIn1 = { strength: 100, recent: [], missesInRow: 0 }
    expect(puzzleDifficulty(s, two[0], 'mateIn1')).toBe(400)
  })

  it('moves to another topic when one is used up, and repeats only when all are', async () => {
    const load = async (t: Topic) => [row(t, 500)]
    const s = placed((s) => (s.solved = ['hangingPiece']))
    expect(await choosePuzzle(s, two, undefined, load, () => 0)).toMatchObject({ id: 'mateIn1', moveIndex: 0 })
    s.solved.push('mateIn1')
    expect(await choosePuzzle(s, two, undefined, load, () => 0)).toMatchObject({ kind: 'puzzle' })
    expect(await choosePuzzle(s, two, 'fork', load)).toMatchObject({ id: 'fork' })
    await expect(choosePuzzle(s, two, undefined, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
  })

  it('offers the lesson again after 3 misses', () => {
    const s = placed((s) => (s.topics.mateIn1 = { strength: 500, recent: [], missesInRow: 2 }))
    expect(lessonToRepeat(s, two)).toBeUndefined()
    s.topics.mateIn1!.missesInRow = 3
    expect(lessonToRepeat(s, two)?.id).toBe('b')
  })
})

describe('finishTestOut', () => {
  const three: Level[] = [...two, { id: 3, title: 'Three', topics: ['skewer'], difficulty: [750, 1000], lessons: [] }]

  it('marks the current level skipped, makes the next open one current, and clears current', () => {
    const s = placed((s) => {
      s.levels[2] = { status: 'skipped', lessonsDone: [], recent: [], gameReviewed: false }
      s.current = { kind: 'testout', level: 1, results: [true, true, true, true, false] }
    })
    finishTestOut(s, three)
    expect(s.levels[1].status).toBe('skipped')
    expect(s.levels[2].status).toBe('skipped')
    expect(s.levels[3].status).toBe('current')
    expect(s.current).toBeNull()
  })

  it('creates an entry when missing and handles the last level', () => {
    const s = newSave()
    s.placement.done = true
    s.levels[1] = { status: 'done', lessonsDone: [], recent: [], gameReviewed: true }
    s.current = { kind: 'testout', level: 2, results: [true, true, true, true, true] }
    finishTestOut(s, two)
    expect(s.levels[2].status).toBe('skipped')
    expect(currentLevel(s, two)).toBeUndefined()
    expect(s.current).toBeNull()
  })

  it('leaves levels unchanged if the tested level is no longer current', () => {
    const s = placed((s) => {
      s.levels[1] = { status: 'done', lessonsDone: [], recent: [], gameReviewed: true }
      s.levels[2] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
      s.current = { kind: 'testout', level: 1, results: [true, true, true, true, true] }
    })
    finishTestOut(s, two)
    expect(s.levels[1].status).toBe('done')
    expect(s.levels[2].status).toBe('current')
    expect(s.current).toBeNull()
  })
})
