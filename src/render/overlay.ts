import type { Tile } from '../core/direction'
import type { GameState } from '../core/game'
import type { TrapRole } from '../core/glitch/trap'
import type { Maze } from '../core/maze'
import { forEachWrapped, type Point, type Positions } from './actors'
import { COLORS, GLITCH_COLORS, HUD_TOP_ROWS } from './palette'
import { glowText } from './screens'

const ROLE_LABELS: Record<TrapRole['kind'], string> = { chase: 'CHASE', cutOff: 'CUT OFF' }
const OVERLAY_ALPHA = 0.85
const SAFE_AREA_ALPHA = 0.16
const REACH_ALPHA = 0.14
const LINE_WIDTH = 0.08
const DASH = 0.25
const CROSSHAIR_RADIUS = 0.28
const CROSSHAIR_ARM = 0.45
const LABEL_SIZE = 0.55
const ROLE_LABEL_OFFSET = 0.85
const GLOW = 0.3

function center(tile: Tile): { x: number; y: number } {
  return { x: tile.x + 0.5, y: tile.y + 0.5 }
}

function strokeIn(ctx: CanvasRenderingContext2D, color: string, t: number, dashed: boolean): void {
  ctx.strokeStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = t * GLOW
  ctx.lineWidth = Math.max(1, t * LINE_WIDTH)
  ctx.setLineDash(dashed ? [t * DASH, t * DASH] : [])
}

function drawCrosshair(ctx: CanvasRenderingContext2D, tile: Tile, color: string, t: number): void {
  const { x, y } = center(tile)
  strokeIn(ctx, color, t, false)
  ctx.beginPath()
  ctx.arc(x * t, y * t, CROSSHAIR_RADIUS * t, 0, Math.PI * 2)
  ctx.moveTo((x - CROSSHAIR_ARM) * t, y * t)
  ctx.lineTo((x + CROSSHAIR_ARM) * t, y * t)
  ctx.moveTo(x * t, (y - CROSSHAIR_ARM) * t)
  ctx.lineTo(x * t, (y + CROSSHAIR_ARM) * t)
  ctx.stroke()
}

function drawTargetLine(ctx: CanvasRenderingContext2D, from: Point, to: Tile, color: string, t: number): void {
  const end = center(to)
  strokeIn(ctx, color, t, true)
  ctx.beginPath()
  ctx.moveTo(from.x * t, from.y * t)
  ctx.lineTo(end.x * t, end.y * t)
  ctx.stroke()
}

function shadeTiles(ctx: CanvasRenderingContext2D, maze: Maze, tiles: Set<number>, color: string, alpha: number, t: number): void {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  for (const i of tiles) ctx.fillRect((i % maze.width) * t, Math.floor(i / maze.width) * t, t, t)
  ctx.restore()
}

export function drawAiOverlay(ctx: CanvasRenderingContext2D, state: GameState, scale: number, drawn: Positions): void {
  const t = scale
  const { maze, insight } = state
  ctx.save()
  ctx.translate(0, HUD_TOP_ROWS * t)
  ctx.beginPath()
  ctx.rect(0, 0, maze.width * t, maze.height * t)
  ctx.clip()
  ctx.globalAlpha = OVERLAY_ALPHA
  shadeTiles(ctx, maze, insight.safeArea, COLORS.spark, SAFE_AREA_ALPHA, t)
  shadeTiles(ctx, maze, insight.reach, COLORS.text, REACH_ALPHA, t)
  state.glitches.forEach((g, i) => {
    if (!g.target) return
    const color = GLITCH_COLORS[g.id]
    drawTargetLine(ctx, drawn.glitches[i]!, g.target, color, t)
    drawCrosshair(ctx, g.target, color, t)
  })
  for (const [id, role] of insight.roles) {
    const i = state.glitches.findIndex((o) => o.id === id)
    if (i < 0) continue
    forEachWrapped(maze, drawn.glitches[i]!, (x, y) =>
      glowText(ctx, ROLE_LABELS[role], x * t, (y - ROLE_LABEL_OFFSET) * t, LABEL_SIZE * t, GLITCH_COLORS[id], 'center', t * GLOW),
    )
  }
  ctx.restore()
}
