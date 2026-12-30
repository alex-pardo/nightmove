import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { TOPICS, type PuzzleRow, type Topic } from './topics.ts'

const directory = resolve('public/puzzles')
const topics = Object.keys(TOPICS) as Topic[]

describe('puzzle data', () => {
  const ids = new Set<string>()

  for (const topic of topics) {
    it(`${topic} puzzles are legal and cover the required range`, () => {
      const path = resolve(directory, `${topic}.json`)
      const rows = JSON.parse(readFileSync(path, 'utf8')) as PuzzleRow[]
      expect(rows.length).toBeGreaterThanOrEqual(200)

      const [minimum, maximum] = TOPICS[topic]
      for (let start = minimum; start < maximum; start += 100) {
        expect(rows.filter(([, , , rating]) => rating >= start && rating < start + 100).length)
          .toBeGreaterThanOrEqual(10)
      }

      for (const [id, fen, moves, rating] of rows) {
        expect(ids.has(id), `duplicate puzzle id ${id}`).toBe(false)
        ids.add(id)
        expect(rating).toBeGreaterThanOrEqual(minimum - 100)
        expect(rating).toBeLessThanOrEqual(maximum + 100)
        const chess = new Chess(fen)
        for (const uci of moves.split(' ')) {
          expect(uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
          const result = chess.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            ...(uci.length === 5 ? { promotion: uci[4] } : {}),
          })
          expect(result, `illegal move ${uci} in puzzle ${id}`).not.toBeNull()
        }
        if (topic === 'mateIn1' || topic === 'mateIn2') expect(chess.isCheckmate(), id).toBe(true)
      }
    })
  }

  it('puzzle files have unique topics and stay under the size limit', () => {
    expect(readdirSync(directory).filter((file) => file.endsWith('.json')).sort())
      .toEqual(topics.map((topic) => `${topic}.json`).sort())
    const totalBytes = readdirSync(directory)
      .filter((file) => file.endsWith('.json'))
      .reduce((sum, file) => sum + statSync(resolve(directory, file)).size, 0)
    expect(totalBytes).toBeLessThan(1_000_000)
  })
})
