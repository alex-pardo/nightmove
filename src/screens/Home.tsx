import { useRef, useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { levels } from '../lessons/index.ts'
import { advance, choosePuzzle, currentLevel, lessonToRepeat, PUZZLE_GOAL, solvedOf, whatsNext } from '../next.ts'
import { today } from '../puzzles/rating.ts'
import type { Activity, Save } from '../save.ts'
import './home.css'

function progress(save: Save) {
  const level = currentLevel(save, levels)
  if (!level) return <p>All levels finished.</p>
  const entry = save.levels[level.id]
  const total = level.lessons.length
  const done = level.lessons.filter((l) => entry?.lessonsDone.includes(l.id)).length
  const parts = [
    total > 0 && `${done} of ${total} ${total === 1 ? 'lesson' : 'lessons'}`,
    `${Math.min(solvedOf(save, level), PUZZLE_GOAL)} of ${PUZZLE_GOAL} puzzles`,
    entry?.gameReviewed ? 'game played' : 'game not played yet',
  ]
  return (
    <>
      <h2>Level {level.id}: {level.title}</h2>
      <p class="muted">{parts.filter(Boolean).join(', ')}</p>
    </>
  )
}

interface HomeProps extends ScreenProps {
  onOpen: () => void
  onView: (view: 'path' | 'settings') => void
}

export function Home({ save, update, onOpen, onView }: HomeProps) {
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)

  const shown = structuredClone(save)
  advance(shown, levels)
  const next = whatsNext(shown, levels, today())
  const again = next.kind === 'resume' || !save.placement.done ? undefined : lessonToRepeat(save, levels)

  function start(activity: Activity) {
    update((s) => void (s.current = activity))
    onOpen()
  }

  async function onContinue() {
    if (busy.current) return
    if (next.kind === 'resume') return onOpen()
    if (next.kind === 'start') return start(next.activity)
    busy.current = true
    setLoading(true)
    setFailed(false)
    try {
      start(await choosePuzzle(shown, levels, next.topic))
    } catch {
      busy.current = false
      setLoading(false)
      setFailed(true)
    }
  }

  return (
    <main class="page home">
      <h1>Checkmate</h1>
      {save.placement.done && progress(shown)}
      <div class="actions">
        {failed && <p role="alert">Couldn’t load the puzzle. Check your connection and try again.</p>}
        <p class="home-reason">{next.reason}</p>
        {again && (
          <button disabled={loading} onClick={() => start({ kind: 'lesson', id: again.id, step: 0 })}>
            Look again: {again.title}
          </button>
        )}
        <div class="home-links">
          {save.placement.done && <button onClick={() => onView('path')}>Path</button>}
          <button onClick={() => onView('settings')}>Settings</button>
        </div>
        <button class="primary home-continue" disabled={loading} onClick={onContinue}>Continue</button>
      </div>
    </main>
  )
}
