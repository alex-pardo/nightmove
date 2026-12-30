import type { ScoredMove } from './engine.ts'

/** Search depth for the opponent's engine analysis. Also used by scripts/bot-check.ts. */
export const BOT_DEPTH = 6

const CP_CAP = 1500 // cp scores are squashed into (-CP_CAP, CP_CAP), so clearly winning moves still differ
const MATE_SCORE = 2000 // mates sit beyond every cp score, so being mated is always the worst line
const MATE_IN_ONE_FROM = 3 // from this strength up, a mate in one is always played
const MAX_LOSS: [number, number] = [700, 60] // largest allowed loss (cp) at strength 0 and at strength 10
const TEMPERATURE: [number, number] = [120, 5] // softmax temperature (cp) at strength 0 and at strength 10

/** Geometric interpolation from `from` (strength 0) to `to` (strength 10), in steps of 0.5. */
function interpolate([from, to]: [number, number], strength: number): number {
  const t = Math.min(10, Math.max(0, Math.round(strength * 2) / 2)) / 10
  return from * (to / from) ** t
}

/** Centipawns from the mover's view. A mate in N scores MATE_SCORE - N, so quicker mates rank higher. */
function value({ cp, mate }: ScoredMove): number {
  if (mate === null) return CP_CAP * Math.tanh(cp! / CP_CAP)
  return Math.sign(mate) * (MATE_SCORE - Math.abs(mate))
}

/** Picks a move from `moves` (sorted best first, from the mover's view) as a weaker or stronger player would. */
export function pickMove(moves: ScoredMove[], strength: number, random: () => number = Math.random): string {
  const mateInOne = moves.find((m) => m.mate === 1)
  if (strength >= MATE_IN_ONE_FROM && mateInOne) return mateInOne.uci
  const values = moves.map(value)
  const best = Math.max(...values)
  const maxLoss = interpolate(MAX_LOSS, strength)
  const temperature = interpolate(TEMPERATURE, strength)
  const weights = values.map((v) => (best - v > maxLoss ? 0 : Math.exp(-(best - v) / temperature)))
  let r = random() * weights.reduce((sum, w) => sum + w, 0)
  let pick = 0
  for (let i = 0; i < weights.length; i++) {
    if (weights[i]! === 0) continue
    pick = i
    r -= weights[i]!
    if (r < 0) break
  }
  return moves[pick]!.uci
}
