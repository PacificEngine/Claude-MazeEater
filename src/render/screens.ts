import type { GameState } from '../core/game'
import { GLITCH_ORDER } from '../core/glitch/cast'
import type { Difficulty } from '../core/glitch/tuning'
import { drawGlitch, drawSpark, type Motion } from './actors'
import { COLORS, GLITCH_COLORS, GLITCH_NAMES, HUD_BOTTOM_ROWS, HUD_TOP_ROWS, font } from './palette'

export type Screen = 'title' | 'playing' | 'paused' | 'gameOver'

export type View = {
  scale: number
  screen: Screen
  highScores: Record<Difficulty, number>
  selected: Difficulty
  muted: boolean
  newHigh: boolean
  aiOverlay: boolean
  motion: Motion | null
}

export const TITLE_DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']

const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD' }
const TITLE_ROW_Y = [13.5, 15.9, 18.3]
const TITLE_ROW_HALF_HEIGHT = 1.2
const DIM_TEXT = '#8a7fb0'
const HINT_TEXT = '#c9b8ff'

type Align = CanvasTextAlign

export function glowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: Align = 'center',
  glow = 0,
): void {
  ctx.save()
  ctx.font = font(size)
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = glow
  ctx.fillText(text, x, y)
  ctx.restore()
}

export function titleDifficultyAt(tileY: number): Difficulty | null {
  const i = TITLE_ROW_Y.findIndex((rowY) => Math.abs(tileY - rowY) <= TITLE_ROW_HALF_HEIGHT)
  return TITLE_DIFFICULTIES[i] ?? null
}

export function drawTitle(ctx: CanvasRenderingContext2D, view: View, width: number): void {
  const t = view.scale
  const mid = width / 2
  glowText(ctx, 'SPARK', mid, 3.2 * t, 2.2 * t, COLORS.spark, 'center', t * 0.8)
  glowText(ctx, 'vs THE GLITCHES', mid, 5 * t, 0.95 * t, COLORS.wall, 'center', t * 0.6)
  GLITCH_ORDER.forEach((id, i) => {
    const x = mid + (i - 1.5) * 4.6 * t
    drawGlitch(ctx, id, x, 8.6 * t, t * 1.4, 'down', 'solid')
    glowText(ctx, GLITCH_NAMES[id], x, 10.6 * t, 0.55 * t, GLITCH_COLORS[id])
  })
  TITLE_DIFFICULTIES.forEach((d, i) => drawDifficultyRow(ctx, view, d, TITLE_ROW_Y[i]! * t, width))
  glowText(ctx, 'ARROWS / WASD / SWIPE TO MOVE', mid, 21.3 * t, 0.5 * t, HINT_TEXT)
  glowText(ctx, 'ENTER OR TAP A DIFFICULTY TO START', mid, 22.4 * t, 0.5 * t, HINT_TEXT)
  glowText(ctx, 'P OR ESC TO PAUSE', mid, 23.5 * t, 0.5 * t, HINT_TEXT)
  if (view.muted) glowText(ctx, 'SOUND OFF', mid, 24.6 * t, 0.5 * t, DIM_TEXT)
}

function drawDifficultyRow(ctx: CanvasRenderingContext2D, view: View, d: Difficulty, y: number, width: number): void {
  const t = view.scale
  const selected = d === view.selected
  const left = 3.5 * t
  const right = width - 3.5 * t
  if (selected) {
    ctx.save()
    ctx.strokeStyle = COLORS.wall
    ctx.shadowColor = COLORS.wall
    ctx.shadowBlur = t * 0.6
    ctx.lineWidth = Math.max(1, t * 0.12)
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function') ctx.roundRect(left, y - 0.9 * t, right - left, 1.8 * t, 0.5 * t)
    else ctx.rect(left, y - 0.9 * t, right - left, 1.8 * t)
    ctx.stroke()
    ctx.restore()
    drawSpark(ctx, left - 1.1 * t, y, t, 0.8)
  }
  const color = selected ? COLORS.text : DIM_TEXT
  glowText(ctx, DIFFICULTY_LABELS[d], left + 0.8 * t, y, 0.9 * t, color, 'left', selected ? t * 0.3 : 0)
  glowText(ctx, String(view.highScores[d]), right - 0.8 * t, y, 0.9 * t, selected ? COLORS.bit : DIM_TEXT, 'right')
}

export function drawHud(ctx: CanvasRenderingContext2D, state: GameState, view: View, width: number): void {
  const t = view.scale
  const high = Math.max(view.highScores[state.difficulty], state.score)
  const columns: [string, string, number, Align][] = [
    ['SCORE', String(state.score), 0.6 * t, 'left'],
    ['HIGH', String(high), width / 2, 'center'],
    ['LEVEL', String(state.level), width - 0.6 * t, 'right'],
  ]
  for (const [label, value, x, align] of columns) {
    glowText(ctx, label, x, 0.6 * t, 0.6 * t, COLORS.wall, align, t * 0.4)
    glowText(ctx, value, x, 1.45 * t, 0.85 * t, COLORS.text, align)
  }
  const bottomY = (HUD_TOP_ROWS + state.maze.height + HUD_BOTTOM_ROWS / 2) * t
  for (let i = 0; i < state.lives; i++) drawSpark(ctx, (1.1 + i * 1.2) * t, bottomY, t, 0.75)
  glowText(ctx, DIFFICULTY_LABELS[state.difficulty], width / 2 - 1.5 * t, bottomY, 0.6 * t, HINT_TEXT)
}

export function drawOverlay(ctx: CanvasRenderingContext2D, state: GameState, view: View, width: number): void {
  const t = view.scale
  const top = HUD_TOP_ROWS * t
  const height = state.maze.height * t
  const mid = top + height / 2
  ctx.save()
  ctx.globalAlpha = 0.72
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, top, width, height)
  ctx.restore()
  if (view.screen === 'paused') {
    glowText(ctx, 'PAUSED', width / 2, mid - 0.6 * t, 1.6 * t, COLORS.spark, 'center', t * 0.7)
    glowText(ctx, 'P TO RESUME', width / 2, mid + 1.2 * t, 0.6 * t, HINT_TEXT)
    return
  }
  glowText(ctx, 'GAME OVER', width / 2, mid - 1.2 * t, 1.6 * t, COLORS.wall, 'center', t * 0.7)
  glowText(ctx, `SCORE ${state.score}`, width / 2, mid + 0.6 * t, 0.9 * t, COLORS.text)
  if (view.newHigh) glowText(ctx, 'NEW HIGH SCORE', width / 2, mid + 2 * t, 0.8 * t, COLORS.bit, 'center', t * 0.5)
}
