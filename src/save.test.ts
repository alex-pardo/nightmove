import { beforeEach, describe, expect, it } from 'vitest'
import { exportSave, loadSave, newSave, parseSave, restoreSave, storeSave, type Activity, type Save } from './save.ts'

// In-memory localStorage stub (Vitest runs in Node, no jsdom).
class MemoryStorage {
  items = new Map<string, string>()
  getItem(k: string) {
    return this.items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.items.set(k, String(v))
  }
  removeItem(k: string) {
    this.items.delete(k)
  }
}

function useStorage(s: unknown) {
  Object.defineProperty(globalThis, 'localStorage', { value: s, configurable: true, writable: true })
}

const broken = {
  getItem: () => {
    throw new Error('denied')
  },
  setItem: () => {
    throw new Error('full')
  },
}

function filled(): Save {
  const s = newSave()
  s.welcomed = true
  s.placement = { done: true, answers: [{ id: 'abc12', topic: 'fork', rating: 900, correct: true }], estimate: 1010 }
  s.topics = { fork: { strength: 950, recent: [true, false], missesInRow: 0 } }
  s.levels = {
    1: { status: 'done', lessonsDone: ['rules'], recent: [true, false], gameReviewed: true },
    2: { status: 'current', lessonsDone: [], recent: [true, false], gameReviewed: false },
  }
  s.current = { kind: 'puzzle', id: 'abc12', topic: 'fork', moveIndex: 1, hinted: true, missed: false }
  s.solved = ['abc12']
  s.comeBack = [{ id: 'xyz99', topic: 'pin', due: '2026-12-31', step: 1 }]
  s.repair = [{ topic: 'pin', left: 2 }]
  s.bot = { strength: 2.5, nextColor: 'b' }
  s.games = [{ date: '2026-12-29', pgn: '1. e4 e5', result: 'win', strength: 2, mistakes: 3 }]
  return s
}

let mem: MemoryStorage

beforeEach(() => {
  mem = new MemoryStorage()
  useStorage(mem)
  loadSave() // resets the module's refuse-to-overwrite flag from earlier tests
})

