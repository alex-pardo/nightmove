// Test page for the board alone; not part of the shipped app.
// ?fen= start position, ?locked starts locked, ?tap reports taps, ?reject refuses every move.
import { Chess, type Square } from 'chess.js'
import { render } from 'preact'
import { useState } from 'preact/hooks'
import { Board } from '../src/chess/Board.tsx'
import '../src/style.css'

const query = new URLSearchParams(location.search)

function Page() {
  const [fen, setFen] = useState(query.get('fen') ?? new Chess().fen())
  const [black, setBlack] = useState(false)
  const [locked, setLocked] = useState(query.has('locked'))
  const [lastMove, setLastMove] = useState<[Square, Square]>()
  const [log, setLog] = useState('')
  return (
    <main>
      <Board
        fen={fen}
        orientation={black ? 'black' : 'white'}
        locked={locked}
        lastMove={lastMove}
        onTap={query.has('tap') ? (s) => setLog((l) => l + s) : undefined}
        onMove={(m) => {
          setLog(m.san)
          if (query.has('reject')) return
          const next = new Chess(fen)
          next.move(m)
          setFen(next.fen())
          setLastMove([m.from, m.to])
        }}
      />
      <button onClick={() => setBlack(!black)}>Turn board</button>
      <button onClick={() => setLocked(!locked)}>Lock</button>
      <output data-testid="log">{log}</output>
    </main>
  )
}

render(<Page />, document.getElementById('app')!)
