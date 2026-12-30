import { Chess } from 'chess.js'
import type { Color, Square } from 'chess.js'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Config } from 'chessground/config'
import type { DrawShape } from 'chessground/draw'
import type { Dests, Key } from 'chessground/types'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { moveInWords, NAME } from './explain.ts'
import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.brown.css'
import 'chessground/assets/chessground.cburnett.css'
import './board.css'

export interface BoardProps {
  fen: string
  orientation?: 'white' | 'black'
  /** Whose pieces are "yours" when read aloud. Defaults to the side at the bottom. */
  player?: 'white' | 'black'
  locked?: boolean
  lastMove?: [Square, Square]
  arrows?: { from: Square; to?: Square; color?: 'green' | 'red' | 'blue' | 'yellow' }[]
  onMove?: (move: {
    from: Square
    to: Square
    promotion?: 'q' | 'r' | 'b' | 'n'
    san: string
    uci: string
  }) => void
  onTap?: (square: Square) => void
}

type PromoRole = 'q' | 'r' | 'b' | 'n'

interface PendingPromotion {
  from: Square
  to: Square
}

const PROMO_OPTIONS: { role: PromoRole; label: string }[] = [
  { role: 'q', label: 'Queen' },
  { role: 'r', label: 'Rook' },
  { role: 'b', label: 'Bishop' },
  { role: 'n', label: 'Knight' },
]

function parseChess(fen: string): Chess | null {
  try {
    return new Chess(fen, { skipValidation: true })
  } catch {
    return null
  }
}

function computeDests(chess: Chess): Dests {
  const dests: Dests = new Map()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from)
    if (list) {
      if (!list.includes(m.to)) list.push(m.to)
    } else {
      dests.set(m.from, [m.to])
    }
  }
  return dests
}

const COLOR = { w: 'White', b: 'Black' } as const
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1)

/** The 64 squares as seen on screen, row by row from the top. */
function squaresOnScreen(orientation: 'white' | 'black'): Square[] {
  const squares = [...'87654321'].flatMap((rank) => [...'abcdefgh'].map((file) => (file + rank) as Square))
  return orientation === 'white' ? squares : squares.reverse()
}

function pieceList(chess: Chess, color: Color): string {
  const pieces = [...'kqrbnp'].flatMap((type) =>
    chess.board().flat().filter((p) => p?.color === color && p.type === type).map((p) => `${NAME[p!.type]} ${p!.square}`),
  )
  return `${COLOR[color]}: ${pieces.join(', ') || 'no pieces'}.`
}

/** "Black played knight to c6 (Nc6)." when one legal move leads from one position to the other. */
function describeChange(before: string, after: string): { by: Color; text: string } | null {
  const placement = (fen: string) => fen.split(' ')[0]
  const move = parseChess(before)?.moves({ verbose: true }).find((m) => placement(m.after) === placement(after))
  if (!move) return null
  const words = moveInWords(before, move.from + move.to + (move.promotion ?? ''))
  const text = words.startsWith('castle') ? words.replace('castle', 'castled') : `played ${words}`
  return { by: move.color, text: `${COLOR[move.color]} ${text}.` }
}

