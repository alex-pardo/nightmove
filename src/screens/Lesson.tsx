import { Chess } from 'chess.js'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board, type BoardProps } from '../chess/Board.tsx'
import { analyse, Cancelled } from '../chess/engine.ts'
import { findLesson } from '../lessons/index.ts'
import type { Arrow, Square, Step } from '../lessons/types.ts'
import './lesson.css'

const bare = (san: string) => san.replace(/[+#]/g, '')

function toArrow(arrow: Arrow): NonNullable<BoardProps['arrows']>[number] {
  const [squares, color] = arrow.split(' ')
  return {
    from: squares.slice(0, 2) as Square,
    to: (squares.slice(2) || undefined) as Square | undefined,
    color: color as 'green' | undefined,
  }
}

export function Lesson({ save, update, onExit }: ScreenProps) {
  const current = save.current?.kind === 'lesson' ? save.current : null
  const found = current ? findLesson(current.id) : undefined
  // step === steps.length is the "Lesson done" screen.
  const broken = current !== null && (!found || current.step > found.lesson.steps.length)

  useEffect(() => {
    if (!broken) return
    update((s) => void (s.current = null))
    onExit()
  }, [broken])

  if (!current || !found || broken) return null
  const { level, lesson } = found
  const total = lesson.steps.length
  const step = lesson.steps[current.step]

  function next() {
    update((s) => {
      if (s.current?.kind === 'lesson') s.current = { kind: 'lesson', id: lesson.id, step: current!.step + 1 }
    })
  }

  function store(fen: string | undefined) {
    update((s) => {
      if (s.current?.kind === 'lesson') s.current.fen = fen
    })
  }

  function done() {
    update((s) => {
      const entry = (s.levels[level.id] ??= { status: 'current', lessonsDone: [], recent: [], gameReviewed: false })
      if (!entry.lessonsDone.includes(lesson.id)) entry.lessonsDone.push(lesson.id)
      s.current = null
    })
    onExit()
  }

  return (
    <main class="lesson">
      <div class="lesson-top">
        <button onClick={onExit}>Home</button>
        <div>
          {step ? `Step ${current.step + 1} of ${total}` : lesson.title}
          <progress value={current.step} max={total} aria-label="Lesson progress" />
        </div>
      </div>
      {step?.kind === 'playout' ? (
        <Playout key={`${lesson.id}-${current.step}`} step={step} stored={current.fen} onPosition={store} onNext={next} />
      ) : step ? (
        <StepView key={`${lesson.id}-${current.step}`} step={step} onNext={next} />
      ) : (
        <div class="lesson-body">
          <h1>Lesson done</h1>
          <p>{lesson.title}</p>
          <div class="actions">
            <button class="primary" onClick={done}>Done</button>
          </div>
        </div>
      )}
    </main>
  )
}

const orientationOf = (step: Step) => ((step.fen.split(' ')[1] === 'b') !== Boolean(step.flip) ? 'black' : 'white')

function StepView({ step, onNext }: { step: Exclude<Step, { kind: 'playout' }>; onNext: () => void }) {
  const [solved, setSolved] = useState(step.kind === 'show')
  const [feedback, setFeedback] = useState({ text: '', count: 0 })
  const [played, setPlayed] = useState<{ fen: string; lastMove: [Square, Square] }>()
  const [tapped, setTapped] = useState<Square[]>([])
  const [missed, setMissed] = useState<Square>()
  const [chosen, setChosen] = useState<number>()

  // The count makes a repeated message a new node, so it is announced again.
  const say = (text: string) => setFeedback((f) => ({ text, count: f.count + 1 }))
  const right = (text: string) => say(`✓ Right. ${text}`)
  const wrong = (text: string) => say(`✗ Not this one. ${text}`)

  const onMove: BoardProps['onMove'] = (move) => {
    if (step.kind !== 'move') return
    if (step.accept.some((san) => bare(san) === bare(move.san))) {
      const chess = new Chess(step.fen, { skipValidation: true })
      chess.move(move.san)
      setPlayed({ fen: chess.fen(), lastMove: [move.from, move.to] })
      setSolved(true)
      right(step.right)
    } else {
      const own = Object.entries(step.wrong ?? {}).find(([san]) => bare(san) === bare(move.san))
      wrong(own?.[1] ?? step.otherwise)
    }
  }

  const onTap = (square: Square) => {
    if (step.kind !== 'tap' || solved || tapped.includes(square)) return
    if (!step.squares.includes(square)) {
      setMissed(square)
      wrong(step.wrong?.[square] ?? step.otherwise)
      return
    }
    const all = [...tapped, square]
    const left = step.squares.length - all.length
    setTapped(all)
    setMissed(undefined)
    if (left) say(`✓ Found ${square}. ${left} left.`)
    else {
      setSolved(true)
      right(step.right)
    }
  }

  const choose = (i: number) => {
    if (step.kind !== 'choice' || solved) return
    const option = step.options[i]
    setChosen(i)
    if (option.right) {
      setSolved(true)
      right(option.why)
    } else wrong(option.why)
  }

  let arrows: BoardProps['arrows']
  if (step.kind === 'tap') {
    arrows = tapped.map((from) => ({ from, color: 'green' }))
    if (missed) arrows.push({ from: missed, color: 'red' })
  } else if (step.kind === 'choice') {
    arrows = chosen === undefined ? [] : step.options[chosen].arrows?.map(toArrow)
  } else if (!played) {
    arrows = step.arrows?.map(toArrow)
  }

  return (
    <>
      <Board
        fen={played?.fen ?? step.fen}
        orientation={orientationOf(step)}
        lastMove={played?.lastMove}
        arrows={arrows}
        locked={step.kind === 'show' || step.kind === 'choice' || solved}
        onMove={onMove}
        onTap={step.kind === 'tap' ? onTap : undefined}
      />
      <div class="lesson-body">
        <p>{step.text}</p>
        {step.kind === 'tap' && !solved && <p class="muted">{step.squares.length - tapped.length} to find</p>}
        <p aria-live="polite" data-testid="feedback">
          <span key={feedback.count}>{feedback.text}</span>
        </p>
        <div class="actions">
          {step.kind === 'choice' &&
            !solved &&
            step.options.map((option, i) => (
              <button key={i} onClick={() => choose(i)}>
                {chosen === i && '✗ '}
                {option.text}
              </button>
            ))}
          {solved && (
            <button class="primary" onClick={onNext}>Next</button>
          )}
        </div>
      </div>
    </>
  )
}

type PlayoutStep = Extract<Step, { kind: 'playout' }>

// A position is a FEN, plus ' =e8' right after the player promoted on e8, so a reload still knows.
function parsePosition(position: string): { chess: Chess; fen: string; promoted?: Square } | null {
  const fields = position.split(' ')
  const fen = fields.slice(0, 6).join(' ')
  const mark = fields.slice(6).join(' ')
  if (mark && !/^=[a-h][18]$/.test(mark)) return null
  try {
    const chess = new Chess(fen)
    const other = chess.turn() === 'w' ? 'b' : 'w'
    // chess.js accepts a king that could be captured.
    if (chess.isAttacked(chess.findPiece({ type: 'k', color: other })[0]!, chess.turn())) return null
    return { chess, fen, promoted: (mark.slice(1) || undefined) as Square | undefined }
  } catch {
    return null
  }
}

function canStillMate(chess: Chess, color: 'w' | 'b') {
  const own = chess.board().flat().filter((p) => p !== null && p.color === color).map((p) => p!)
  if (own.some((p) => 'prq'.includes(p.type))) return true
  const bishops = own.filter((p) => p.type === 'b')
  const shades = new Set(bishops.map((p) => chess.squareColor(p.square)))
  return shades.size === 2 || (bishops.length > 0 && own.some((p) => p.type === 'n'))
}

/** 'win', why it failed, or undefined while the game goes on. */
function judge({ chess, promoted }: { chess: Chess; promoted?: Square }, player: 'w' | 'b', goal: PlayoutStep['goal']) {
  const mine = chess.turn() === player
  if (chess.isCheckmate()) return mine ? 'Checkmate: your king is mated.' : 'win'
  if (chess.isStalemate()) return 'Stalemate: no legal move, but not in check. That\'s a draw.'
  // The new piece counts once it has survived the reply.
  if (goal === 'promotion' && promoted && chess.get(promoted)?.color === player) return mine ? 'win' : undefined
  if (goal === 'checkmate' && !canStillMate(chess, player)) return 'You no longer have enough pieces to checkmate.'
  if (goal === 'promotion' && !chess.findPiece({ type: 'p', color: player }).length) return 'You have no pawns left to promote.'
  if (chess.isDrawByFiftyMoves()) return '50 moves without a capture or a pawn move. That\'s a draw.'
}

function Playout(props: {
  step: PlayoutStep
  stored: string | undefined
  onPosition: (position: string | undefined) => void
  onNext: () => void
}) {
  const { step, stored, onPosition, onNext } = props
  const [lastMove, setLastMove] = useState<[Square, Square]>()
  const [hinted, setHinted] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const player = step.fen.split(' ')[1] as 'w' | 'b'
  const position = (stored !== undefined && parsePosition(stored)) || parsePosition(step.fen)!
  const { chess, fen } = position
  const result = judge(position, player, step.goal)
  const thinking = !result && chess.turn() !== player

  // A layout effect, so that leaving or restarting drops the pending reply before it can land.
  useLayoutEffect(() => {
    if (!thinking) return
    let live = true
    setFailed(false)
    const pause = new Promise((resolve) => setTimeout(resolve, 400))
    Promise.all([analyse(fen, { depth: 10, lines: 1 }), pause])
      .then(([[best]]) => {
        if (!live) return
        const reply = new Chess(fen)
        const { from, to } = reply.move(best!.uci)
        setLastMove([from, to])
        const mark = position.promoted && reply.get(position.promoted)?.color === player ? ` =${position.promoted}` : ''
        onPosition(reply.fen() + mark)
      })
      .catch((error) => {
        if (live && !(error instanceof Cancelled)) setFailed(true)
      })
    return () => void (live = false)
  }, [fen, thinking, attempt])

  const onMove: BoardProps['onMove'] = ({ from, to, promotion }) => {
    const next = new Chess(fen)
    next.move({ from, to, promotion })
    setLastMove([from, to])
    onPosition(next.fen() + (promotion ? ` =${to}` : ''))
  }

  const restart = () => {
    setLastMove(undefined)
    setFailed(false)
    onPosition(undefined)
  }

  const feedback = result === 'win' ? `✓ Right. ${step.right}`
    : result ? `✗ ${result}`
    : failed ? '✗ The computer could not move.'
    : ''

  return (
    <>
      <Board
        fen={fen}
        orientation={orientationOf(step)}
        lastMove={lastMove}
        locked={thinking || Boolean(result)}
        onMove={onMove}
      />
      <div class="lesson-body">
        <p>{step.text}</p>
        {hinted && !result && <p class="muted">Hint: {step.hint}</p>}
        <p aria-live="polite" data-testid="feedback">{feedback}</p>
        <div class="actions">
          {result === 'win' ? (
            <button class="primary" onClick={onNext}>Next</button>
          ) : (
            <>
              {failed && thinking && <button class="primary" onClick={() => setAttempt(attempt + 1)}>Try again</button>}
              {step.hint && !hinted && !result && <button onClick={() => setHinted(true)}>Hint</button>}
              <button class={result ? 'primary' : undefined} onClick={restart}>Start again</button>
            </>
          )}
        </div>
      </div>
    </>
  )
}
