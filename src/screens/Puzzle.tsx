import { Chess, type Square } from 'chess.js'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board, type BoardProps } from '../chess/Board.tsx'
import { analyse } from '../chess/engine.ts'
import { explain, NAME, type Explanation } from '../chess/explain.ts'
import { levels } from '../lessons/index.ts'
import { finishPuzzle } from '../next.ts'
import { loadTopic } from '../puzzles/pick.ts'
import { today } from '../puzzles/rating.ts'
import { evaluatePuzzleMove, isOpponentTurn, isPuzzleFinished, playUci, positionAt } from '../puzzles/play.ts'
import { TOPIC_LABELS, type PuzzleRow } from '../puzzles/topics.ts'
import './puzzle.css'

function endMessage(hinted: boolean, missed: boolean): string {
  if (missed) return 'Finished. This one will come back later.'
  if (hinted) return '✓ Solved with a hint'
  return '✓ Solved'
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'missing' }
  | { status: 'ready'; row: PuzzleRow }

/** A wrong move stays on the board with its explanation until "Try again". */
type WrongMove = {
  text: string
  fen: string
  lastMove: [Square, Square]
  arrows?: Explanation['arrows']
}

export function Puzzle({ save, update, onExit }: ScreenProps) {
  const current = save.current?.kind === 'puzzle' ? save.current : null
  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [wrong, setWrong] = useState<WrongMove | null>(null)
  const [hintFrom, setHintFrom] = useState<Square | null>(null)
  const [altEnd, setAltEnd] = useState<{ fen: string; lastMove: [Square, Square] } | null>(null)

  useEffect(() => {
    if (!current) return
    let cancelled = false
    setLoadState({ status: 'loading' })
    setWrong(null)
    setHintFrom(null)
    setAltEnd(null)

    loadTopic(current.topic)
      .then((rows) => {
        if (cancelled) return
        const row = rows.find((r) => r[0] === current.id)
        if (!row) {
          setLoadState({ status: 'missing' })
          update((s) => {
            if (s.current?.kind === 'puzzle' && s.current.id === current.id) s.current = null
            s.comeBack = s.comeBack.filter((c) => c.id !== current.id)
          })
          onExit()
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
  }, [current?.id, current?.topic, attempt])

  useEffect(() => {
    setWrong(null)
    setHintFrom(null)
  }, [current?.id, current?.moveIndex])

  useEffect(() => {
    if (loadState.status !== 'ready' || !current) return
    const moves = loadState.row[2].split(' ')
    if (!isOpponentTurn(current.moveIndex, moves.length)) return

    const delay = current.moveIndex === 0 ? 600 : 400
    const puzzleId = current.id
    const expectedIndex = current.moveIndex
    const timer = window.setTimeout(() => {
      update((s) => {
        if (s.current?.kind !== 'puzzle') return
        if (s.current.id !== puzzleId || s.current.moveIndex !== expectedIndex) return
        s.current.moveIndex = expectedIndex + 1
      })
    }, delay)

    return () => window.clearTimeout(timer)
  }, [loadState, current?.id, current?.moveIndex])

  // A pressed button can disappear or be switched off. Then the first one that works takes over the focus.
  const actionsRef = useRef<HTMLDivElement>(null)
  const actionsHadFocus = useRef(false)
  useEffect(() => {
    const active = document.activeElement as HTMLButtonElement | null
    if (!actionsHadFocus.current || (active && active !== document.body && !active.disabled)) return
    actionsRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [current?.moveIndex, wrong])

  if (!current) return null

  if (loadState.status === 'loading' || loadState.status === 'missing') {
    return (
      <main class="puzzle">
        <div class="puzzle-status">
          <p role="status">Loading puzzle…</p>
        </div>
        <div class="puzzle-actions">
          <button type="button" class="puzzle-home" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  if (loadState.status === 'error') {
    return (
      <main class="puzzle">
        <div class="puzzle-status">
          <p role="alert">Could not load this puzzle.</p>
        </div>
        <div class="puzzle-actions">
          <button type="button" class="primary" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          <button type="button" class="puzzle-home" onClick={onExit}>Home</button>
        </div>
      </main>
    )
  }

  const row = loadState.row
  const startFen = row[1]
  const moves = row[2].split(' ')
  const playerColor: 'white' | 'black' = new Chess(startFen).turn() === 'w' ? 'black' : 'white'
  const playerLabel = playerColor === 'white' ? 'White' : 'Black'
  const finished = isPuzzleFinished(current.moveIndex, moves.length)
  const opponentTurn = isOpponentTurn(current.moveIndex, moves.length)
  const canPlay = !finished && !opponentTurn && !wrong

  const pos = positionAt(startFen, moves, current.moveIndex)
  const shown = wrong ?? (finished && altEnd ? altEnd : pos)
  const displayFen = shown.fen
  const displayLastMove = shown.lastMove

  const hintPiece = hintFrom && new Chess(displayFen).get(hintFrom)
  const arrows: BoardProps['arrows'] = wrong ? wrong.arrows : hintFrom ? [{ from: hintFrom, color: 'yellow' }] : undefined

  async function showWrong(fen: string, uci: string) {
    const mine = playUci(fen, uci)!
    const shown: WrongMove = { text: '', fen: mine.fen, lastMove: mine.lastMove }
    setWrong(shown)
    let next: WrongMove
    try {
      const after = await analyse(mine.fen, { depth: 10, lines: 1 })
      // Without the player's own options, so that the text can't give the right move away.
      const { text, arrows } = explain(fen, uci, [], after)
      const reply = after[0] && playUci(mine.fen, after[0].uci)
      next = { text, arrows, fen: reply?.fen ?? mine.fen, lastMove: reply?.lastMove ?? mine.lastMove }
    } catch {
      next = { ...shown, text: 'There is a better move.' }
    }
    // Only if this move is still the one on the board.
    setWrong((now) => (now === shown ? next : now))
  }

  function applyMove(uci: string, viaShowMe: boolean) {
    if (!current || !canPlay) return
    const decision = evaluatePuzzleMove(displayFen, moves, current.moveIndex, uci)
    if (decision.kind === 'wrong') {
      showWrong(displayFen, uci)
      update((s) => {
        if (s.current?.kind === 'puzzle') s.current.missed = true
      })
      return
    }

    setWrong(null)
    setHintFrom(null)
    if (decision.kind === 'mate' && uci !== moves[current.moveIndex]) {
      setAltEnd({ fen: decision.fen, lastMove: decision.lastMove })
    }
    update((s) => {
      if (s.current?.kind !== 'puzzle') return
      if (viaShowMe) s.current.missed = true
      s.current.moveIndex = decision.nextMoveIndex
    })
  }

  function handleHint() {
    if (!current || !canPlay) return
    const expected = moves[current.moveIndex]
    if (!expected) return
    setWrong(null)
    setHintFrom(expected.slice(0, 2) as Square)
    update((s) => {
      if (s.current?.kind === 'puzzle') s.current.hinted = true
    })
  }

  function handleShowMe() {
    if (!current || !canPlay) return
    const expected = moves[current.moveIndex]
    if (!expected) return
    applyMove(expected, true)
  }

  function handleDone() {
    update((s) => {
      if (s.current?.kind !== 'puzzle') return
      const outcome = s.current.missed ? 'missed' : s.current.hinted ? 'hinted' : 'solved'
      finishPuzzle(s, levels, { id: row[0], topic: s.current.topic, rating: row[3] }, outcome, today())
      s.current = null
    })
    onExit()
  }

  return (
    <main class="puzzle">
      <header class="puzzle-header">
        <p class="puzzle-turn">{finished ? 'Puzzle complete' : `${playerLabel} to move`}</p>
        <p class="puzzle-prompt muted">{finished ? '\u00a0' : 'Find the best move'}</p>
      </header>

      <Board
        fen={displayFen}
        orientation={playerColor}
        locked={!canPlay}
        lastMove={displayLastMove}
        arrows={arrows}
        onMove={(m) => applyMove(m.uci, false)}
      />

      {/* Reserved height prevents layout jumps when feedback or end summary appears. */}
      <div class="puzzle-feedback" aria-live="polite">
        {finished ? (
          <>
            <p class={current.missed ? 'puzzle-result' : 'puzzle-result puzzle-ok'}>
              {endMessage(current.hinted, current.missed)}
            </p>
            <p class="puzzle-topic muted">Topic: {TOPIC_LABELS[current.topic]}</p>
          </>
        ) : wrong ? (
          <p class="puzzle-wrong">✗ Not this one. {wrong.text}</p>
        ) : hintPiece ? (
          <p class="puzzle-result">Look at your {NAME[hintPiece.type]} on {hintFrom}.</p>
        ) : null}
      </div>

      <div
        class="puzzle-actions"
        ref={actionsRef}
        onFocusIn={() => void (actionsHadFocus.current = true)}
        onFocusOut={(e) => e.relatedTarget && (actionsHadFocus.current = false)}
      >
        {finished ? (
          <button type="button" class="primary puzzle-grow" onClick={handleDone}>Done</button>
        ) : wrong ? (
          <button type="button" class="primary puzzle-grow" onClick={() => setWrong(null)}>Try again</button>
        ) : (
          <>
            <button type="button" class="puzzle-grow" disabled={!canPlay} onClick={handleHint}>Hint</button>
            <button type="button" class="puzzle-grow" disabled={!canPlay} onClick={handleShowMe}>Show me</button>
          </>
        )}
        <button type="button" class="puzzle-home" onClick={onExit}>Home</button>
      </div>
    </main>
  )
}
