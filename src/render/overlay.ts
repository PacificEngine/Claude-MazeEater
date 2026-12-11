import type { Tile } from '../core/direction'
import type { GameState } from '../core/game'
import type { TrapRole } from '../core/glitch/trap'
import { actorCenter, forEachWrapped } from './actors'
import { COLORS, GLITCH_COLORS, HUD_TOP_ROWS } from './palette'
import { glowText } from './screens'

const ROLE_LABELS: Record<TrapRole['kind'], string> = { chase: 'CHASE', cutOff: 'CUT OFF' }
const OVERLAY_ALPHA = 0.85
const SAFE_AREA_ALPHA = 0.16
const LINE_WIDTH = 0.08
const DASH = 0.25
const CROSSHAIR_RADIUS = 0.28
const CROSSHAIR_ARM = 0.45
const REGROUP_RADIUS = 0.55
const REGROUP_DOT_RADIUS = 0.12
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

function drawTargetLine(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: Tile, color: string, t: number): void {
  const end = center(to)
  strokeIn(ctx, color, t, true)
  ctx.beginPath()
  ctx.moveTo(from.x * t, from.y * t)
  ctx.lineTo(end.x * t, end.y * t)
  ctx.stroke()
}

function drawSafeArea(ctx: CanvasRenderingContext2D, safeArea: Set<string>, t: number): void {
  ctx.save()
  ctx.globalAlpha = SAFE_AREA_ALPHA
  ctx.fillStyle = COLORS.spark
  for (const key of safeArea) {
    const [x, y] = key.split(',').map(Number) as [number, number]
    ctx.fillRect(x * t, y * t, t, t)
  }
  ctx.restore()
}

function drawRegroupMarker(ctx: CanvasRenderingContext2D, tile: Tile, t: number): void {
  const { x, y } = center(tile)
  const r = REGROUP_RADIUS * t
  strokeIn(ctx, COLORS.text, t, false)
  ctx.beginPath()
  ctx.moveTo(x * t, y * t - r)
  ctx.lineTo(x * t + r, y * t)
  ctx.lineTo(x * t, y * t + r)
  ctx.lineTo(x * t - r, y * t)
  ctx.closePath()
  ctx.stroke()
  ctx.fillStyle = COLORS.text
  ctx.beginPath()
  ctx.arc(x * t, y * t, REGROUP_DOT_RADIUS * t, 0, Math.PI * 2)
  ctx.fill()
}

export function drawAiOverlay(ctx: CanvasRenderingContext2D, state: GameState, scale: number): void {
  const t = scale
  const { maze, insight } = state
  ctx.save()
  ctx.translate(0, HUD_TOP_ROWS * t)
  ctx.beginPath()
  ctx.rect(0, 0, maze.width * t, maze.height * t)
  ctx.clip()
  ctx.globalAlpha = OVERLAY_ALPHA
  drawSafeArea(ctx, insight.safeArea, t)
  if (insight.regroup) drawRegroupMarker(ctx, insight.regroup, t)
  for (const g of state.glitches) {
    if (!g.target) continue
    const color = GLITCH_COLORS[g.id]
    drawTargetLine(ctx, actorCenter(g), g.target, color, t)
    drawCrosshair(ctx, g.target, color, t)
  }
  for (const [id, role] of insight.roles) {
    const g = state.glitches.find((o) => o.id === id)
    if (!g) continue
    forEachWrapped(maze, g, (x, y) =>
      glowText(ctx, ROLE_LABELS[role], x * t, (y - ROLE_LABEL_OFFSET) * t, LABEL_SIZE * t, GLITCH_COLORS[id], 'center', t * GLOW),
    )
  }
  ctx.restore()
}
