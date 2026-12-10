import type { Direction } from './core/direction'

export const SWIPE_MIN_PX = 24

export type InputHandlers = {
  direction(d: Direction): void
  pause(): void
  confirm(): void
  tap(clientX: number, clientY: number): void
}

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
}

const PAUSE_KEYS = new Set(['KeyP', 'Escape'])
const CONFIRM_KEYS = new Set(['Enter', 'NumpadEnter', 'Space'])

export function swipeDirection(dx: number, dy: number): Direction | null {
  if (Math.hypot(dx, dy) < SWIPE_MIN_PX) return null
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

function onButton(e: KeyboardEvent): boolean {
  return e.target instanceof Element && e.target.closest('button') !== null
}

function startsOnControls(e: TouchEvent): boolean {
  return e.target instanceof Element && e.target.closest('.controls, .settings') !== null
}

export function bindInput(canvas: HTMLCanvasElement, handlers: InputHandlers): void {
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.repeat && !(e.code in KEY_DIRECTIONS)) return
    const d = KEY_DIRECTIONS[e.code]
    if (d) handlers.direction(d)
    else if (PAUSE_KEYS.has(e.code)) handlers.pause()
    else if (CONFIRM_KEYS.has(e.code) && !onButton(e)) handlers.confirm()
    else return
    e.preventDefault()
  })

  let start: { x: number; y: number; onCanvas: boolean } | null = null
  document.addEventListener(
    'touchstart',
    (e) => {
      if (startsOnControls(e)) return
      e.preventDefault()
      const t = e.changedTouches[0]
      if (t) start = { x: t.clientX, y: t.clientY, onCanvas: e.target === canvas }
    },
    { passive: false },
  )
  document.addEventListener(
    'touchmove',
    (e) => {
      if (startsOnControls(e)) return
      e.preventDefault()
      const t = e.changedTouches[0]
      if (!start || !t) return
      const d = swipeDirection(t.clientX - start.x, t.clientY - start.y)
      if (!d) return
      handlers.direction(d)
      start = null
    },
    { passive: false },
  )
  document.addEventListener(
    'touchend',
    (e) => {
      if (startsOnControls(e)) return
      e.preventDefault()
      const t = e.changedTouches[0]
      if (!start || !t) return
      const d = swipeDirection(t.clientX - start.x, t.clientY - start.y)
      if (d) handlers.direction(d)
      else if (start.onCanvas) handlers.tap(t.clientX, t.clientY)
      start = null
    },
    { passive: false },
  )
  canvas.addEventListener('click', (e) => handlers.tap(e.clientX, e.clientY))
}
