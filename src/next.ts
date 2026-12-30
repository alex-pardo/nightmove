// "What's next" and level progress (spec sections 5 and 6). The levels are passed in: never assume how many.
import type { Level } from './lessons/types.ts'
import { loadTopic, pickPuzzle, pickTopic } from './puzzles/pick.ts'
import { difficultyFor, dueToday, recordPuzzle, strengthOf } from './puzzles/rating.ts'
import { TOPIC_LABELS, type Topic } from './puzzles/topics.ts'
import type { Activity, Save } from './save.ts'

export const PUZZLE_GOAL = 8
const RECENT_MAX = 10
/** After the last level: this many solved puzzles between games. */
const LOOP_PUZZLES = 5

export type Next = { reason: string } & (
  | { kind: 'resume' }
  | { kind: 'start'; activity: Activity }
  /** A puzzle still to be chosen with choosePuzzle: on `topic` if given. */
  | { kind: 'puzzle'; topic?: Topic }
)

const newPuzzle = (id: string, topic: Topic): Activity => ({ kind: 'puzzle', id, topic, moveIndex: 0, hinted: false, missed: false })

const newEntry = (): Save['levels'][number] => ({ status: 'later', lessonsDone: [], recent: [], gameReviewed: false })

const closed = (save: Save, level: Level) => ['done', 'skipped'].includes(save.levels[level.id]?.status ?? 'later')

/** Undefined once every level is done or skipped. */
export function currentLevel(save: Save, levels: readonly Level[]): Level | undefined {
  return levels.find((l) => save.levels[l.id]?.status === 'current') ?? levels.find((l) => !closed(save, l))
}

export const solvedOf = (save: Save, level: Level) => (save.levels[level.id]?.recent ?? []).filter(Boolean).length

/** Marks a finished level done and makes the next open one current. Safe to call at any time. */
export function advance(save: Save, levels: readonly Level[]): void {
  for (let level = currentLevel(save, levels); level; level = currentLevel(save, levels)) {
    const entry = save.levels[level.id]
    if (!entry?.gameReviewed || solvedOf(save, level) < PUZZLE_GOAL) return
    if (!level.lessons.every((l) => entry.lessonsDone.includes(l.id))) return
    entry.status = 'done'
    const next = levels.slice(levels.indexOf(level) + 1).find((l) => !closed(save, l))
    if (next) (save.levels[next.id] ??= newEntry()).status = 'current'
  }
}

export function finishPuzzle(
  save: Save,
  levels: readonly Level[],
  puzzle: { id: string; topic: Topic; rating: number },
  result: 'solved' | 'hinted' | 'missed',
  day: string,
): void {
  const level = currentLevel(save, levels)
  recordPuzzle(save, puzzle, result, day)
  if (level?.topics.includes(puzzle.topic) && puzzle.rating >= level.difficulty[0] - 100) {
    const entry = (save.levels[level.id] ??= newEntry())
    entry.status = 'current'
    entry.recent = [...entry.recent, result === 'solved'].slice(-RECENT_MAX)
  }
  advance(save, levels)
}

/** Call after the finished game is in save.games. Until there is a review, finishing counts as reviewed. */
export function finishGame(save: Save, levels: readonly Level[]): void {
  const level = currentLevel(save, levels)
  if (level) {
    const entry = (save.levels[level.id] ??= newEntry())
    entry.status = 'current'
    entry.gameReviewed = true
  }
  // A PGN header remembers how many puzzles were solved by then, for the loop after the last level.
  const game = save.games.at(-1)
  if (game) game.pgn = `[Solved "${save.solved.length}"]\n${game.pgn}`
  advance(save, levels)
}

