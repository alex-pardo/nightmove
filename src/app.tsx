import { useRef, useState } from 'preact/hooks'
import { levels } from './lessons/index.ts'
import { advance } from './next.ts'
import { loadSave, storeSave, type Save } from './save.ts'
import { Game } from './screens/Game.tsx'
import { Home } from './screens/Home.tsx'
import { Lesson } from './screens/Lesson.tsx'
import { Path } from './screens/Path.tsx'
import { Placement } from './screens/Placement.tsx'
import { Puzzle } from './screens/Puzzle.tsx'
import { Settings } from './screens/Settings.tsx'
import { TestOut } from './screens/TestOut.tsx'
import { isInstalled, Welcome } from './screens/Welcome.tsx'

export interface ScreenProps {
  save: Save
  /** Changes a copy of the progress, stores it at once and redraws. Safe to call twice in a row. */
  update: (change: (save: Save) => void) => void
  /** Back to Home. Keeps save.current, so an unfinished activity can continue. */
  onExit: () => void
}

type View = 'home' | 'path' | 'settings' | 'activity' | 'game-settings'

const loaded = loadSave()

export function App() {
  const [save, setSave] = useState(loaded.save)
  const [stored, setStored] = useState(true)
  const [view, setView] = useState<View>('home')
  const latest = useRef(save)

  const update: ScreenProps['update'] = (change) => {
    const next = structuredClone(latest.current)
    change(next)
    advance(next, levels) // a lesson, puzzle or game may have finished the level
    latest.current = next
    setStored(storeSave(next))
    setSave(next)
  }
  const props: ScreenProps = { save, update, onExit: () => setView('home') }

  if (!save.welcomed && !isInstalled()) {
    return <Welcome onContinue={() => update((s) => void (s.welcomed = true))} />
  }

  const kind = view === 'activity' ? save.current?.kind : undefined
  const open = () => setView('activity')
  return (
    <>
      {!stored && <p class="warning" role="alert">Your progress can’t be saved on this device right now.</p>}
      {loaded.damaged && view === 'home' && (
        <p class="warning" role="alert">Your saved progress couldn’t be read. A copy was kept.</p>
      )}
      {kind === 'game' ? <Game {...props} onSettings={() => setView('game-settings')} />
        : kind === 'puzzle' ? <Puzzle {...props} />
        : kind === 'placement' ? <Placement {...props} />
        : kind === 'lesson' ? <Lesson {...props} />
        : kind === 'testout' ? <TestOut {...props} />
        : view === 'path' ? <Path {...props} onOpen={open} />
        : view === 'settings' ? <Settings {...props} />
        : view === 'game-settings' ? <Settings {...props} onExit={open} exitLabel="Back to the game" />
        : <Home {...props} onOpen={open} onView={setView} />}
    </>
  )
}
