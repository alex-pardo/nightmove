// Needs the zstd command (brew install zstd): Node's own decoder stops at this file's extra frames.
import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, stat, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { TOPICS, type PuzzleRow, type Topic } from '../src/puzzles/topics.ts'

const source = '.cache/lichess_db_puzzle.csv.zst'
const temporary = `${source}.part`
const outputDirectory = 'public/puzzles'
const target = 300
const candidatesPerBand = 2000

type Candidate = {
  id: string
  fen: string
  moves: string
  rating: number
  plays: number
}

type TopicCandidates = {
  count: number
  bands: Map<number, Candidate[]>
}

function compareId(a: Candidate, b: Candidate): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function trimCandidates(candidates: Candidate[]): void {
  if (candidates.length <= candidatesPerBand * 2) return
  candidates.sort((a, b) => b.plays - a.plays || compareId(a, b))
  candidates.length = candidatesPerBand
}

async function ensureDataset(): Promise<void> {
  try {
    await stat(source)
    return
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  await mkdir('.cache', { recursive: true })
  const response = await fetch('https://database.lichess.org/lichess_db_puzzle.csv.zst')
  if (!response.ok || !response.body) {
    throw new Error(`Dataset download failed: ${response.status} ${response.statusText}`)
  }
  await pipeline(Readable.from(response.body), createWriteStream(temporary))
  await rename(temporary, source)
}

await ensureDataset()
await mkdir(outputDirectory, { recursive: true })

const candidates = new Map<Topic, TopicCandidates>(
  (Object.keys(TOPICS) as Topic[]).map((topic) => [topic, { count: 0, bands: new Map() }]),
)

const zstd = spawn('zstd', ['-dcq', source], { stdio: ['ignore', 'pipe', 'inherit'] })
const finished = new Promise<number | null>((resolve, reject) => zstd.on('error', reject).on('close', resolve))

let firstLine = true
for await (const line of createInterface({
  input: zstd.stdout,
  crlfDelay: Infinity,
})) {
  if (firstLine) {
    firstLine = false
    continue
  }
  const fields = line.split(',')
  if (fields.length < 9) continue
  const [id, fen, moves, ratingText, deviationText, popularityText, playsText, themesText] = fields
  const rating = Number(ratingText)
  const deviation = Number(deviationText)
  const popularity = Number(popularityText)
  const plays = Number(playsText)
  if (!Number.isFinite(rating) || !Number.isFinite(deviation) || !Number.isFinite(popularity)
    || !Number.isFinite(plays) || popularity < 85 || plays < 500 || deviation > 90) continue

  const themes = new Set(themesText.split(' '))
  for (const [topic, range] of Object.entries(TOPICS) as [Topic, readonly [number, number]][]) {
    const [minimum, maximum] = range
    if (!themes.has(topic) || rating < minimum - 100 || rating > maximum + 100) continue
    const entry = candidates.get(topic)!
    entry.count++
    const band = Math.floor((rating - minimum) / 50)
    const bucket = entry.bands.get(band) ?? []
    bucket.push({ id, fen, moves, rating, plays })
    trimCandidates(bucket)
    entry.bands.set(band, bucket)
  }
}

if ((await finished) !== 0) throw new Error('The puzzle download could not be unpacked')

const used = new Set<string>()
const rowsByTopic = new Map<Topic, PuzzleRow[]>()
const orderedTopics = [...candidates.entries()]
  .sort(([topicA, a], [topicB, b]) => a.count - b.count || (topicA < topicB ? -1 : topicA > topicB ? 1 : 0))

for (const [topic, entry] of orderedTopics) {
  const [minimum, maximum] = TOPICS[topic]
  const numberOfBands = (maximum - minimum) / 50
  const baseQuota = Math.floor(target / numberOfBands)
  const remainder = target % numberOfBands
  const selected: Candidate[] = []
  const selectedIds = new Set<string>()

  const takeFromBand = (band: number, quota: number) => {
    const options = entry.bands.get(band) ?? []
    options.sort((a, b) => b.plays - a.plays || compareId(a, b))
    for (const candidate of options) {
      if (selected.length >= target || quota <= 0) break
      if (used.has(candidate.id) || selectedIds.has(candidate.id)) continue
      selected.push(candidate)
      selectedIds.add(candidate.id)
      used.add(candidate.id)
      quota--
    }
  }

  for (let band = 0; band < numberOfBands; band++) {
    takeFromBand(band, baseQuota + (band < remainder ? 1 : 0))
  }

  const otherBands = [...entry.bands.keys()]
    .filter((band) => band < 0 || band >= numberOfBands)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)
  const remainingBands = [...entry.bands.keys()]
    .filter((band) => band >= 0 && band < numberOfBands)
    .sort((a, b) => a - b)
  for (const band of [...remainingBands, ...otherBands]) {
    takeFromBand(band, target - selected.length)
  }

  selected.sort((a, b) => a.rating - b.rating || compareId(a, b))
  rowsByTopic.set(topic, selected.map(({ id, fen, moves, rating }) => [id, fen, moves, rating]))
}

const report: { topic: string; count: number; lowest: number | string; highest: number | string; bytes: number }[] = []
for (const topic of Object.keys(TOPICS) as Topic[]) {
  const rows = rowsByTopic.get(topic) ?? []
  const path = `${outputDirectory}/${topic}.json`
  const contents = `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`
  await writeFile(path, contents)
  const bytes = Buffer.byteLength(contents)
  report.push({
    topic,
    count: rows.length,
    lowest: rows[0]?.[3] ?? '-',
    highest: rows.at(-1)?.[3] ?? '-',
    bytes,
  })
}

console.table(report)
const shortTopics = report.filter(({ count }) => count < 200)
if (shortTopics.length) {
  throw new Error(`Fewer than 200 puzzles for: ${shortTopics.map(({ topic, count }) => `${topic} (${count})`).join(', ')}`)
}