describe('save', () => {
  it('round-trips a filled save', () => {
    expect(storeSave(filled())).toBe(true)
    expect(loadSave()).toEqual({ save: filled(), damaged: false })
    expect(parseSave(exportSave(filled()))).toEqual(filled())
  })

  it('round-trips every activity kind', () => {
    const activities: Activity[] = [
      { kind: 'placement' },
      { kind: 'placement', puzzle: { id: 'abc12', topic: 'fork', moveIndex: 1 } },
      { kind: 'lesson', id: 'l1', step: 0 },
      { kind: 'lesson', id: 'l1', step: 2, fen: '8/8/8/8/8/8/8/K6k w - - 0 1' },
      { kind: 'game', pgn: '', color: 'w', strength: 10, takebacksLeft: 0 },
      { kind: 'testout', level: 3, results: [true, false] },
      { kind: 'testout', level: 9, results: [], puzzle: { id: 'abc12', topic: 'fork', moveIndex: 1 } },
      { kind: 'review', game: 0, mistake: 1 },
    ]
    for (const current of activities) {
      const s = { ...filled(), current }
      expect(parseSave(exportSave(s))).toEqual(s)
    }
  })

  it('starts a new save when nothing is stored', () => {
    expect(loadSave()).toEqual({ save: newSave(), damaged: false })
    expect(newSave()).toMatchObject({ placement: { estimate: 800 }, bot: { strength: 0, nextColor: 'w' }, levels: {} })
  })

  it('keeps damaged data in a copy and does not overwrite it', () => {
    mem.setItem('checkmate', 'not json')
    expect(loadSave()).toEqual({ save: newSave(), damaged: true })
    expect(mem.getItem('checkmate-damaged')).toBe('not json')
    expect(mem.getItem('checkmate')).toBe('not json')
    loadSave()
    expect([...mem.items.values()].filter((v) => v === 'not json')).toHaveLength(2)
  })

  it('keeps two different damaged copies', () => {
    mem.setItem('checkmate', 'first junk')
    loadSave()
    mem.setItem('checkmate', 'second junk')
    loadSave()
    loadSave()
    expect(mem.getItem('checkmate-damaged')).toBe('first junk')
    expect([...mem.items.values()].filter((v) => v === 'second junk')).toHaveLength(2)
  })

  it('refuses to store over damaged data when its copy cannot be kept', () => {
    mem.setItem('checkmate', 'bad')
    useStorage({ getItem: (k: string) => mem.getItem(k), setItem: () => {
      throw new Error('full')
    } })
    expect(loadSave().damaged).toBe(true)
    expect(storeSave(newSave())).toBe(false)
    expect(mem.getItem('checkmate')).toBe('bad')
  })

  it('restore rejects invalid text and leaves storage untouched', () => {
    storeSave(filled())
    const before = mem.getItem('checkmate')
    expect(restoreSave('{"version":1}')).toBeNull()
    expect(restoreSave('not json')).toBeNull()
    expect(mem.getItem('checkmate')).toBe(before)
  })

  it('restore accepts pasted text with surrounding whitespace', () => {
    const restored = { ...filled(), solved: ['new1'] }
    expect(restoreSave(`  \n${exportSave(restored)}\n `)).toEqual(restored)
    expect(loadSave().save).toEqual(restored)
  })

  it('rejects wrong nested types and values', () => {
    const cases: ((j: any) => void)[] = [
      (j) => (j.topics.fork.recent = 'x'),
      (j) => (j.topics.fork.strength = null),
      (j) => (j.topics.notATopic = j.topics.fork),
      (j) => (j.levels['1'].status = 'bogus'),
      (j) => (j.levels['0'] = j.levels['1']),
      (j) => (j.current = { kind: 'puzzle', id: 'a', topic: 'nope', moveIndex: 0, hinted: false, missed: false }),
      (j) => (j.current = { kind: 'game', pgn: '', color: 'x', strength: 1, takebacksLeft: 3 }),
      (j) => (j.current = { kind: 'surprise' }),
      (j) => (j.bot.strength = 11),
      (j) => (j.placement.estimate = '800'),
      (j) => (j.placement.answers[0].correct = 'yes'),
      (j) => (j.solved = [1]),
      (j) => (j.comeBack[0].step = 3),
      (j) => (j.games[0].result = 'draw?'),
      (j) => (j.games[0].date = 'not a date'),
      (j) => (j.version = 2),
      (j) => (j.welcomed = 'true'),
    ]
    for (const mutate of cases) {
      const j = JSON.parse(exportSave(filled()))
      mutate(j)
      expect(parseSave(JSON.stringify(j))).toBeNull()
    }
  })

  it('ignores __proto__ keys without harm', () => {
    const text = '{"__proto__":{"polluted":true},' + exportSave(filled()).slice(1)
    const r = parseSave(text)
    expect(r).not.toBeNull()
    expect(Object.keys(r!)).not.toContain('__proto__')
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    const topicKey = exportSave(filled()).replace('"topics": {', '"topics": {"__proto__": {"strength": 1, "recent": [], "missesInRow": 0},')
    expect(parseSave(topicKey)).toBeNull()
  })

  it('handles storage that throws', () => {
    useStorage(broken)
    expect(storeSave(newSave())).toBe(false)
    expect(restoreSave(exportSave(filled()))).toBeNull()
    expect(loadSave()).toEqual({ save: newSave(), damaged: false })
  })

  it('accepts more than 8 levels', () => {
    const s = filled()
    s.levels[9] = { status: 'later', lessonsDone: [], recent: [true, false], gameReviewed: false }
    expect(parseSave(exportSave(s))).toEqual(s)
  })

  it('does not overwrite progress it failed to read', () => {
    storeSave(filled())
    const read = mem.getItem
    mem.getItem = broken.getItem
    loadSave()
    mem.getItem = read
    expect(storeSave(newSave())).toBe(false)
    expect(loadSave().save).toEqual(filled())
  })
})
