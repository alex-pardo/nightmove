import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Chess } from 'chess.js'
import { afterAll, describe, expect, it } from 'vitest'
import { analyse, setTransport, stopEngine } from './engine.ts'
import { explain, moveInWords } from './explain.ts'

// The real engine, so the lines behind each sentence are not made up.
const script = fileURLToPath(new URL('../../node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
setTransport((onLine, onError) => {
  const proc = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'ignore'] })
  createInterface({ input: proc.stdout }).on('line', onLine)
  proc.on('error', onError)
  proc.stdin.on('error', () => {})
  // A clean hash before each position, so a result does not depend on which tests ran before it.
  const send = (line: string) => void proc.stdin.write((line.startsWith('position') ? 'ucinewgame\n' : '') + line + '\n')
  return { send, close: () => void proc.kill() }
})
afterAll(stopEngine)

function position(fen: string, uci: string): string {
  const chess = new Chess(fen)
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  return chess.fen()
}

async function run(fen: string, played: string) {
  const before = await analyse(fen, { depth: 10, lines: 3 })
  const after = await analyse(position(fen, played), { depth: 10, lines: 1 })
  return { ...explain(fen, played, before, after), best: before[0]!.uci }
}

type Case = [name: string, fen: string, played: string, text: string]
const rule = (title: string, topic: string | null | undefined, cases: Case[]) =>
  describe(title, { timeout: 15_000 }, () => {
    it.each(cases)('%s', async (_, fen, played, text) => {
      const got = await run(fen, played)
      expect(got.text).toBe(text)
      if (topic !== undefined) expect(got.topic).toBe(topic)
    })
  })

