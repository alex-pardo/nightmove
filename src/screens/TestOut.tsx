import { Chess, type Square } from 'chess.js'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board } from '../chess/Board.tsx'
import { levels } from '../lessons/index.ts'
import type { Level } from '../lessons/types.ts'
import { finishTestOut } from '../next.ts'
import { loadTopic, pickPuzzle } from '../puzzles/pick.ts'
import { evaluatePuzzleMove, isOpponentTurn, isPuzzleFinished, playUci, positionAt } from '../puzzles/play.ts'
import { recordPuzzle, today } from '../puzzles/rating.ts'
import type { PuzzleRow, Topic } from '../puzzles/topics.ts'
import './path.css'

const TESTOUT_COUNT = 5
const PASS_COUNT = 4

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; row: PuzzleRow }

interface Answered {
  correct: boolean
  index: number
  fen: string
  orientation: 'white' | 'black'
  lastMove?: [Square, Square]
}

async function chooseTestOutPuzzle(
  level: Level,
  index: number,
  solved: readonly string[],
  seen: ReadonlySet<string>,
): Promise<{ id: string; topic: Topic }> {
  const [low, high] = level.difficulty
  const mid = (low + high) / 2
  const solvedSet = new Set(solved)
  const exclude = new Set([...solved, ...seen])
  const topics = level.topics.map((_, i) => level.topics[(index + i) % level.topics.length])
  const loaded = new Map<Topic, PuzzleRow[]>()

  for (const topic of topics) {
    const rows = await loadTopic(topic)
    loaded.set(topic, rows)
    const inRange = rows.filter((r) => !exclude.has(r[0]) && r[3] >= low && r[3] <= high)
    if (inRange.length > 0) {
      const row = inRange[Math.floor(Math.random() * inRange.length)]
      return { id: row[0], topic }
    }
  }

  for (const [topic, rows] of loaded) {
    const inRange = rows.filter((r) => !solvedSet.has(r[0]) && r[3] >= low && r[3] <= high)
    if (inRange.length > 0) {
      const row = inRange[Math.floor(Math.random() * inRange.length)]
      return { id: row[0], topic }
    }
  }

  for (const ex of [solvedSet, new Set<string>()]) {
    for (const [topic, rows] of loaded) {
      const row = pickPuzzle(rows, mid, ex)
      if (row) return { id: row[0], topic }
    }
  }

  throw new Error('no puzzles')
}

