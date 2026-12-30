import { useState } from 'preact/hooks'
import type { ScreenProps } from '../app.tsx'
import { exportSave, newSave, parseSave, type Save } from '../save.ts'
import './settings.css'

/** Damaged copies kept by save.ts. Reading storage can throw, so a failure means there are none. */
function damagedCopies(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith('nightmove-damaged'))
      .map((key) => localStorage.getItem(key) ?? '')
  } catch {
    return []
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

type Panel = 'restore' | 'reset' | null

export function Settings({ save, update, onExit, exitLabel = 'Home' }: ScreenProps & { exitLabel?: string }) {
  const [panel, setPanel] = useState<Panel>(null) // only one question open at a time
  const [text, setText] = useState('')
  const [pending, setPending] = useState<Save | null>(null) // a valid backup waiting for confirmation
  const [message, setMessage] = useState('')
  const [manual, setManual] = useState<string | null>(null) // shown when the clipboard refuses
  const [damaged] = useState(damagedCopies)

  function open(next: Panel) {
    setPanel(panel === next ? null : next)
    setPending(null)
    setMessage('')
  }

  // Called straight from the tap: iOS only allows clipboard writes inside the tap handler.
  function copy(copied: string, done: string) {
    setManual(null)
    const failed = () => {
      setMessage("Couldn't copy. Select the text below and copy it by hand.")
      setManual(copied)
    }
    try {
      navigator.clipboard.writeText(copied).then(() => setMessage(done), failed)
    } catch {
      failed()
    }
  }

  function check() {
    const found = parseSave(text)
    setMessage(found ? '' : "This isn't a complete Nightmove backup. Nothing was changed.")
    setPending(found)
  }

  function restore(backup: Save) {
    update((s) => {
      Object.assign(s, backup, { welcomed: true })
    })
    setPanel(null)
    setPending(null)
    setText('')
    setMessage('Restored.')
  }

  function startOver() {
    update((s) => {
      Object.assign(s, newSave(), { welcomed: true })
    })
    onExit()
  }

  return (
    <main class="page settings">
      <h1>Settings</h1>

      <h2>Backup</h2>
      <div class="stack">
        <button onClick={() => copy(exportSave(save), 'Copied. Paste it into your notes.')}>Copy backup</button>
        <button onClick={() => open('restore')}>Restore a backup</button>
      </div>

      {panel === 'restore' && (
        <div class="stack">
          <textarea
            aria-label="Backup text"
            value={text}
            onInput={(e) => {
              setText(e.currentTarget.value)
              setPending(null)
              setMessage('')
            }}
          />
          {pending ? (
            <>
              <p>This replaces your current progress.</p>
              <p class="muted">
                The backup has {plural(pending.solved.length, 'puzzle')} solved and {plural(pending.games.length, 'game')}.
              </p>
              <button class="danger" onClick={() => restore(pending)}>Replace my progress</button>
              <button onClick={() => setPanel(null)}>Cancel</button>
            </>
          ) : (
            <>
              <button disabled={text.trim() === ''} onClick={check}>Restore</button>
              <button onClick={() => setPanel(null)}>Cancel</button>
            </>
          )}
        </div>
      )}

      <p class="message" aria-live="polite">{message}</p>
      {manual !== null && (
        <textarea class="manual" readOnly aria-label="Backup text to copy" value={manual} onFocus={(e) => e.currentTarget.select()} />
      )}

      {damaged.length > 0 && (
        <>
          <h2>Damaged progress</h2>
          <p class="muted">These copies couldn't be read. Copy one to keep it in your notes.</p>
          <div class="stack">
            {damaged.map((raw, i) => (
              <button key={i} onClick={() => copy(raw, 'Copied. Paste it into your notes.')}>
                Copy damaged copy {i + 1}
              </button>
            ))}
          </div>
        </>
      )}

      <h2>Start over</h2>
      {panel === 'reset' ? (
        <div class="stack">
          <p>This deletes your progress on this phone. Copy a backup first if you might want it back.</p>
          <button class="danger" onClick={startOver}>Delete my progress</button>
          <button onClick={() => setPanel(null)}>Cancel</button>
        </div>
      ) : (
        <div class="stack">
          <button onClick={() => open('reset')}>Start over</button>
        </div>
      )}

      <h2>About</h2>
      <p>
        Nightmove is free software under GPL-3.0.{' '}
        <a href="https://github.com/alex-pardo/nightmove" target="_blank" rel="noreferrer">Source code</a>
      </p>
      <ul class="licenses">
        <li>
          Stockfish 19 (GPL-3.0).{' '}
          <a href="/engine/Copying.txt" target="_blank" rel="noreferrer">License text</a>
        </li>
        <li>chessground (GPL-3.0-or-later)</li>
        <li>chess.js (BSD-2-Clause)</li>
        <li>Preact (MIT)</li>
        <li>Puzzles from the Lichess database (CC0)</li>
        <li>
          Inter typeface by The Inter Project Authors (SIL OFL 1.1).{' '}
          <a href="https://openfontlicense.org" target="_blank" rel="noreferrer">License text</a>
        </li>
        <li>Piece images “cburnett” by Colin M.L. Burnett (GPLv2+, part of chessground’s set)</li>
      </ul>

      <button class="home-button" onClick={onExit}>{exitLabel}</button>
    </main>
  )
}
