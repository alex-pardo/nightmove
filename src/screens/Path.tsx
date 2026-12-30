import type { ScreenProps } from '../app.tsx'

export function Path({ onExit }: ScreenProps & { onOpen: () => void }) {
  return <main class="page"><button onClick={onExit}>Home</button></main>
}