rule('allowed mate', 'defensiveMove', [
  ['white, in one', 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g2g4', 'This lets Black play queen to h4, checkmate (Qh4#).'],
  ['black, in one', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g8f6', 'This lets White play queen takes f7, checkmate (Qxf7#).'],
  ['white, in two', '6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1', 'b1b7', 'After this, Black can force checkmate in 2 moves.'],
  ['black, in two', '1r4k1/5ppp/8/8/8/8/R4PPP/6K1 b - - 0 1', 'b8b7', 'After this, White can force checkmate in 2 moves.'],
])

rule('missed mate in one', 'mateIn1', [
  ['white rook', '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'g1f1', 'You had checkmate here with rook to a8 (Ra8#).'],
  ['black rook', 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', 'g8f8', 'You had checkmate here with rook to a1 (Ra1#).'],
  ['white queen', 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5e5', 'You had checkmate here with queen takes f7 (Qxf7#).'],
  ['stalemate instead', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', 'You had checkmate here with queen to f8 (Qf8#).'],
])

rule('missed longer mate', null, [
  ['mate in three', 'r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1', 'h2h3', 'You could have forced checkmate in 3 moves, starting with rook to a6 (Ra6+).'],
])

rule('unprotected piece', 'hangingPiece', [
  ['white knight', '4k3/8/8/4b3/8/8/8/1N2K3 w - - 0 1', 'b1c3', 'Your knight on c3 has no protector, so the bishop takes it for free.'],
  ['black knight', '4k3/2n5/8/8/8/8/8/3RK3 b - - 0 1', 'c7d5', 'Your knight on d5 has no protector, so the rook takes it for free.'],
  ['white bishop', '4k3/7p/8/8/8/2r5/4B3/4K3 w - - 0 1', 'e2d3', 'Your bishop on d3 has no protector, so the rook takes it for free.'],
  ['black rook, same kind takes', 'r5k1/6bp/8/8/8/8/1P4PP/R5K1 b - - 0 1', 'h7h6', 'Your rook on a8 has no protector, so their rook takes it for free.'],
  ['pinned defender', '4r1k1/8/6b1/2N5/8/8/4B3/4K3 w - - 0 1', 'c5d3', 'Your knight on d3 is not really protected, so the bishop takes it for free.'],
])

rule('missed free piece', 'hangingPiece', [
  ['white bishop', 'r6k/6pp/8/8/8/8/6BP/6K1 w - - 0 1', 'h2h3', 'The rook on a8 was unprotected. Your bishop could take it.'],
  ['white knight', '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', 'e1e2', 'The queen on d5 was unprotected. Your knight could take it.'],
  ['black knight', '4k3/8/2n5/8/3R4/8/8/4K3 b - - 0 1', 'e8e7', 'The rook on d4 was unprotected. Your knight could take it.'],
  ['black, piece instead', '2r1k3/5ppp/8/8/4n3/8/3Q2PP/6K1 b - - 0 1', 'c8c4', 'The queen on d2 was unprotected. Your knight could take it.'],
  ['pawn takes', '4k3/8/8/8/8/5n2/6P1/4K3 w - - 0 1', 'e1f1', 'The knight on f3 was unprotected. Your pawn could take it.'],
])

rule('fork', 'fork', [
  ['white allows', '4k3/pp3ppp/8/8/1n6/8/PP3P1P/R3K3 w - - 0 1', 'h2h3', 'This lets Black play knight to c2, check (Nc2+). Their knight then attacks your king and rook at the same time.'],
  ['black allows', 'r3k3/pp3p1p/8/1N6/8/8/PP3PPP/4K3 b - - 0 1', 'h7h6', 'This lets White play knight to c7, check (Nc7+). Their knight then attacks your king and rook at the same time.'],
  ['pawn fork', '4k3/7p/2n1b3/8/3PP3/8/8/4K3 b - - 0 1', 'h7h6', 'This lets White play pawn to d5 (d5). Their pawn then attacks your knight and bishop at the same time.'],
  ['white misses', 'r3k3/pp3ppp/8/1N6/8/8/PP3PPP/4K3 w - - 0 1', 'a2a3', 'You could have played knight to c7, check (Nc7+). Your knight would then attack their king and rook at the same time.'],
  ['black misses', '4k3/pp3ppp/8/8/1n6/8/PP3PPP/R3K3 b - - 0 1', 'a7a6', 'You could have played knight to c2, check (Nc2+). Your knight would then attack their king and rook at the same time.'],
])

rule('lost trade', 'hangingPiece', [
  ['rook for bishop', '4k3/8/4p3/3b4/8/8/8/3RK3 w - - 0 1', 'd1d5', 'You gave a rook (5) for a bishop (3).'],
  ['black rook for knight', '3rk3/8/8/8/3N4/4P3/8/4K3 b - - 0 1', 'd8d4', 'You gave a rook (5) for a knight (3).'],
  ['knight for pawn', '4k3/8/2p5/3p4/8/4N3/P6P/4K3 w - - 0 1', 'e3d5', 'You gave a knight (3) for a pawn (1).'],
  ['black knight for pawn', '4k3/p6p/4n3/8/3P4/2P5/8/4K3 b - - 0 1', 'e6d4', 'You gave a knight (3) for a pawn (1).'],
  ['queen for pawn', 'r5k1/5ppp/8/8/8/1Q6/5PPP/4R1K1 w - - 0 1', 'b3f7', 'You gave a queen (9) for a pawn (1).'],
])

rule('general', null, [
  ['wins a pawn', '8/4P1k1/8/8/8/8/6K1/8 w - - 0 1', 'g2f3', 'After this, Black wins a pawn. Better was pawn to e8 and becomes a queen (e8=Q).'],
  ['points', '4k3/8/8/8/8/8/1p5K/5B2 w - - 0 1', 'h2g3', 'After this, Black comes out 8 points ahead in captured pieces. Better was bishop to d3 (Bd3).'],
  ['nothing much changed', '4k3/pppp4/8/8/8/8/8/4K3 w - - 0 1', 'e1e2', 'This move is about as good as the best one.'],
  ['stronger move', '8/8/5k2/8/P7/8/8/4K3 w - - 0 1', 'e1e2', 'There was a stronger move here. Better was pawn to a5 (a5).'],
  ['checkmate played', '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a8', 'That is checkmate, so you win.'],
])

// Positions where a rule looks right but is not: the sentence it would give must not appear.
type Trap = [name: string, fen: string, played: string, never: RegExp]
const LOSS = /protect|for free|You gave|wins|ahead/
describe('not what it looks like', { timeout: 15_000 }, () => {
  it.each<Trap>([
    ['protected piece', '4k3/8/8/4b2r/8/8/1P6/1N1QK3 w - - 0 1', 'b1c3', /knight/],
    ['pinned attacker', '3k4/3b4/8/8/3N3q/5N2/8/3R2K1 w - - 0 1', 'd4b5', /for free|protect|You gave/],
    ['poisoned piece not taken', '4r1k1/n4ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'g2g3', /unprotected|could take/],
    ['even trade', '4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1', 'c3d5', LOSS],
    ['recapture', '4k3/8/2p5/3p3r/4P3/8/8/3QK3 w - - 0 1', 'e4d5', /You gave|for free|wins/],
    ['rook for rook', '2rr2k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1', 'c1c8', /You gave|for free|checkmate/],
    ['forker to miss can be captured', 'r3k3/8/1b6/1N6/8/8/5PPP/6K1 w - - 0 1', 'g2g3', /same time/],
    ['forker to fear can be captured', '4k3/pp3ppp/8/8/1n6/1B6/PP3P1P/R3K3 w - - 0 1', 'h2h3', /same time/],
    ['free piece still there next move', '3k4/8/8/3n4/8/8/6PP/3Q2K1 w - - 0 1', 'g1h1', /could take/],
  ])('%s', async (_, fen, played, never) => {
    const got = await run(fen, played)
    expect(got.best).not.toBe(played) // otherwise the rule is never tried
    expect(got.text).not.toMatch(never)
  })

  it('sacrifice that works', async () => {
    const got = await run('r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1', 'e2e8')
    expect(got.text).toBe('That was the best move here.')
  })
})

describe('explain', () => {
  it('writes moves in words', () => {
    expect(moveInWords(new Chess().fen(), 'g1f3')).toBe('knight to f3 (Nf3)')
    expect(moveInWords('4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1', 'b5c6')).toBe('bishop takes c6, check (Bxc6+)')
    expect(moveInWords('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('castle on the king side (O-O)')
    expect(moveInWords('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8')).toBe('castle on the queen side (O-O-O)')
    expect(moveInWords('3r3k/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7d8n')).toBe('pawn takes d8 and becomes a knight (exd8=N)')
    expect(moveInWords('not a fen', 'a1a2')).toBe('a1a2')
  })

  it('draws the threat in red and the better move in green', async () => {
    expect((await run('4k3/8/8/4b3/8/8/8/1N2K3 w - - 0 1', 'b1c3')).arrows).toEqual([
      { from: 'e5', to: 'c3', color: 'red' },
      { from: expect.any(String), to: expect.any(String), color: 'green' },
    ])
  })

  it('never throws on missing or broken input', () => {
    const fen = new Chess().fen()
    for (const [f, m] of [[fen, 'e2e4'], [fen, 'e2e5'], ['nonsense', 'e2e4']] as const) {
      expect(explain(f, m, [], []).text).not.toBe('')
    }
    const broken = [{ uci: 'a1a1', cp: 0, mate: null, pv: ['zz'] }]
    expect(explain(fen, 'e2e4', broken, broken).text).not.toBe('')
  })

  const MIDDLEGAMES = [
    'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5',
    'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
    'r2qk2r/ppp2ppp/2n1bn2/3pp3/1b2P3/2NP1N2/PPPBBPPP/R2QK2R w KQkq - 0 7',
    '2rq1rk1/pp1bppbp/3p1np1/4n3/3NP3/1BN1BP2/PPPQ2PP/2KR3R b - - 0 11',
    'r4rk1/1pp1qppp/p1np1n2/4p1B1/2B1P1b1/P1PP1N2/1P2QPPP/R4RK1 w - - 0 11',
  ]
  it.each(MIDDLEGAMES)('answers every legal move of %s', { timeout: 30_000 }, async (fen) => {
    const before = await analyse(fen, { depth: 8 })
    for (const move of new Chess(fen).moves({ verbose: true })) {
      const after = await analyse(position(fen, move.lan), { depth: 6, lines: 1 })
      const { text } = explain(fen, move.lan, before, after)
      expect(text).not.toBe('')
      expect(text).not.toBe('Have another look at this move.')
      if (process.env.SAMPLE) process.stdout.write(`${fen} ${move.san} ${move.lan}: ${text}\n`)
    }
  })
})