/** Marks the tested level skipped, makes the next open level current, and clears save.current. */
export function finishTestOut(save: Save, levels: readonly Level[]): void {
  if (save.current?.kind === 'testout') {
    const level = currentLevel(save, levels)
    if (level?.id === save.current.level) {
      ;(save.levels[level.id] ??= newEntry()).status = 'skipped'
      const next = levels.slice(levels.indexOf(level) + 1).find((l) => !closed(save, l))
      if (next) (save.levels[next.id] ??= newEntry()).status = 'current'
    }
  }
  save.current = null
  advance(save, levels)
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function resumeReason(current: Activity, levels: readonly Level[]): string {
  switch (current.kind) {
    case 'placement':
      return 'Finish the starting test'
    case 'lesson': {
      const lesson = levels.flatMap((l) => l.lessons).find((l) => l.id === current.id)
      return lesson ? `Finish the lesson: ${lesson.title}` : 'You have an unfinished lesson'
    }
    case 'puzzle':
      return 'You have an unfinished puzzle'
    case 'game':
      return 'Your game is waiting'
    case 'testout':
      return `Finish testing out of level ${current.level}`
    case 'review':
      return 'Finish your game review'
  }
}

export const newGame = (save: Save): Extract<Activity, { kind: 'game' }> => ({
  kind: 'game', pgn: '', color: save.bot.nextColor, strength: save.bot.strength, takebacksLeft: 3,
})

/** The rules of spec section 6, first match wins. Changes nothing. */
export function whatsNext(save: Save, levels: readonly Level[], day: string): Next {
  if (save.current) return { kind: 'resume', reason: resumeReason(save.current, levels) }
  if (!save.placement.done) {
    return { kind: 'start', activity: { kind: 'placement' }, reason: 'A short test to find your level' }
  }
  const repair = save.repair.find((r) => r.left > 0)
  if (repair) {
    const reason = `${count(repair.left, `${TOPIC_LABELS[repair.topic]} puzzle`)}: you missed one in your last game`
    return { kind: 'puzzle', topic: repair.topic, reason }
  }
  const due = dueToday(save, day)
  if (due.length > 0) {
    const reason = `${count(due.length, 'missed puzzle')} ${due.length === 1 ? 'is' : 'are'} due again today`
    return { kind: 'start', activity: newPuzzle(due[0].id, due[0].topic), reason }
  }

  const s = structuredClone(save)
  advance(s, levels)
  const level = currentLevel(s, levels)
  const game: Next = {
    kind: 'start',
    activity: newGame(s),
    reason: 'A game against the computer',
  }
  if (!level) {
    const atLastGame = Number(/\[Solved "(\d+)"\]/.exec(s.games.at(-1)?.pgn ?? '')?.[1] ?? 0)
    return s.solved.length - atLastGame >= LOOP_PUZZLES
      ? game
      : { kind: 'puzzle', reason: 'Mixed puzzles: every level is finished' }
  }
  const lesson = level.lessons.find((l) => !s.levels[level.id]?.lessonsDone.includes(l.id))
  if (lesson) {
    return { kind: 'start', activity: { kind: 'lesson', id: lesson.id, step: 0 }, reason: `Next lesson: ${lesson.title}` }
  }
  const solved = solvedOf(s, level)
  if (solved < PUZZLE_GOAL) return { kind: 'puzzle', reason: `Puzzles: ${solved} of ${PUZZLE_GOAL} solved` }
  return game
}

/** A lesson to offer again after 3 misses in a row on its topic. */
export function lessonToRepeat(save: Save, levels: readonly Level[]) {
  return levels.flatMap((l) => l.lessons).find((l) => l.topic && (save.topics[l.topic]?.missesInRow ?? 0) >= 3)
}

/** The strength, kept inside the current level's range for its topics; the drop for struggling comes after. */
export function puzzleDifficulty(save: Save, level: Level | undefined, topic: Topic): number {
  const target = difficultyFor(save, topic)
  if (!level?.topics.includes(topic)) return target
  const strength = strengthOf(save, topic)
  const [low, high] = level.difficulty
  return Math.min(high, Math.max(low, strength)) - (strength - target)
}

/** Picks an unsolved puzzle. Rejects if a topic file can't be loaded. Solved ones come back only if nothing else is left. */
export async function choosePuzzle(
  save: Save,
  levels: readonly Level[],
  wanted?: Topic,
  load = loadTopic,
  random = Math.random,
): Promise<Activity> {
  const level = currentLevel(save, levels)
  const byLevel = Object.fromEntries(levels.map((l) => [l.id, l.topics]))
  // Past the last level, everything counts as earlier: mixed review.
  const topics = wanted
    ? [wanted]
    : [pickTopic(save, level?.id ?? Infinity, byLevel, random), ...(level ?? levels.at(-1)!).topics]
  for (const exclude of [new Set(save.solved), new Set<string>()]) {
    for (const topic of topics) {
      const row = pickPuzzle(await load(topic), puzzleDifficulty(save, level, topic), exclude, random)
      if (row) return newPuzzle(row[0], topic)
    }
  }
  throw new Error('no puzzles')
}
