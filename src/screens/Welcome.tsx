/** True when opened from the home screen, where progress is safe from Safari's 7-day cleanup. */
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches

export function Welcome({ onContinue }: { onContinue: () => void }) {
  return (
    <main class="page">
      <h1>Checkmate</h1>
      <p>Add this app to your home screen before you start.</p>
      <ol>
        <li>Tap <b>Share</b> in Safari. If you don’t see it, tap <b>•••</b> first.</li>
        <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open Checkmate from its new icon.</li>
      </ol>
      <p class="muted">
        Safari deletes a website’s saved data after 7 days without a visit. The home screen app keeps
        it, but starts fresh, so anything you do here stays behind.
      </p>
      <div class="actions">
        <button onClick={onContinue}>Continue in the browser</button>
      </div>
    </main>
  )
}
