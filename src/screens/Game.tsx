import { Chess, type Move, type Square } from 'chess.js'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board } from '../chess/Board.tsx'
import { BOT_DEPTH, pickMove } from '../chess/bot.ts'
import { analyse, Cancelled, stopEngine } from '../chess/engine.ts'
import { levels } from '../lessons/index.ts'
import { finishGame } from '../next.ts'
import './game.css'

const MIN_BOT_DELAY_MS = 500

interface Ending {
  result: 'win' | 'loss' | 'draw'
  pgnResult: '1-0' | '0-1' | '1/2-1/2'
  text: string
}

function loadGame(pgn: string): Chess {
  const chess = new Chess()
  if (pgn) chess.loadPgn(pgn)
  return chess
}

function getEnding(chess: Chess, playerColor: 'w' | 'b'): Ending | null {
  if (chess.isCheckmate()) {
    const won = chess.turn() !== playerColor
    return {
      result: won ? 'win' : 'loss',
      pgnResult: chess.turn() === 'w' ? '0-1' : '1-0',
      text: won ? 'Checkmate. You won.' : 'Checkmate. You lost.',
    }
  }
  if (chess.isStalemate()) {
    return {
      result: 'draw',
      pgnResult: '1/2-1/2',
      text: 'Stalemate — no legal moves, but not in check: a draw.',
    }
  }
  if (chess.isThreefoldRepetition()) {
    return {
      result: 'draw',
      pgnResult: '1/2-1/2',
      text: 'Same position three times: a draw.',
    }
  }
  if (chess.isDrawByFiftyMoves()) {
    return {
      result: 'draw',
      pgnResult: '1/2-1/2',
      text: '50 moves without a capture or pawn move: a draw.',
    }
  }
  if (chess.isInsufficientMaterial()) {
    return {
      result: 'draw',
      pgnResult: '1/2-1/2',
      text: 'Not enough pieces left to checkmate: a draw.',
    }
  }
  if (chess.isDraw()) {
    return { result: 'draw', pgnResult: '1/2-1/2', text: 'Draw.' }
  }
  const header = chess.getHeaders().Result
  if (header === '1-0' || header === '0-1') {
    const won = (header === '1-0' && playerColor === 'w') || (header === '0-1' && playerColor === 'b')
    return {
      result: won ? 'win' : 'loss',
      pgnResult: header,
      text: won ? 'Opponent resigned.' : 'You resigned.',
    }
  }
  if (header === '1/2-1/2') {
    return { result: 'draw', pgnResult: '1/2-1/2', text: 'Draw.' }
  }
  return null
}

function formatMoves(moves: Move[]): string {
  if (moves.length === 0) return ''
  const parts: string[] = []
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i]!
    const num = Number(m.before.split(' ')[5])
    if (m.color === 'w') parts.push(`${num}. ${m.san}`)
    else if (i === 0) parts.push(`${num}... ${m.san}`)
    else parts.push(m.san)
  }
  return parts.join(' ')
}

