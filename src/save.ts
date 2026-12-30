// Saved progress: one JSON value in localStorage (spec section 9).
import { TOPICS, type Topic } from './puzzles/topics.ts'

export type Answer = { id: string; topic: Topic; rating: number; correct: boolean }

export type Activity =
  | { kind: 'placement'; puzzle?: { id: string; topic: Topic; moveIndex: number } }
  | { kind: 'lesson'; id: string; step: number; fen?: string }
  | { kind: 'puzzle'; id: string; topic: Topic; moveIndex: number; hinted: boolean; missed: boolean }
  | { kind: 'game'; pgn: string; color: 'w' | 'b'; strength: number; takebacksLeft: number }
  /** 5 puzzles from a level: 4 right skips it. */
  | { kind: 'testout'; level: number; results: boolean[]; puzzle?: { id: string; topic: Topic; moveIndex: number } }
  | { kind: 'review'; game: number; mistake: number }

export interface Save {
  version: 1
  placement: { done: boolean; answers: Answer[]; estimate: number }
  topics: Partial<Record<Topic, { strength: number; recent: boolean[]; missesInRow: number }>>
  /** `recent`: the last 10 puzzles on the level's topics at its difficulty. */
  levels: Record<number, { status: 'later' | 'current' | 'done' | 'skipped'; lessonsDone: string[]; recent: boolean[]; gameReviewed: boolean }>
  current: Activity | null
  solved: string[]
  comeBack: { id: string; topic: Topic; due: string; step: 0 | 1 | 2 }[]
  repair: { topic: Topic; left: number }[]
  bot: { strength: number; nextColor: 'w' | 'b' }
  games: { date: string; pgn: string; result: 'win' | 'loss' | 'draw'; strength: number; mistakes: number }[]
  welcomed: boolean
}

export function newSave(): Save {
  return {
    version: 1,
    placement: { done: false, answers: [], estimate: 800 },
    topics: {},
    levels: {},
    current: null,
    solved: [],
    comeBack: [],
    repair: [],
    bot: { strength: 0, nextColor: 'w' },
    games: [],
    welcomed: false,
  }
}

