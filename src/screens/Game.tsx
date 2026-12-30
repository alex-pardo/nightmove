import { Chess, type Move, type Square } from 'chess.js'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board } from '../chess/Board.tsx'
import { BOT_DEPTH, pickMove } from '../chess/bot.ts'
import { analyse, Cancelled, stopEngine } from '../chess/engine.ts'
import { moveInWords, NAME } from '../chess/explain.ts'
import { levels } from '../lessons/index.ts'
import { finishGame, newGame } from '../next.ts'
import type { Save } from '../save.ts'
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

type Turn = { n: number; w?: Move; b?: Move }

function toTurns(moves: Move[]): Turn[] {
  const turns: Turn[] = []
  for (const m of moves) {
    if (m.color === 'w' || turns.length === 0) turns.push({ n: Number(m.before.split(' ')[5]) })
    turns.at(-1)![m.color] = m
  }
  return turns
}

const ICONS = {
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3',
  flip: 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
  plus: 'M12 5v14M5 12h14',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
}

function Tool({ icon, label, onClick, disabled }: { icon: keyof typeof ICONS; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
      {label}
    </button>
  )
}

const POINTS = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

const pointsOf = (chess: Chess, color: 'w' | 'b') =>
  chess.board().flat().reduce((sum, p) => sum + (p?.color === color ? POINTS[p.type] : 0), 0)

/** The pieces `by` has captured, biggest first, and how many points ahead they are. */
function Taken({ moves, by, lead }: { moves: Move[]; by: 'w' | 'b'; lead: number }) {
  const types = moves.flatMap((m) => (m.color === by && m.captured ? [m.captured] : []))
  types.sort((a, b) => POINTS[b] - POINTS[a])
  if (types.length === 0 && lead <= 0) return null
  return (
    <span class="game-taken">
      {types.length > 0 && (
        <>
          <span class="sr-only">Captured: {types.map((t) => NAME[t]).join(', ')}.</span>
          <span class="cg-wrap" aria-hidden="true">
            {types.map((t) => h('piece', { class: `${by === 'w' ? 'black' : 'white'} ${NAME[t]}` }))}
          </span>
        </>
      )}
      {lead > 0 && <span>+{lead}</span>}
    </span>
  )
}

export function Game({ save, update, onExit, onSettings }: ScreenProps & { onSettings: () => void }) {
  const current = save.current
  const [confirmResign, setConfirmResign] = useState(false)
  const [engineError, setEngineError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const doneRef = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const movesRef = useRef<HTMLDivElement>(null)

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

  // Keeps the newest move in view, also after the phone is turned or the font arrives.
  useEffect(() => {
    const el = movesRef.current
    if (!el) return
    const watch = new ResizeObserver(() => el.scrollTo(el.scrollWidth, el.scrollHeight))
    watch.observe(el)
    if (el.firstElementChild) watch.observe(el.firstElementChild)
    return () => watch.disconnect()
  }, [currentPgn])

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

  function askResign() {
    setConfirmResign(true)
    requestAnimationFrame(() => barRef.current?.querySelector<HTMLElement>('button:last-child')?.focus())
  }

  function resign(s: Save) {
    if (s.current?.kind !== 'game') return
    const c = loadGame(s.current.pgn)
    if (getEnding(c, s.current.color)) return
    c.setHeader('Result', s.current.color === 'w' ? '0-1' : '1-0')
    s.current.pgn = c.pgn()
  }

  function handleResignConfirm() {
    setConfirmResign(false)
    setEngineError(null)
    stopEngine()
    update(resign)
    headingRef.current?.focus()
  }

  /** Files a finished game under past games. False when there is none, so a double tap counts it once. */
  function record(s: Save): boolean {
    if (s.current?.kind !== 'game') return false
    const c = loadGame(s.current.pgn)
    const end = getEnding(c, s.current.color)
    if (!end) return false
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
    return true
  }

  function handleDone() {
    if (doneRef.current) return
    doneRef.current = true
    update(record)
    onExit()
  }

  function handleNewGame() {
    setConfirmResign(false)
    setEngineError(null)
    setFlipped(false)
    stopEngine()
    update((s) => {
      resign(s)
      if (record(s)) s.current = newGame(s)
    })
    headingRef.current?.focus()
  }

  const me = game.color
  const them = me === 'w' ? 'b' : 'w'
  const lead = pointsOf(chess, me) - pointsOf(chess, them)
  const lastWords = last && moveInWords(last.before, last.from + last.to + (last.promotion ?? ''))
  const lastText = last && lastWords
    ? `${last.color === me ? 'You' : 'The computer'} ${lastWords.startsWith('castle') ? lastWords.replace('castle', 'castled') : `played ${lastWords}`}`.replace(` (${last.san})`, '')
    : 'No moves yet.'

  return (
    <main class="game">
      <h1 class="sr-only" tabIndex={-1} ref={headingRef}>Game</h1>
      <div class="game-top">
        <p>Computer <small>Strength {game.strength}</small></p>
        <Taken moves={history} by={them} lead={-lead} />
      </div>

      <Board
        fen={fen}
        orientation={(me === 'w') !== flipped ? 'white' : 'black'}
        player={me === 'w' ? 'white' : 'black'}
        locked={!isPlayerTurn}
        lastMove={lastMove}
        onMove={handlePlayerMove}
      />

      <div class="game-line">
        <p class={`game-status${ending ? ' game-over' : isPlayerTurn ? ' game-mine' : ''}`} role="status" aria-live="polite">{statusText}</p>
        {!ending && <Taken moves={history} by={me} lead={lead} />}
        {engineError && !isOver ? (
          <div class="game-last" role="alert">
            <span>{engineError}</span>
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
        ) : !ending && (
          <p class="game-last">
            <span>{confirmResign ? 'Resign this game?' : lastText}</span>
            {!confirmResign && last && <b>{last.san}</b>}
          </p>
        )}
      </div>

      <div class="game-moves" role="group" tabIndex={0} aria-label="Move list" ref={movesRef}>
        {history.length === 0 ? <p>No moves yet</p> : (
          <ol>
            {toTurns(history).map((t, i) => (
              <li key={t.n}>
                {i > 0 && ' '}<span>{t.n}.</span>
                {(['w', 'b'] as const).map((c) => {
                  const m = t[c]
                  // An empty first cell means the game was set up with Black to move.
                  return m ? <b key={c} class={m === last ? 'now' : ''}>{` ${m.san}`}</b> : c === 'w' && <b key={c}> …</b>
                })}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div class="game-actions" ref={barRef}>
        {ending ? (
          <>
            <button type="button" class="wide" onClick={handleNewGame}>New game</button>
            <button type="button" class="wide primary" onClick={handleDone}>Done</button>
          </>
        ) : confirmResign ? (
          <>
            <button type="button" class="wide danger" onClick={handleNewGame}>Resign and start new</button>
            <button type="button" class="wide danger" onClick={handleResignConfirm}>Resign</button>
            {/* Last and wide, so a double tap on New game lands here. */}
            <button type="button" class="wide" onClick={() => setConfirmResign(false)}>Cancel</button>
          </>
        ) : (
          <>
            <Tool icon="home" label="Home" onClick={onExit} />
            <Tool icon="undo" label={`Undo (${game.takebacksLeft})`} disabled={!canTakeBack} onClick={handleTakeBack} />
            <Tool icon="flip" label="Flip" onClick={() => setFlipped(!flipped)} />
            <Tool icon="plus" label="New game" onClick={askResign} />
            <Tool icon="settings" label="Settings" onClick={onSettings} />
          </>
        )}
      </div>
    </main>
  )
}
