import { useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { levels } from '../lessons/index.ts'
import type { Level } from '../lessons/types.ts'
import { currentLevel } from '../next.ts'
import type { Activity } from '../save.ts'
import './path.css'

const STATUS_LABELS = {
  done: 'Done',
  skipped: 'Skipped',
  current: 'Current',
  later: 'Later',
} as const

const ACTIVITY_NAMES: Record<Activity['kind'], string> = {
  game: 'game',
  lesson: 'lesson',
  puzzle: 'puzzle',
  placement: 'starting test',
  testout: 'level test',
  review: 'review',
}

function levelStatus(level: Level, cur: Level | undefined, raw?: 'later' | 'current' | 'done' | 'skipped') {
  if (raw === 'done' || raw === 'skipped') return raw
  if (cur?.id === level.id) return 'current'
  return 'later'
}

export function Path({ save, update, onExit, onOpen }: ScreenProps & { onOpen: () => void }) {
  const [pending, setPending] = useState<Activity | null>(null)
  const cur = currentLevel(save, levels)

  function openLesson(id: string) {
    if (save.current?.kind === 'lesson' && save.current.id === id) {
      onOpen()
      return
    }
    if (save.current) {
      setPending({ kind: 'lesson', id, step: 0 })
      return
    }
    update((s) => void (s.current = { kind: 'lesson', id, step: 0 }))
    onOpen()
  }

  function openTestOut(level: number) {
    if (save.current?.kind === 'testout' && save.current.level === level) {
      onOpen()
      return
    }
    if (save.current) {
      setPending({ kind: 'testout', level, results: [] })
      return
    }
    update((s) => void (s.current = { kind: 'testout', level, results: [] }))
    onOpen()
  }

  function confirmOpen() {
    if (!pending) return
    const next = pending
    setPending(null)
    update((s) => void (s.current = next))
    onOpen()
  }

  return (
    <main class="page path">
      <h1>Path</h1>
      <div class="path-list">
        {levels.map((level) => {
          const entry = save.levels[level.id]
          const status = levelStatus(level, cur, entry?.status)
          const isCurrent = status === 'current'
          return (
            <details class="path-level" key={level.id} open={isCurrent}>
              <summary class="path-summary">
                <span>Level {level.id}: {level.title}</span>
                <span class={`path-status path-status-${status}`}>{STATUS_LABELS[status]}</span>
              </summary>
              <div class="path-body">
                {level.lessons.length === 0 ? (
                  <p class="muted path-empty">Lessons are coming later.</p>
                ) : (
                  <div class="path-lessons">
                    {level.lessons.map((lesson) => {
                      const done = entry?.lessonsDone.includes(lesson.id) ?? false
                      return (
                        <button type="button" class="path-lesson" key={lesson.id} onClick={() => openLesson(lesson.id)}>
                          <span>{lesson.title}</span>
                          <span class={done ? 'path-lesson-status path-done' : 'path-lesson-status muted'}>
                            {done ? 'Done' : 'Not done yet'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
                {isCurrent && (
                  <div class="path-testout">
                    <button type="button" onClick={() => openTestOut(level.id)}>Test out of this level</button>
                    <p class="muted">5 puzzles. Solve 4 and the level is skipped.</p>
                  </div>
                )}
              </div>
            </details>
          )
        })}
      </div>

      <div class="path-footer">
        {pending && save.current && (
          <div class="path-confirm" role="alert" aria-live="polite">
            <p>Your unfinished {ACTIVITY_NAMES[save.current.kind]} will be lost. Open anyway?</p>
            <div class="path-confirm-actions">
              <button type="button" class="primary" onClick={confirmOpen}>Open anyway</button>
              <button type="button" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}
        <button type="button" class="path-home" onClick={onExit}>Home</button>
      </div>
    </main>
  )
}
