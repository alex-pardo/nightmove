import type { ScreenProps } from '../app.tsx'

export function TestOut({ onExit }: ScreenProps) {
  return <main class="page"><button onClick={onExit}>Home</button></main>
}
