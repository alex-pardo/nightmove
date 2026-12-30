import { Chess } from 'chess.js'
import { useEffect, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { Board, type BoardProps } from '../chess/Board.tsx'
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

  function done() {
    update((s) => {
      const entry = (s.levels[level.id] ??= { status: 'current', lessonsDone: [], gameReviewed: false })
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
      {step ? (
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

function StepView({ step, onNext }: { step: Step; onNext: () => void }) {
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

  const turn = step.fen.split(' ')[1] === 'b' ? 'black' : 'white'
  const orientation = step.flip ? (turn === 'white' ? 'black' : 'white') : turn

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
        orientation={orientation}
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
