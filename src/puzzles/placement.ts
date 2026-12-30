import type { Level } from '../lessons/types.ts'
import type { Answer, Save } from '../save.ts'
import { TOPICS, type Topic } from './topics.ts'

export const PLACEMENT_COUNT = 12
export const INITIAL_ESTIMATE = 800

const ALL_TOPICS = Object.keys(TOPICS) as Topic[]

/** Recomputes the placement difficulty estimate from scratch so reloads cannot drift. */
export function estimateFrom(answers: readonly Answer[]): number {
  let estimate = INITIAL_ESTIMATE
  for (let i = 0; i < answers.length; i++) {
    const { rating, correct } = answers[i]
    const expected = 1 / (1 + 10 ** ((rating - estimate) / 400))
    const step = 260 / (1 + 0.25 * i)
    estimate += step * ((correct ? 1 : 0) - expected)
  }
  return estimate
}

function rangeDistance(estimate: number, [lo, hi]: readonly [number, number]): number {
  if (estimate < lo) return lo - estimate
  if (estimate > hi) return estimate - hi
  return 0
}

/** Chooses a varied topic near the current estimate, using each topic at most twice. */
export function nextTopic(answers: readonly Answer[], random: () => number = Math.random): Topic {
  const estimate = estimateFrom(answers)
  const counts = new Map<Topic, number>()
  for (const a of answers) counts.set(a.topic, (counts.get(a.topic) ?? 0) + 1)

  const eligible = ALL_TOPICS.filter((t) => (counts.get(t) ?? 0) < 2)
  const pool = eligible.length > 0 ? eligible : ALL_TOPICS

  let minDist = Infinity
  for (const t of pool) {
    const d = rangeDistance(estimate, TOPICS[t])
    if (d < minDist) minDist = d
  }
  const closest = pool.filter((t) => rangeDistance(estimate, TOPICS[t]) === minDist)

  const minCount = Math.min(...closest.map((t) => counts.get(t) ?? 0))
  const leastUsed = closest.filter((t) => (counts.get(t) ?? 0) === minCount)

  const last = answers.at(-1)?.topic
  const varied = leastUsed.filter((t) => t !== last)
  const candidates = varied.length > 0 ? varied : leastUsed
  return candidates[Math.floor(random() * candidates.length)]
}

/** Picks the starting level id for an estimate without assuming a fixed number of levels. */
export function levelFor(estimate: number, levels: readonly Level[]): number {
  if (levels.length === 0) throw new Error('no levels')
  if (levels.length === 1) return levels[0].id

  // Position each level's anchor proportionally within its [lo, hi] range (i / (n - 1)) so overlapping
  // upper levels spread evenly across the full span, then pick the closest anchor.
  let best = levels[0]
  let bestDist = Infinity
  for (let i = 0; i < levels.length; i++) {
    const [lo, hi] = levels[i].difficulty
    const anchor = lo + (i / (levels.length - 1)) * (hi - lo)
    const dist = Math.abs(estimate - anchor)
    if (dist < bestDist) {
      bestDist = dist
      best = levels[i]
    }
  }
  return best.id
}

/** Applies the final placement result and chosen starting level to `save`. Mutates `save`. */
export function finishPlacement(save: Save, levels: readonly Level[], startLevel: number): void {
  const estimate = estimateFrom(save.placement.answers)
  save.placement.done = true
  save.placement.estimate = estimate

  const byTopic = new Map<Topic, Answer[]>()
  for (const answer of save.placement.answers) {
    const list = byTopic.get(answer.topic)
    if (list) list.push(answer)
    else byTopic.set(answer.topic, [answer])
  }

  for (const [topic, answers] of byTopic) {
    let strength = estimate
    for (const a of answers) {
      const expected = 1 / (1 + 10 ** ((a.rating - strength) / 400))
      strength += 40 * ((a.correct ? 1 : 0) - expected)
    }
    save.topics[topic] = { strength, recent: [], missesInRow: 0 }
  }

  const foundIdx = levels.findIndex((l) => l.id === startLevel)
  const startIdx = foundIdx >= 0 ? foundIdx : 0
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i]
    const existing = save.levels[level.id]
    save.levels[level.id] = {
      status: i < startIdx ? 'skipped' : i === startIdx ? 'current' : 'later',
      lessonsDone: existing ? [...existing.lessonsDone] : [],
      recent: existing ? [...existing.recent] : [],
      gameReviewed: existing ? existing.gameReviewed : false,
    }
  }

  const rawStrength = ((estimate - 600) / 800) * 5
  const clamped = Math.max(0, Math.min(6, rawStrength))
  save.bot.strength = Math.round(clamped * 2) / 2
  save.current = null
}
