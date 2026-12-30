import type { ScreenProps } from '../app.tsx'

// Temporary until task 18: opens each activity directly.
export function Home({ save, update, onOpen }: ScreenProps & { onOpen: () => void }) {
  return (
    <main class="page">
      <h1>Checkmate</h1>
      <div class="actions">
        {save.current && <button class="primary" onClick={onOpen}>Continue</button>}
        <button
          onClick={() => {
            update((s) => {
              s.current = { kind: 'game', pgn: '', color: s.bot.nextColor, strength: s.bot.strength, takebacksLeft: 3 }
            })
            onOpen()
          }}
        >
          Play a game
        </button>
      </div>
    </main>
  )
}
