import { Chess } from 'chess.js'
import type { Square } from 'chess.js'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { Config } from 'chessground/config'
import type { DrawShape } from 'chessground/draw'
import type { Dests, Key } from 'chessground/types'
import { useEffect, useRef, useState } from 'preact/hooks'
import 'chessground/assets/chessground.base.css'
import 'chessground/assets/chessground.brown.css'
import 'chessground/assets/chessground.cburnett.css'
import './board.css'

export interface BoardProps {
  fen: string
  orientation?: 'white' | 'black'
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
  const { fen, orientation = 'white', locked = false, lastMove, arrows, onTap } = props
  const boardElRef = useRef<HTMLDivElement>(null)
  const cgRef = useRef<Api | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props

  const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(null)
  const pendingPromoRef = useRef<PendingPromotion | null>(null)
  pendingPromoRef.current = pendingPromo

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
        }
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
  }, [fen, orientation, locked, lastMove, arrows, onTap, pendingPromo])

  function choosePromotion(role: PromoRole) {
    if (!pendingPromo) return
    const cur = propsRef.current
    const c = parseChess(cur.fen)
    const { from, to } = pendingPromo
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
    setPendingPromo(null)
    pendingPromoRef.current = null
    syncBoard(false)
  }

  const ariaLabel = `Chessboard, ${turnColor === 'white' ? 'White' : 'Black'} to move${inCheck ? ', in check' : ''}`

  return (
    <div class="board-root" data-testid="board" data-fen={fen} aria-label={ariaLabel}>
      <div class="board-square" ref={boardElRef} />
      {pendingPromo && (
        <div class="board-promo" role="group" aria-label="Choose promotion piece">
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