export function TestOut({ save, update, onExit }: ScreenProps) {
  const current = save.current?.kind === 'testout' ? save.current : null
  const level = current ? levels.find((l) => l.id === current.level) : undefined
  const results = current?.results ?? []
  const puzzleRef = current?.puzzle
  const done = results.length >= TESTOUT_COUNT

  const [attempt, setAttempt] = useState(0)
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })
  const [answered, setAnswered] = useState<Answered | null>(null)
  const seenRef = useRef(new Set<string>())

  useEffect(() => {
    if (current && !level) {
      update((s) => void (s.current = null))
      onExit()
    }
  }, [Boolean(current), Boolean(level)])

  // Pick and store the next puzzle at once so a reload keeps the same one.
  useEffect(() => {
    if (!current || !level || done || puzzleRef || answered) return
    let cancelled = false
    setLoadState({ status: 'loading' })

    chooseTestOutPuzzle(level, results.length, save.solved, seenRef.current)
      .then((chosen) => {
        if (cancelled) return
        seenRef.current.add(chosen.id)
        update((s) => {
          if (s.current?.kind !== 'testout' || s.current.puzzle) return
          if (s.current.results.length !== results.length) return
          s.current = { ...s.current, puzzle: { id: chosen.id, topic: chosen.topic, moveIndex: 0 } }
        })
      })
      .catch(() => {
        if (!cancelled) setLoadState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [Boolean(current), level?.id, done, Boolean(puzzleRef), Boolean(answered), results.length, attempt])

  // Load the stored puzzle's topic rows so a reload resumes at the exact move.
  useEffect(() => {
    if (!puzzleRef || done || answered) return
    let cancelled = false
    setLoadState({ status: 'loading' })

    loadTopic(puzzleRef.topic)
      .then((rows) => {
        if (cancelled) return
        const row = rows.find((r) => r[0] === puzzleRef.id)
        if (!row) {
          update((s) => {
            if (s.current?.kind === 'testout' && s.current.puzzle?.id === puzzleRef.id) {
              s.current = { ...s.current, puzzle: undefined }
            }
          })
          return
        }
        seenRef.current.add(puzzleRef.id)
        setLoadState({ status: 'ready', row })
      })
      .catch(() => {
        if (!cancelled) setLoadState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [puzzleRef?.id, puzzleRef?.topic, done, Boolean(answered), attempt])

  // Play the opponent's initial move and automatic replies.
  useEffect(() => {
    if (loadState.status !== 'ready' || !puzzleRef || done || answered) return
    const moves = loadState.row[2].split(' ')
    if (!isOpponentTurn(puzzleRef.moveIndex, moves.length)) return

    const delay = puzzleRef.moveIndex === 0 ? 600 : 400
    const puzzleId = puzzleRef.id
    const expectedIndex = puzzleRef.moveIndex
    const timer = window.setTimeout(() => {
      update((s) => {
        if (s.current?.kind !== 'testout' || !s.current.puzzle) return
        if (s.current.puzzle.id !== puzzleId || s.current.puzzle.moveIndex !== expectedIndex) return
        s.current.puzzle.moveIndex = expectedIndex + 1
      })
    }, delay)

    return () => window.clearTimeout(timer)
  }, [loadState, puzzleRef?.id, puzzleRef?.moveIndex, done, Boolean(answered)])

  if (!current || !level) return null

  if (answered) {
    return (
      <main class="testout">
        <header class="testout-header">
          <p class="testout-progress">Puzzle {answered.index + 1} of {TESTOUT_COUNT}</p>
          <p class="testout-turn muted">Level {level.id}: {level.title}</p>
        </header>

        <Board
          fen={answered.fen}
          orientation={answered.orientation}
          locked={true}
          lastMove={answered.lastMove}
        />

        <div class="testout-feedback" aria-live="polite">
          <p class={answered.correct ? 'testout-ok' : 'testout-wrong'}>
            {answered.correct ? '✓ Right' : '✗ Wrong'}
          </p>
        </div>

        <div class="testout-actions">
          <button type="button" class="primary testout-grow" onClick={() => setAnswered(null)}>Next</button>
          <button type="button" class="testout-home" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (done) {
    const rightCount = results.filter(Boolean).length
    const passed = rightCount >= PASS_COUNT

    function handleDone() {
      update((s) => {
        if (passed) finishTestOut(s, levels)
        else s.current = null
      })
      onExit()
    }

    return (
      <main class="page testout testout-result">
        <div aria-live="polite">
          {passed ? (
            <>
              <h1>Level skipped</h1>
              <p>{rightCount} of {TESTOUT_COUNT} right. Level {level.id}: {level.title}.</p>
            </>
          ) : (
            <h1>{rightCount} of {TESTOUT_COUNT}. This level is worth doing.</h1>
          )}
        </div>
        <div class="testout-result-actions">
          <button type="button" class="primary" onClick={handleDone}>Done</button>
          <button type="button" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (loadState.status === 'error') {
    return (
      <main class="testout">
        <div class="testout-status" aria-live="polite">
          <p role="alert">Could not load this puzzle.</p>
        </div>
        <div class="testout-actions">
          <button type="button" class="primary testout-grow" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          <button type="button" class="testout-home" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (!puzzleRef || loadState.status === 'loading') {
    return (
      <main class="testout">
        <div class="testout-status" aria-live="polite">
          <p role="status">Loading puzzle…</p>
        </div>
        <div class="testout-actions">
          <button type="button" class="testout-home" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  const row = loadState.row
  const startFen = row[1]
  const moves = row[2].split(' ')
  const playerColor: 'white' | 'black' = new Chess(startFen).turn() === 'w' ? 'black' : 'white'
  const playerLabel = playerColor === 'white' ? 'White' : 'Black'
  const finished = isPuzzleFinished(puzzleRef.moveIndex, moves.length)
  const opponentTurn = isOpponentTurn(puzzleRef.moveIndex, moves.length)
  const canPlay = !finished && !opponentTurn
  const pos = positionAt(startFen, moves, puzzleRef.moveIndex)

  function recordResult(correct: boolean, fen: string, lastMove?: [Square, Square]) {
    if (!puzzleRef) return
    const id = row[0]
    const topic = puzzleRef.topic
    const rating = row[3]
    setAnswered({ correct, index: results.length, fen, orientation: playerColor, lastMove })
    update((s) => {
      if (s.current?.kind !== 'testout' || !s.current.puzzle) return
      if (s.current.puzzle.id !== id) return
      recordPuzzle(s, { id, topic, rating }, correct ? 'solved' : 'missed', today())
      s.current.results.push(correct)
      s.current.puzzle = undefined
    })
  }

  function applyMove(uci: string) {
    if (!puzzleRef || !canPlay) return
    const decision = evaluatePuzzleMove(pos.fen, moves, puzzleRef.moveIndex, uci)
    if (decision.kind === 'wrong') {
      const played = playUci(pos.fen, uci)
      recordResult(false, played?.fen ?? pos.fen, played?.lastMove ?? pos.lastMove)
      return
    }
    if (decision.kind === 'mate' || decision.final) {
      recordResult(true, decision.fen, decision.lastMove)
      return
    }
    update((s) => {
      if (s.current?.kind === 'testout' && s.current.puzzle) {
        s.current.puzzle.moveIndex = decision.nextMoveIndex
      }
    })
  }

  function handleDontKnow() {
    if (!puzzleRef || !canPlay) return
    recordResult(false, pos.fen, pos.lastMove)
  }

  return (
    <main class="testout">
      <header class="testout-header">
        <p class="testout-progress">Puzzle {results.length + 1} of {TESTOUT_COUNT}</p>
        <p class="testout-turn muted">{playerLabel} to move</p>
      </header>

      <Board
        fen={pos.fen}
        orientation={playerColor}
        locked={!canPlay}
        lastMove={pos.lastMove}
        onMove={(m) => applyMove(m.uci)}
      />

      <div class="testout-feedback" aria-live="polite" />

      <div class="testout-actions">
        <button type="button" class="testout-grow" disabled={!canPlay} onClick={handleDontKnow}>I don't know</button>
        <button type="button" class="testout-home" onClick={onExit}>Home</button>
      </div>
    </main>
  )
}