export function Game({ save, update, onExit }: ScreenProps) {
  const current = save.current
  const [confirmResign, setConfirmResign] = useState(false)
  const [engineError, setEngineError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const movesRef = useRef<HTMLDivElement>(null)
  const doneRef = useRef(false)

  const game = current?.kind === 'game' ? current : null
  const chess = game ? loadGame(game.pgn) : null
  const ending = game && chess ? getEnding(chess, game.color) : null
  const isOver = ending !== null
  const fen = chess ? chess.fen() : ''
  const isBotTurn = Boolean(game && chess && !isOver && chess.turn() !== game.color)
  const currentPgn = game?.pgn ?? ''
  const strength = game?.strength ?? 0

  useEffect(() => () => stopEngine(), [])

  useEffect(() => {
    if (movesRef.current) {
      movesRef.current.scrollLeft = movesRef.current.scrollWidth
    }
  }, [currentPgn])

  useEffect(() => {
    if (!isBotTurn || engineError) return
    let active = true
    const pgnAtStart = currentPgn
    const startedAt = Date.now()
    let delayTimer: ReturnType<typeof setTimeout> | undefined

    analyse(fen, { depth: BOT_DEPTH })
      .then((moves) => {
        if (!active) return
        const uci = pickMove(moves, strength)
        const wait = Math.max(0, MIN_BOT_DELAY_MS - (Date.now() - startedAt))
        const apply = () => {
          if (!active) return
          update((s) => {
            if (!s.current || s.current.kind !== 'game' || s.current.pgn !== pgnAtStart) return
            const c = loadGame(s.current.pgn)
            if (getEnding(c, s.current.color) || c.turn() === s.current.color) return
            const from = uci.slice(0, 2) as Square
            const to = uci.slice(2, 4) as Square
            const promotion = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined
            if (!c.move({ from, to, promotion })) return
            s.current.pgn = c.pgn()
          })
        }
        if (wait === 0) apply()
        else delayTimer = setTimeout(apply, wait)
      })
      .catch((err) => {
        if (!active || err instanceof Cancelled) return
        setEngineError(err instanceof Error ? err.message : 'The chess engine failed.')
      })

    return () => {
      active = false
      clearTimeout(delayTimer)
    }
  }, [fen, isBotTurn, currentPgn, strength, retryCount, engineError])

  if (!game || !chess) return null

  const history = chess.history({ verbose: true })
  const last = history.at(-1)
  const lastMove: [Square, Square] | undefined = last ? [last.from, last.to] : undefined
  const isPlayerTurn = !isOver && chess.turn() === game.color
  const playerHasMoved = history.some((m) => m.color === game.color)
  const canTakeBack = !isOver && game.takebacksLeft > 0 && playerHasMoved

  const statusText = ending
    ? ending.text
    : engineError
      ? 'Could not get a move.'
      : `${chess.inCheck() ? 'Check. ' : ''}${isPlayerTurn ? 'Your move' : 'Thinking…'}`

  function handlePlayerMove(move: { from: Square; to: Square; promotion?: 'q' | 'r' | 'b' | 'n' }) {
    setConfirmResign(false)
    setEngineError(null)
    update((s) => {
      if (!s.current || s.current.kind !== 'game') return
      const c = loadGame(s.current.pgn)
      if (getEnding(c, s.current.color) || c.turn() !== s.current.color) return
      if (!c.move({ from: move.from, to: move.to, promotion: move.promotion })) return
      s.current.pgn = c.pgn()
    })
  }

  function handleTakeBack() {
    setConfirmResign(false)
    setEngineError(null)
    update((s) => {
      const cur = s.current
      if (!cur || cur.kind !== 'game' || cur.takebacksLeft <= 0) return
      const c = loadGame(cur.pgn)
      if (getEnding(c, cur.color)) return
      const hist = c.history({ verbose: true })
      if (!hist.some((m) => m.color === cur.color)) return
      if (c.turn() === cur.color) {
        c.undo()
        c.undo()
      } else {
        c.undo()
      }
      cur.pgn = c.pgn()
      cur.takebacksLeft -= 1
    })
  }

  function handleResignConfirm() {
    setConfirmResign(false)
    setEngineError(null)
    stopEngine()
    update((s) => {
      if (!s.current || s.current.kind !== 'game') return
      const c = loadGame(s.current.pgn)
      if (getEnding(c, s.current.color)) return
      c.setHeader('Result', s.current.color === 'w' ? '0-1' : '1-0')
      s.current.pgn = c.pgn()
    })
  }

  function handleDone() {
    if (doneRef.current) return
    doneRef.current = true
    update((s) => {
      if (!s.current || s.current.kind !== 'game') return
      const c = loadGame(s.current.pgn)
      const end = getEnding(c, s.current.color)
      if (!end) return
      c.setHeader('Result', end.pgnResult)
      const delta = end.result === 'win' ? 0.5 : end.result === 'loss' ? -0.5 : 0
      s.games.push({
        date: new Date().toISOString(),
        pgn: c.pgn(),
        result: end.result,
        strength: s.current.strength,
        mistakes: 0,
      })
      s.bot.strength = Math.min(10, Math.max(0, s.bot.strength + delta))
      s.bot.nextColor = s.bot.nextColor === 'w' ? 'b' : 'w'
      s.current = null
      finishGame(s, levels)
    })
    onExit()
  }

  const movesText = formatMoves(history)

  return (
    <main class="game">
      <Board
        fen={fen}
        orientation={game.color === 'w' ? 'white' : 'black'}
        locked={!isPlayerTurn}
        lastMove={lastMove}
        onMove={handlePlayerMove}
      />

      <div class="game-panel">
        <p class="game-status" role="status" aria-live="polite">
          {statusText}
        </p>

        <div class="game-moves" ref={movesRef} aria-label="Move list">
          {movesText || 'No moves yet'}
        </div>

        {engineError && !isOver && (
          <div class="game-error" role="alert">
            <p>{engineError}</p>
            <button
              type="button"
              onClick={() => {
                setEngineError(null)
                setRetryCount((n) => n + 1)
              }}
            >
              Try again
            </button>
          </div>
        )}

        {ending ? (
          <div class="game-result">
            <button type="button" class="primary" onClick={handleDone}>
              Done
            </button>
          </div>
        ) : confirmResign ? (
          <div class="game-confirm">
            <p class="game-confirm-text">Resign this game?</p>
            <div class="game-controls">
              <button type="button" class="primary" onClick={handleResignConfirm}>
                Yes, resign
              </button>
              <button type="button" onClick={() => setConfirmResign(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div class="game-controls">
            <button type="button" disabled={!canTakeBack} onClick={handleTakeBack}>
              Take back ({game.takebacksLeft})
            </button>
            <button type="button" onClick={() => setConfirmResign(true)}>
              Resign
            </button>
          </div>
        )}

        {!ending && (
          <div class="game-home-row">
            <button type="button" class="game-home" onClick={onExit}>
              Home
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