function toShapes(arrows?: BoardProps['arrows']): DrawShape[] {
  if (!arrows?.length) return []
  return arrows.map((a) => ({
    orig: a.from,
    dest: a.to,
    brush: a.color ?? 'green',
  }))
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function Board(props: BoardProps) {
  const { fen, orientation = 'white', player = orientation, locked = false, lastMove, arrows, onTap } = props
  const boardElRef = useRef<HTMLDivElement>(null)
  const cgRef = useRef<Api | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props

  const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(null)
  const pendingPromoRef = useRef<PendingPromotion | null>(null)
  pendingPromoRef.current = pendingPromo

  const promoRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<Square>(lastMove?.[1] ?? 'e4') // the square Tab goes to
  const [selected, setSelected] = useState<Square>()
  const selectedRef = useRef<Square | undefined>(undefined)
  const [spoken, setSpoken] = useState({ text: '', count: 0 })
  // The count makes a repeated message a new node, so it is announced again.
  const say = (text: string) => setSpoken((s) => ({ text, count: s.count + 1 }))

  function noteSelection() {
    selectedRef.current = cgRef.current?.state.selected as Square | undefined
    setSelected(selectedRef.current)
  }

  const chess = parseChess(fen)
  const turnColor: 'white' | 'black' = chess?.turn() === 'b' ? 'black' : 'white'
  const inCheck = chess ? chess.inCheck() : false

  function buildConfig(p: BoardProps, promoPending: boolean, animate = true): Config {
    const c = parseChess(p.fen)
    const turn: 'white' | 'black' = c?.turn() === 'b' ? 'black' : 'white'
    const check = c ? c.inCheck() : false
    const tapMode = Boolean(p.onTap)
    const isLocked = Boolean(p.locked) || promoPending
    const canMove = !isLocked && !tapMode && c !== null
    const dests = canMove && c ? computeDests(c) : new Map<Key, Key[]>()

    return {
      fen: p.fen,
      orientation: p.orientation ?? 'white',
      turnColor: turn,
      check,
      lastMove: p.lastMove,
      // Never viewOnly: chessground skips its touch handlers for good if it starts that way.
      blockTouchScroll: true,
      coordinates: true,
      highlight: {
        lastMove: true,
        check: true,
      },
      animation: {
        enabled: animate && !prefersReducedMotion(),
        duration: 150,
      },
      movable: {
        free: false,
        color: canMove ? turn : undefined,
        dests,
        showDests: canMove,
      },
      premovable: { enabled: false },
      predroppable: { enabled: false },
      draggable: {
        enabled: canMove,
        showGhost: true,
      },
      selectable: {
        enabled: !isLocked,
      },
      drawable: {
        enabled: false,
        visible: true,
        autoShapes: toShapes(p.arrows),
      },
    }
  }

  function syncBoard(animate = false) {
    cgRef.current?.set(buildConfig(propsRef.current, Boolean(pendingPromoRef.current), animate))
  }

  function scheduleSnapBack(fenAtMove: string) {
    requestAnimationFrame(() => {
      if (propsRef.current.fen === fenAtMove && !pendingPromoRef.current) {
        syncBoard(false)
      }
    })
  }

  useEffect(() => {
    const el = boardElRef.current
    if (!el) return

    const cfg = buildConfig(propsRef.current, false, true)
    cfg.addDimensionsCssVarsTo = el.parentElement! // the squares for keyboard and screen reader match its size
    cfg.movable = {
      ...cfg.movable,
      events: {
        after: (orig, dest) => {
          const cur = propsRef.current
          if (cur.locked || cur.onTap) {
            syncBoard(false)
            return
          }
          const c = parseChess(cur.fen)
          if (!c) {
            syncBoard(false)
            return
          }
          const from = orig as Square
          const to = dest as Square
          const candidates = c.moves({ square: from, verbose: true }).filter((m) => m.to === to)
          if (candidates.length === 0) {
            syncBoard(false)
            return
          }
          if (candidates.some((m) => m.promotion)) {
            setPendingPromo({ from, to })
            return
          }
          const moved = c.move({ from, to })
          if (!moved) {
            syncBoard(false)
            return
          }
          const fenBefore = cur.fen
          cur.onMove?.({
            from,
            to,
            san: moved.san,
            uci: `${from}${to}`,
          })
          scheduleSnapBack(fenBefore)
        },
      },
    }
    cfg.events = {
      select: (key) => {
        const cur = propsRef.current
        if (!cur.locked && cur.onTap) {
          cur.onTap(key as Square)
          return
        }
        // Runs for touch and keyboard alike, just after chessground has changed its selection.
        const before = selectedRef.current
        noteSelection()
        const piece = parseChess(cur.fen)?.get(key as Square)
        if (!piece || selectedRef.current === before) return
        if (selectedRef.current === key) say(`${capitalize(NAME[piece.type])} picked up.`)
      },
    }

    const api = Chessground(el, cfg)
    cgRef.current = api
    return () => {
      api.destroy()
      cgRef.current = null
    }
  }, [])

  const didMountRef = useRef(false)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    setPendingPromo(null)
  }, [fen])

  const didSyncMountRef = useRef(false)
  useEffect(() => {
    if (!didSyncMountRef.current) {
      didSyncMountRef.current = true
      return
    }
    syncBoard(true)
    noteSelection()
  }, [fen, orientation, locked, lastMove, arrows, onTap, pendingPromo])

  const spokenFenRef = useRef(fen)
  useEffect(() => {
    const change = describeChange(spokenFenRef.current, fen)
    spokenFenRef.current = fen
    if (!change) return
    const theirs = change.by !== player[0]
    say(change.text + (theirs && !locked ? ' Your move.' : ''))
  }, [fen])

  useLayoutEffect(() => {
    if (pendingPromo) promoRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [pendingPromo])

  function focusSquare(square: Square) {
    setCursor(square)
    gridRef.current?.querySelector<HTMLElement>(`[data-square=${square}]`)?.focus({ preventScroll: true })
  }

  function putBack() {
    const from = selectedRef.current
    if (!from) return
    cgRef.current?.selectSquare(null)
    noteSelection()
    say(`${capitalize(NAME[chess!.get(from)!.type])} put back on ${from}.`)
  }

  /** Enter, Space or a screen reader's double tap on a square. Moves go through chessground, like a touch. */
  function activate(square: Square) {
    setCursor(square)
    if (locked || pendingPromo || !chess) return say('You can’t move right now.')
    if (onTap) return cgRef.current?.selectSquare(square)
    const from = selectedRef.current
    if (from === square) return putBack()
    if (from && dests.get(from)?.includes(square)) return cgRef.current?.selectSquare(square)
    const piece = chess.get(square)
    if (piece?.color === chess.turn()) {
      if (dests.has(square)) return cgRef.current?.selectSquare(square)
      return say(`This ${NAME[piece.type]} has no legal moves.`)
    }
    say(from ? `The ${NAME[chess.get(from)!.type]} can’t move there.` : 'You have no piece here.')
  }

  function onGridKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const square = (e.target as HTMLElement).dataset.square as Square | undefined
    if (!square) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (step) {
      const at = squares.indexOf(square)
      const [x, y] = [(at % 8) + step[0], Math.floor(at / 8) + step[1]]
      if (x >= 0 && x < 8 && y >= 0 && y < 8) focusSquare(squares[y * 8 + x])
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) activate(square)
    } else if (e.key === 'Escape') putBack()
    else return
    e.preventDefault()
  }

  function choosePromotion(role: PromoRole) {
    if (!pendingPromo) return
    const cur = propsRef.current
    const c = parseChess(cur.fen)
    const { from, to } = pendingPromo
    focusSquare(to)
    setPendingPromo(null)
    pendingPromoRef.current = null
    if (!c) {
      syncBoard(false)
      return
    }
    const moved = c.move({ from, to, promotion: role })
    if (!moved) {
      syncBoard(false)
      return
    }
    const fenBefore = cur.fen
    cur.onMove?.({
      from,
      to,
      promotion: role,
      san: moved.san,
      uci: `${from}${to}${role}`,
    })
    scheduleSnapBack(fenBefore)
  }

  function cancelPromotion() {
    if (pendingPromo) focusSquare(pendingPromo.from)
    setPendingPromo(null)
    pendingPromoRef.current = null
    syncBoard(false)
  }

  const squares = squaresOnScreen(orientation)
  const dests = (chess && !locked && !onTap && !pendingPromo ? computeDests(chess) : new Map()) as Map<Square, Square[]>
  const ariaLabel = `Chessboard, ${turnColor === 'white' ? 'White' : 'Black'} to move${inCheck ? ', in check' : ''}`

  function squareLabel(square: Square): string {
    const piece = chess?.get(square)
    // Tap lessons ask for "every black piece", so there the color says more than "your".
    const owner = piece && (onTap ? COLOR[piece.color].toLowerCase() : piece.color === player[0] ? 'your' : 'their')
    return [
      square,
      piece ? `${owner} ${NAME[piece.type]}` : 'empty',
      inCheck && piece?.type === 'k' && piece.color === chess?.turn() && 'in check',
      selected === square && 'picked up',
      selected && dests.get(selected)?.includes(square) && 'can move here',
      arrows?.some((a) => a.from === square && !a.to) && 'marked',
    ].filter(Boolean).join(', ')
  }

  return (
    <div class="board-root" data-testid="board" data-fen={fen}>
      {chess && (
        <div class="sr-only">
          <p>{pieceList(chess, 'w')}</p>
          <p>{pieceList(chess, 'b')}</p>
          {arrows?.filter((a) => a.to).map((a) => (
            <p key={a.from + a.to}>Arrow from {a.from} to {a.to}{a.color === 'red' && ', a threat'}.</p>
          ))}
        </div>
      )}
      <div class="board-frame">
        <div class="board-square" ref={boardElRef} aria-hidden="true" />
        {/* Lets touches through to chessground; only keyboards and screen readers use it. */}
        <div class="board-keys" role="grid" aria-label={ariaLabel} ref={gridRef} onKeyDown={onGridKey}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
            <div role="row" key={row}>
              {squares.slice(row * 8, row * 8 + 8).map((square) => (
                <div role="gridcell" key={square}>
                  <div
                    role="button"
                    tabIndex={square === cursor ? 0 : -1}
                    data-square={square}
                    aria-label={squareLabel(square)}
                    onClick={() => activate(square)}
                    onFocus={() => setCursor(square)}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p class="sr-only" aria-live="polite" data-testid="spoken">
        <span key={spoken.count}>{spoken.text}</span>
      </p>
      {pendingPromo && (
        <div
          class="board-promo"
          role="group"
          aria-label="Choose promotion piece"
          ref={promoRef}
          onKeyDown={(e) => e.key === 'Escape' && cancelPromotion()}
        >
          {PROMO_OPTIONS.map((opt) => (
            <button key={opt.role} type="button" onClick={() => choosePromotion(opt.role)}>
              {opt.label}
            </button>
          ))}
          <button type="button" onClick={cancelPromotion}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
