import { DELTA, type Direction } from '../core/direction'
import type { GlitchId } from '../core/glitch/cast'
import type { Maze } from '../core/maze'
import type { Actor } from '../core/movement'
import { COLORS, GLITCH_COLORS } from './palette'
import { glitchPath, sparkCorePath, sparkPath } from './shapes'

export type GlitchLook = 'solid' | 'wireframe' | 'faint'

const ACTOR_RADIUS = 0.44
const EYE_SIZE = 0.15
const EYE_SPREAD = 0.17
const EYE_LOOK = 0.1

export function actorCenter(a: Actor): { x: number; y: number } {
  return { x: a.tile.x + 0.5 + a.progress * DELTA[a.dir].x, y: a.tile.y + 0.5 + a.progress * DELTA[a.dir].y }
}

export function forEachWrapped(maze: Maze, a: Actor, draw: (x: number, y: number) => void): void {
  const { x, y } = actorCenter(a)
  draw(x, y)
  if (x + 0.5 > maze.width) draw(x - maze.width, y)
  if (x - 0.5 < 0) draw(x + maze.width, y)
}

export function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, size = 1): void {
  const r = tile * ACTOR_RADIUS * size
  ctx.save()
  ctx.shadowColor = COLORS.spark
  ctx.shadowBlur = tile * 0.6
  ctx.fillStyle = COLORS.spark
  sparkPath(ctx, x, y, r)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = COLORS.background
  sparkCorePath(ctx, x, y, r)
  ctx.fill()
  ctx.restore()
}

export function drawGlitch(
  ctx: CanvasRenderingContext2D,
  id: GlitchId,
  x: number,
  y: number,
  tile: number,
  dir: Direction,
  look: GlitchLook,
): void {
  const r = tile * ACTOR_RADIUS
  const color = look === 'wireframe' ? COLORS.text : GLITCH_COLORS[id]
  ctx.save()
  ctx.shadowColor = color
  ctx.shadowBlur = look === 'faint' ? 0 : tile * 0.5
  glitchPath(ctx, id, x, y, r)
  if (look === 'solid') {
    ctx.fillStyle = color
    ctx.fill()
  } else {
    ctx.globalAlpha = look === 'faint' ? 0.3 : 1
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, tile * 0.09)
    ctx.lineJoin = 'round'
    ctx.stroke()
  }
  ctx.shadowBlur = 0
  drawEyes(ctx, x, y, tile, dir)
  ctx.restore()
}

function drawEyes(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, dir: Direction): void {
  const size = tile * EYE_SIZE
  const cx = x + DELTA[dir].x * tile * EYE_LOOK
  const cy = y + DELTA[dir].y * tile * EYE_LOOK
  ctx.fillStyle = COLORS.text
  for (const side of [-1, 1]) {
    ctx.fillRect(cx + side * tile * EYE_SPREAD - size / 2, cy - size / 2, size, size)
  }
}