// Validation helpers: each returns its checked value or throws; parseSave turns a throw into null.
type Obj = Record<string, unknown>
const fail = (): never => {
  throw new Error('invalid save')
}
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : fail())
const str = (v: unknown): string => (typeof v === 'string' ? v : fail())
const bool = (v: unknown): boolean => (typeof v === 'boolean' ? v : fail())
const num = (v: unknown, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail()
const int = (v: unknown, min = 0, max = Infinity): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fail()
const date = (v: unknown): string => (!Number.isNaN(Date.parse(str(v))) ? str(v) : fail())
const pick = <T extends string>(v: unknown, allowed: readonly T[]): T => (allowed.includes(v as T) ? (v as T) : fail())
const topic = (v: unknown): Topic => (typeof v === 'string' && Object.hasOwn(TOPICS, v) ? (v as Topic) : fail())
const arr = <T>(v: unknown, each: (x: unknown) => T): T[] => (Array.isArray(v) ? v.map(each) : fail())

const answer = (x: unknown): Answer => {
  const o = obj(x)
  return { id: str(o.id), topic: topic(o.topic), rating: num(o.rating), correct: bool(o.correct) }
}

const openPuzzle = (x: unknown) => {
  if (x === undefined) return {}
  const p = obj(x)
  return { puzzle: { id: str(p.id), topic: topic(p.topic), moveIndex: int(p.moveIndex) } }
}

function activity(x: unknown): Activity {
  const o = obj(x)
  switch (o.kind) {
    case 'placement':
      return { kind: 'placement', ...openPuzzle(o.puzzle) }
    case 'testout':
      return { kind: 'testout', level: int(o.level, 1), results: arr(o.results, bool), ...openPuzzle(o.puzzle) }
    case 'lesson':
      return { kind: 'lesson', id: str(o.id), step: int(o.step), fen: o.fen === undefined ? undefined : str(o.fen) }
    case 'puzzle':
      return {
        kind: 'puzzle',
        id: str(o.id),
        topic: topic(o.topic),
        moveIndex: int(o.moveIndex),
        hinted: bool(o.hinted),
        missed: bool(o.missed),
      }
    case 'game':
      return {
        kind: 'game',
        pgn: str(o.pgn),
        color: pick(o.color, ['w', 'b'] as const),
        strength: num(o.strength, 0, 10),
        takebacksLeft: int(o.takebacksLeft, 0, 3),
      }
    case 'review':
      return { kind: 'review', game: int(o.game), mistake: int(o.mistake) }
    default:
      return fail()
  }
}

/** Parses and checks saved text. Returns a rebuilt Save (unknown keys dropped) or null. Never throws. */
export function parseSave(text: string): Save | null {
  try {
    const o = obj(JSON.parse(text))
    if (o.version !== 1) return null
    const placement = obj(o.placement)
    const topics: Save['topics'] = {}
    for (const [k, x] of Object.entries(obj(o.topics))) {
      const t = obj(x)
      topics[topic(k)] = { strength: num(t.strength), recent: arr(t.recent, bool), missesInRow: int(t.missesInRow) }
    }
    const levels: Save['levels'] = {}
    for (const [k, x] of Object.entries(obj(o.levels))) {
      const l = obj(x)
      levels[int(Number(k), 1)] = {
        status: pick(l.status, ['later', 'current', 'done', 'skipped'] as const),
        lessonsDone: arr(l.lessonsDone, str),
        recent: arr(l.recent, bool),
        gameReviewed: bool(l.gameReviewed),
      }
    }
    const bot = obj(o.bot)
    return {
      version: 1,
      placement: { done: bool(placement.done), answers: arr(placement.answers, answer), estimate: num(placement.estimate) },
      topics,
      levels,
      current: o.current === null ? null : activity(o.current),
      solved: arr(o.solved, str),
      comeBack: arr(o.comeBack, (x) => {
        const c = obj(x)
        return { id: str(c.id), topic: topic(c.topic), due: date(c.due), step: int(c.step, 0, 2) as 0 | 1 | 2 }
      }),
      repair: arr(o.repair, (x) => {
        const r = obj(x)
        return { topic: topic(r.topic), left: int(r.left) }
      }),
      bot: { strength: num(bot.strength, 0, 10), nextColor: pick(bot.nextColor, ['w', 'b'] as const) },
      games: arr(o.games, (x) => {
        const g = obj(x)
        return {
          date: date(g.date),
          pgn: str(g.pgn),
          result: pick(g.result, ['win', 'loss', 'draw'] as const),
          strength: num(g.strength, 0, 10),
          mistakes: int(g.mistakes),
        }
      }),
      welcomed: bool(o.welcomed),
    }
  } catch {
    return null
  }
}

const KEY = 'nightmove'
const DAMAGED = 'nightmove-damaged'
// Set when stored text could not be read or copied: storeSave then refuses, so the original is never overwritten.
let keepOriginal = false

/** Copies damaged text to a key that holds no other text. Returns false if it could not. */
function keepDamagedCopy(raw: string): boolean {
  try {
    const stamp = `${DAMAGED}-${Date.now()}`
    for (let key = DAMAGED, n = 0; ; key = `${stamp}-${n++}`) {
      const old = localStorage.getItem(key)
      if (old === null) {
        localStorage.setItem(key, raw)
        return true
      }
      if (old === raw) return true
    }
  } catch {
    return false
  }
}

export function loadSave(): { save: Save; damaged: boolean } {
  keepOriginal = false
  let raw: string | null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    keepOriginal = true // we don't know what is there, so don't write over it
    return { save: newSave(), damaged: false }
  }
  if (raw === null) return { save: newSave(), damaged: false }
  const save = parseSave(raw)
  if (save) return { save, damaged: false }
  keepOriginal = !keepDamagedCopy(raw)
  return { save: newSave(), damaged: true }
}

export function storeSave(save: Save): boolean {
  if (keepOriginal) return false
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
    return true
  } catch {
    return false
  }
}

export function exportSave(save: Save): string {
  return JSON.stringify(save, null, 2)
}

/** Validates pasted text and stores it. Invalid text, or a failed write, leaves storage untouched and returns null. */
export function restoreSave(text: string): Save | null {
  const save = parseSave(text.trim())
  if (!save) return null
  return storeSave(save) ? save : null
}
