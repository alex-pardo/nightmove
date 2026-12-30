// Puzzle files and choosing what to show next (spec section 6).
import type { Save } from '../save.ts'
import { strengthOf } from './rating.ts'
import type { PuzzleRow, Topic } from './topics.ts'

const loaded = new Map<Topic, Promise<PuzzleRow[]>>()

/** Downloads one topic's puzzles once. A failed download is dropped from the cache, so the next call tries again. */
export function loadTopic(topic: Topic): Promise<PuzzleRow[]> {
  let rows = loaded.get(topic)
  if (!rows) {
    rows = fetch(`${import.meta.env.BASE_URL}puzzles/${topic}.json`).then((res) => {
      if (!res.ok) throw new Error(`puzzles/${topic}.json: HTTP ${res.status}`)
      return res.json() as Promise<PuzzleRow[]>
    })
    loaded.set(topic, rows)
    rows.catch(() => loaded.delete(topic))
  }
  return rows
}

/** A random unsolved puzzle within 100 points of `strength`, widening by 50 until one is found. Null only if all are excluded. */
export function pickPuzzle(
  rows: PuzzleRow[],
  strength: number,
  exclude: Set<string>,
  random = Math.random,
): PuzzleRow | null {
  const open = rows.filter((r) => !exclude.has(r[0]))
  if (open.length === 0) return null
  for (let width = 100; ; width += 50) {
    const near = open.filter((r) => Math.abs(r[3] - strength) <= width)
    if (near.length > 0) return near[Math.floor(random() * near.length)]
  }
}

/** The level's topic with the fewest recent results, ties going to the lowest strength. */
function favoured(save: Save, topics: readonly Topic[]): Topic {
  const count = (t: Topic) => save.topics[t]?.recent.length ?? 0
  return [...topics].sort((a, b) => count(a) - count(b) || strengthOf(save, a) - strengthOf(save, b))[0]
}

/**
 * Chooses the next puzzle's topic. 70% from `level`'s topics; 30% from the 3 weakest topics of earlier levels.
 * A level with no topics means mixed review of all earlier levels. Only levels below `level` count as earlier.
 */
export function pickTopic(
  save: Save,
  level: number,
  levelTopics: Record<number, readonly Topic[]>,
  random = Math.random,
): Topic {
  const own = levelTopics[level] ?? []
  const earlier = [
    ...new Set(
      Object.entries(levelTopics)
        .filter(([l]) => Number(l) < level)
        .flatMap(([, topics]) => topics),
    ),
  ]
  if (own.length === 0) {
    if (earlier.length === 0) throw new Error(`no topics for level ${level} or earlier`)
    return earlier[Math.floor(random() * earlier.length)]
  }
  if (earlier.length === 0 || random() < 0.7) {
    // Half the time any of them, so that you can't tell the topic in advance.
    return random() < 0.5 ? favoured(save, own) : own[Math.floor(random() * own.length)]
  }
  const weakest = [...earlier].sort((a, b) => strengthOf(save, a) - strengthOf(save, b)).slice(0, 3)
  return weakest[Math.floor(random() * weakest.length)]
}
