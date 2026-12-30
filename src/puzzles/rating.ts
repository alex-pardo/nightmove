// Topic strength, missed-puzzle return dates and day arithmetic (spec section 6).
import type { Save } from '../save.ts'
import type { Topic } from './topics.ts'

const K = 40
const RECENT_MAX = 10
const STRUGGLE_MISSES = 3
const STRUGGLE_DROP = 150
// Days until the next look, by comeBack step: a miss (step 0) is due in 1 day, step 1 in 3, step 2 in 7.
const COME_BACK_DAYS = [1, 3, 7] as const

export function strengthOf(save: Save, topic: Topic): number {
  return save.topics[topic]?.strength ?? save.placement.estimate
}

/**
 * The difficulty to serve: the strength, or 150 lower after 3 misses in a row until one is solved.
 * The strength itself doesn't drop by 150, because that would leave it about 100 points too low for good.
 */
export function difficultyFor(save: Save, topic: Topic): number {
  const struggling = (save.topics[topic]?.missesInRow ?? 0) >= STRUGGLE_MISSES
  return strengthOf(save, topic) - (struggling ? STRUGGLE_DROP : 0)
}

/** Updates the topic, the solved list, the come-back queue and the repair countdown. Mutates save. */
export function recordPuzzle(
  save: Save,
  puzzle: { id: string; topic: Topic; rating: number },
  result: 'solved' | 'hinted' | 'missed',
  day: string,
): { struggling: boolean } {
  const { id, topic, rating } = puzzle
  const before = strengthOf(save, topic)
  const expected = 1 / (1 + 10 ** ((rating - before) / 400))
  const score = result === 'solved' ? 1 : result === 'hinted' ? 0.5 : 0

  const prev = save.topics[topic] ?? { recent: [] as boolean[], missesInRow: 0 }
  const missesInRow = result === 'missed' ? prev.missesInRow + 1 : 0
  save.topics[topic] = {
    strength: before + K * (score - expected),
    recent: [...prev.recent, result === 'solved'].slice(-RECENT_MAX),
    missesInRow,
  }

  if (result !== 'missed' && !save.solved.includes(id)) save.solved.push(id)

  const entry = save.comeBack.find((c) => c.id === id)
  if (result === 'missed') {
    save.comeBack = [...save.comeBack.filter((c) => c.id !== id), { id, topic, due: addDays(day, 1), step: 0 }]
  } else if (entry && entry.step === 2) {
    save.comeBack = save.comeBack.filter((c) => c !== entry)
  } else if (entry) {
    const step = (entry.step + 1) as 1 | 2
    entry.step = step
    entry.due = addDays(day, COME_BACK_DAYS[step])
  }

  const repair = save.repair.find((r) => r.topic === topic)
  if (repair && repair.left > 0) {
    repair.left -= 1
    if (repair.left === 0) save.repair = save.repair.filter((r) => r !== repair)
  }

  // Every third miss in a row: time to offer the lesson again.
  return { struggling: missesInRow > 0 && missesInRow % STRUGGLE_MISSES === 0 }
}

/** Adds n days to a 'YYYY-MM-DD' day. Calendar arithmetic in UTC, so no daylight-saving or local-time effects. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(0)
  t.setUTCFullYear(y, m - 1, d + n)
  return t.toISOString().slice(0, 10)
}

/** The local calendar day of `now` as 'YYYY-MM-DD'. */
export function today(now: Date = new Date()): string {
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** Come-back entries due on or before `day`, oldest first, at most 5. */
export function dueToday(save: Save, day: string): Save['comeBack'] {
  return save.comeBack
    .filter((c) => c.due <= day)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .slice(0, 5)
}
