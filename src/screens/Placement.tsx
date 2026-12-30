import { Chess, type Square } from 'chess.js'
import { useEffect, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board } from '../chess/Board.tsx'
import { levels } from '../lessons/index.ts'
import { loadTopic, pickPuzzle } from '../puzzles/pick.ts'
import { estimateFrom, finishPlacement, levelFor, nextTopic, PLACEMENT_COUNT } from '../puzzles/placement.ts'
import { evaluatePuzzleMove, isOpponentTurn, isPuzzleFinished, positionAt } from '../puzzles/play.ts'
import { TOPIC_LABELS, type PuzzleRow, type Topic } from '../puzzles/topics.ts'
import './placement.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; row: PuzzleRow }

interface BoardSnapshot {
  fen: string
  orientation: 'white' | 'black'
  lastMove?: [Square, Square]
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function topicSummaries(answers: ScreenProps['save']['placement']['answers']): { topic: Topic; solved: number; total: number }[] {
  const map = new Map<Topic, { solved: number; total: number }>()
  for (const a of answers) {
    const entry = map.get(a.topic) ?? { solved: 0, total: 0 }
    entry.total += 1
    if (a.correct) entry.solved += 1
    map.set(a.topic, entry)
  }
  return [...map.entries()].map(([topic, counts]) => ({ topic, ...counts }))
}

export function Placement({ save, update, onExit }: ScreenProps) {
  const current = save.current?.kind === 'placement' ? save.current : null
  const answers = save.placement.answers
  const donePuzzles = answers.length >= PLACEMENT_COUNT

  const [started, setStarted] = useState(answers.length > 0 || Boolean(current?.puzzle))
  const [attempt, setAttempt] = useState(0)
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })
  const [transitionBoard, setTransitionBoard] = useState<BoardSnapshot | null>(null)
  const [offset, setOffset] = useState<-1 | 0 | 1>(0)

  const puzzleRef = current?.puzzle

  // Pick and store the next puzzle whenever placement is active and no puzzle is stored yet.
  useEffect(() => {
    if (!current || donePuzzles || puzzleRef || !started) return
    let cancelled = false
    setLoadState({ status: 'loading' })

    const topic = nextTopic(answers)
    const estimate = estimateFrom(answers)
    const exclude = new Set([...save.solved, ...answers.map((a) => a.id)])
    const waitMs = transitionBoard ? 350 : 0

    Promise.all([
      loadTopic(topic),
      new Promise<void>((resolve) => window.setTimeout(resolve, waitMs)),
    ])
      .then(([rows]) => {
        if (cancelled) return
        const row = pickPuzzle(rows, estimate, exclude)
        if (!row) {
          setLoadState({ status: 'error' })
          return
        }
        setTransitionBoard(null)
        update((s) => {
          if (s.current?.kind !== 'placement' || s.current.puzzle) return
          if (s.placement.answers.length !== answers.length) return
          s.current = { kind: 'placement', puzzle: { id: row[0], topic, moveIndex: 0 } }
        })
      })
      .catch(() => {
        if (!cancelled) setLoadState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [Boolean(current), donePuzzles, Boolean(puzzleRef), started, answers.length, attempt])

  // Load the stored puzzle's topic rows so a reload resumes the exact same puzzle and move.
  useEffect(() => {
    if (!puzzleRef || donePuzzles) return
    let cancelled = false
    setLoadState({ status: 'loading' })

    loadTopic(puzzleRef.topic)
      .then((rows) => {
        if (cancelled) return
        const row = rows.find((r) => r[0] === puzzleRef.id)
        if (!row) {
          update((s) => {
            if (s.current?.kind === 'placement' && s.current.puzzle?.id === puzzleRef.id) {
              s.current = { kind: 'placement' }
            }
          })
          return
        }
        setLoadState({ status: 'ready', row })
      })
      .catch(() => {
        if (!cancelled) setLoadState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [puzzleRef?.id, puzzleRef?.topic, donePuzzles, attempt])

  // Play the opponent's initial move and automatic replies.
  useEffect(() => {
    if (loadState.status !== 'ready' || !puzzleRef || donePuzzles) return
    const moves = loadState.row[2].split(' ')
    if (!isOpponentTurn(puzzleRef.moveIndex, moves.length)) return

    const delay = puzzleRef.moveIndex === 0 ? 600 : 400
    const puzzleId = puzzleRef.id
    const expectedIndex = puzzleRef.moveIndex
    const timer = window.setTimeout(() => {
      update((s) => {
        if (s.current?.kind !== 'placement' || !s.current.puzzle) return
        if (s.current.puzzle.id !== puzzleId || s.current.puzzle.moveIndex !== expectedIndex) return
        s.current.puzzle.moveIndex = expectedIndex + 1
      })
    }, delay)

    return () => window.clearTimeout(timer)
  }, [loadState, puzzleRef?.id, puzzleRef?.moveIndex, donePuzzles])

  if (!current) return null

  // Intro screen: only before any answer or puzzle is stored.
  if (answers.length === 0 && !puzzleRef && !started) {
    return (
      <main class="page placement placement-intro">
        <h1>Starting test</h1>
        <p>12 puzzles to find your starting point. If you don't know, say so: guessing makes the result worse.</p>
        <div class="placement-result-actions">
          <button type="button" class="primary" onClick={() => setStarted(true)}>Start</button>
          <button type="button" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  // Result screen: shown after all 12 puzzles and survives reload until Start is pressed.
  if (donePuzzles) {
    const estimate = estimateFrom(answers)
    const measuredId = levelFor(estimate, levels)
    const measuredIdx = Math.max(0, levels.findIndex((l) => l.id === measuredId))
    const minIdx = Math.max(0, measuredIdx - 1)
    const maxIdx = Math.min(levels.length - 1, measuredIdx + 1)
    const chosenIdx = Math.max(minIdx, Math.min(maxIdx, measuredIdx + offset))
    const chosenLevel = levels[chosenIdx]
    const downTarget = chosenIdx > minIdx ? levels[chosenIdx - 1] : levels[minIdx]
    const upTarget = chosenIdx < maxIdx ? levels[chosenIdx + 1] : levels[maxIdx]
    const summaries = topicSummaries(answers)

    function handleStart() {
      update((s) => {
        finishPlacement(s, levels, chosenLevel.id)
      })
      onExit()
    }

    return (
      <main class="page placement placement-result">
        <div aria-live="polite">
          <h1>You start at level {chosenLevel.id}: {chosenLevel.title}</h1>
        </div>

        <ul class="placement-summary">
          {summaries.map(({ topic, solved, total }) => (
            <li key={topic}>{capitalize(TOPIC_LABELS[topic])}: {solved} of {total}</li>
          ))}
        </ul>

        <div class="placement-adjust">
          {measuredIdx > 0 && (
            <button
              type="button"
              disabled={chosenIdx <= minIdx}
              onClick={() => setOffset((o) => Math.max(-1, o - 1) as -1 | 0 | 1)}
            >
              Down to level {downTarget.id}: {downTarget.title}
            </button>
          )}
          {measuredIdx < levels.length - 1 && (
            <button
              type="button"
              disabled={chosenIdx >= maxIdx}
              onClick={() => setOffset((o) => Math.min(1, o + 1) as -1 | 0 | 1)}
            >
              Up to level {upTarget.id}: {upTarget.title}
            </button>
          )}
        </div>

        <div class="placement-result-actions">
          <button type="button" class="primary" onClick={handleStart}>Start</button>
          <button type="button" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (loadState.status === 'error') {
    return (
      <main class="placement">
        <div class="placement-status">
          <p role="alert">Could not load this puzzle.</p>
        </div>
        <div class="placement-actions">
          <button type="button" class="primary" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          <button type="button" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  // Neutral "Next puzzle" transition between puzzles.
  if (!puzzleRef && transitionBoard) {
    return (
      <main class="placement">
        <header class="placement-header">
          <p class="placement-progress">Puzzle {answers.length} of {PLACEMENT_COUNT}</p>
          <p class="placement-turn muted">{'\u00a0'}</p>
        </header>
        <Board
          fen={transitionBoard.fen}
          orientation={transitionBoard.orientation}
          locked={true}
          lastMove={transitionBoard.lastMove}
        />
        <div class="placement-feedback" aria-live="polite">
          <p>Next puzzle</p>
        </div>
        <div class="placement-actions">
          <button type="button" disabled>I don't know</button>
          <button type="button" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (!puzzleRef || loadState.status === 'loading') {
    return (
      <main class="placement">
        <div class="placement-status" aria-live="polite">
          <p role="status">Loading puzzle…</p>
        </div>
        <div class="placement-actions">
          <button type="button" onClick={onExit}>Home</button>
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

  function recordAnswer(correct: boolean, snapshot: BoardSnapshot) {
    if (!puzzleRef) return
    const nextCount = answers.length + 1
    if (nextCount < PLACEMENT_COUNT) {
      setTransitionBoard(snapshot)
    }
    const id = row[0]
    const topic = puzzleRef.topic
    const rating = row[3]
    update((s) => {
      if (s.current?.kind !== 'placement' || !s.current.puzzle) return
      if (s.current.puzzle.id !== id) return
      s.placement.answers.push({ id, topic, rating, correct })
      s.placement.estimate = estimateFrom(s.placement.answers)
      s.current = { kind: 'placement' }
    })
  }

  function applyMove(uci: string) {
    if (!puzzleRef || !canPlay) return
    const decision = evaluatePuzzleMove(pos.fen, moves, puzzleRef.moveIndex, uci)
    if (decision.kind === 'wrong') {
      recordAnswer(false, { fen: pos.fen, orientation: playerColor, lastMove: pos.lastMove })
      return
    }
    if (decision.kind === 'mate' || decision.final) {
      recordAnswer(true, { fen: decision.fen, orientation: playerColor, lastMove: decision.lastMove })
      return
    }
    update((s) => {
      if (s.current?.kind === 'placement' && s.current.puzzle) {
        s.current.puzzle.moveIndex = decision.nextMoveIndex
      }
    })
  }

  function handleDontKnow() {
    if (!puzzleRef || !canPlay) return
    recordAnswer(false, { fen: pos.fen, orientation: playerColor, lastMove: pos.lastMove })
  }

  return (
    <main class="placement">
      <header class="placement-header">
        <p class="placement-progress">Puzzle {answers.length + 1} of {PLACEMENT_COUNT}</p>
        <p class="placement-turn muted">{playerLabel} to move</p>
      </header>

      <Board
        fen={pos.fen}
        orientation={playerColor}
        locked={!canPlay}
        lastMove={pos.lastMove}
        onMove={(m) => applyMove(m.uci)}
      />

      <div class="placement-feedback" aria-live="polite" />

      <div class="placement-actions">
        <button type="button" disabled={!canPlay} onClick={handleDontKnow}>I don't know</button>
        <button type="button" onClick={onExit}>Home</button>
      </div>
    </main>
  )
}
