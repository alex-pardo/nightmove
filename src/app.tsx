import { useRef, useState } from 'preact/hooks'
import { levels } from './lessons/index.ts'
import { advance } from './next.ts'
import { loadSave, storeSave, type Save } from './save.ts'
import { Game } from './screens/Game.tsx'
import { Home } from './screens/Home.tsx'
import { Lesson } from './screens/Lesson.tsx'
import { Placement } from './screens/Placement.tsx'
import { Puzzle } from './screens/Puzzle.tsx'
import { isInstalled, Welcome } from './screens/Welcome.tsx'

export interface ScreenProps {
  save: Save
  /** Changes a copy of the progress, stores it at once and redraws. Safe to call twice in a row. */
  update: (change: (save: Save) => void) => void
  /** Back to Home. Keeps save.current, so an unfinished activity can continue. */
  onExit: () => void
}

const loaded = loadSave()

export function App() {
  const [save, setSave] = useState(loaded.save)
  const [stored, setStored] = useState(true)
  const [home, setHome] = useState(true)
  const latest = useRef(save)

  const update: ScreenProps['update'] = (change) => {
    const next = structuredClone(latest.current)
    change(next)
    advance(next, levels) // a lesson, puzzle or game may have finished the level
    latest.current = next
    setStored(storeSave(next))
    setSave(next)
  }
  const props: ScreenProps = { save, update, onExit: () => setHome(true) }

  if (!save.welcomed && !isInstalled()) {
    return <Welcome onContinue={() => update((s) => void (s.welcomed = true))} />
  }

  const kind = home ? undefined : save.current?.kind
  return (
    <>
      {!stored && <p class="warning" role="alert">Your progress can’t be saved on this device right now.</p>}
      {loaded.damaged && home && (
        <p class="warning" role="alert">Your saved progress couldn’t be read. A copy was kept.</p>
      )}
      {kind === 'game' ? <Game {...props} />
        : kind === 'puzzle' ? <Puzzle {...props} />
        : kind === 'placement' ? <Placement {...props} />
        : kind === 'lesson' ? <Lesson {...props} />
        : <Home {...props} onOpen={() => setHome(false)} />}
    </>
  )
}
