import { DELTA } from '../core/direction'
import { DYING_SECONDS, overchargeFlashing, type GameState, type Glitch } from '../core/game'
import type { Maze } from '../core/maze'
import type { Actor } from '../core/movement'
import { drawGlitch, drawSpark, type GlitchLook } from './actors'
import { COLORS, HUD_TOP_ROWS } from './palette'
import { drawHud, drawOverlay, drawTitle, type View } from './screens'

export type { Screen, View } from './screens'

const SCANLINE_ALPHA = 0.08
const FLASH_PERIOD_SECONDS = 0.2
const LEVEL_CLEAR_BLINK_HZ = 4

type Sprites = { scale: number; bit: HTMLCanvasElement; cell: HTMLCanvasElement; scanlines: HTMLCanvasElement }

let sprites: Sprites | null = null
let walls: { maze: Maze; scale: number; image: HTMLCanvasElement } | null = null
let scanlinePattern: { source: HTMLCanvasElement; ctx: CanvasRenderingContext2D; pattern: CanvasPattern | null } | null =
  null

function offscreen(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return [canvas, canvas.getContext('2d')!]
}

function dotSprite(scale: number, radius: number, color: string, glow: number): HTMLCanvasElement {
  const [canvas, ctx] = offscreen(scale, scale)
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = glow * scale
  ctx.beginPath()
  ctx.arc(canvas.width / 2, canvas.height / 2, radius * scale, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}

function scanlineTile(scale: number): HTMLCanvasElement {
  const period = Math.max(3, Math.round(scale / 8))
  const [canvas, ctx] = offscreen(1, period)
  ctx.fillStyle = COLORS.scanline
  ctx.fillRect(0, 0, 1, Math.ceil(period / 2))
  return canvas
}

function spritesFor(scale: number): Sprites {
  if (sprites?.scale === scale) return sprites
  sprites = {
    scale,
    bit: dotSprite(scale, 0.1, COLORS.bit, 0.3),
    cell: dotSprite(scale, 0.26, COLORS.cell, 0.5),
    scanlines: scanlineTile(scale),
  }
  return sprites
}

function isWall(maze: Maze, x: number, y: number): boolean {
  return maze.rows[y]?.[x] === '#'
}

function traceWallSkeleton(ctx: CanvasRenderingContext2D, maze: Maze, t: number, lineWidth: number): void {
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      if (!isWall(maze, x, y)) continue
      const cx = (x + 0.5) * t
      const cy = (y + 0.5) * t
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx + (isWall(maze, x + 1, y) ? t : 0), cy)
      ctx.moveTo(cx, cy)
      ctx.lineTo(cx, cy + (isWall(maze, x, y + 1) ? t : 0))
      if (isWall(maze, x + 1, y) && isWall(maze, x, y + 1) && isWall(maze, x + 1, y + 1)) ctx.rect(cx, cy, t, t)
    }
  }
  ctx.stroke()
  ctx.fill()
}

function renderWalls(maze: Maze, t: number): HTMLCanvasElement {
  const width = maze.width * t
  const height = maze.height * t
  const [band, bandCtx] = offscreen(width, height)
  bandCtx.strokeStyle = COLORS.wall
  bandCtx.fillStyle = COLORS.wall
  traceWallSkeleton(bandCtx, maze, t, t * 0.56)
  bandCtx.globalCompositeOperation = 'destination-out'
  traceWallSkeleton(bandCtx, maze, t, t * 0.56 - 2 * Math.max(1.5, t * 0.09))

  const [image, ctx] = offscreen(width, height)
  ctx.shadowColor = COLORS.wall
  ctx.shadowBlur = t * 0.6
  ctx.drawImage(band, 0, 0)
  ctx.drawImage(band, 0, 0)
  ctx.shadowBlur = 0
  ctx.strokeStyle = COLORS.door
  ctx.lineWidth = Math.max(1, t * 0.14)
  maze.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '-') continue
      ctx.beginPath()
      ctx.moveTo(x * t, (y + 0.5) * t)
      ctx.lineTo((x + 1) * t, (y + 0.5) * t)
      ctx.stroke()
    }
  })
  return image
}

function wallsFor(maze: Maze, scale: number): HTMLCanvasElement {
  if (walls?.maze !== maze || walls.scale !== scale) walls = { maze, scale, image: renderWalls(maze, scale) }
  return walls.image
}

function drawScanlines(ctx: CanvasRenderingContext2D, scale: number): void {
  const source = spritesFor(scale).scanlines
  if (scanlinePattern?.source !== source || scanlinePattern.ctx !== ctx) {
    scanlinePattern = { source, ctx, pattern: ctx.createPattern(source, 'repeat') }
  }
  if (!scanlinePattern.pattern) return
  ctx.save()
  ctx.globalAlpha = SCANLINE_ALPHA
  ctx.fillStyle = scanlinePattern.pattern
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

function forEachWrapped(maze: Maze, a: Actor, draw: (x: number, y: number) => void): void {
  const x = a.tile.x + 0.5 + a.progress * DELTA[a.dir].x
  const y = a.tile.y + 0.5 + a.progress * DELTA[a.dir].y
  draw(x, y)
  if (x + 0.5 > maze.width) draw(x - maze.width, y)
  if (x - 0.5 < 0) draw(x + maze.width, y)
}

function lookFor(state: GameState, g: Glitch): GlitchLook {
  if (g.mode === 'returning') return 'faint'
  if (g.mode !== 'frightened') return 'solid'
  const flashOn = Math.floor(state.overchargeLeft / FLASH_PERIOD_SECONDS) % 2 === 0
  return overchargeFlashing(state) && flashOn ? 'solid' : 'wireframe'
}

function drawBoard(ctx: CanvasRenderingContext2D, state: GameState, t: number): void {
  const { maze } = state
  const { bit, cell } = spritesFor(t)
  ctx.save()
  ctx.translate(0, HUD_TOP_ROWS * t)
  ctx.beginPath()
  ctx.rect(0, 0, maze.width * t, maze.height * t)
  ctx.clip()
  const blinking = state.phase === 'levelClear' && Math.floor(state.phaseTimer * LEVEL_CLEAR_BLINK_HZ) % 2 === 0
  ctx.globalAlpha = blinking ? 0.35 : 1
  ctx.drawImage(wallsFor(maze, t), 0, 0)
  ctx.globalAlpha = 1
  for (const [keys, sprite] of [
    [state.bits, bit],
    [state.cells, cell],
  ] as const) {
    for (const key of keys) {
      const [x, y] = key.split(',').map(Number) as [number, number]
      ctx.drawImage(sprite, x * t + (t - sprite.width) / 2, y * t + (t - sprite.height) / 2)
    }
  }
  if (state.phase === 'playing') {
    for (const g of state.glitches) {
      forEachWrapped(maze, g, (x, y) => drawGlitch(ctx, g.id, x * t, y * t, t, g.dir, lookFor(state, g)))
    }
  }
  if (state.phase !== 'gameOver') {
    const size = state.phase === 'dying' ? Math.max(0, state.phaseTimer / DYING_SECONDS) : 1
    forEachWrapped(maze, state.spark, (x, y) => drawSpark(ctx, x * t, y * t, t, size))
  }
  ctx.restore()
}

export function render(ctx: CanvasRenderingContext2D, state: GameState | null, view: View): void {
  const { width, height } = ctx.canvas
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, width, height)
  if (view.screen === 'title' || !state) {
    drawTitle(ctx, view, width)
  } else {
    drawHud(ctx, state, view, width)
    drawBoard(ctx, state, view.scale)
    if (view.screen !== 'playing') drawOverlay(ctx, state, view, width)
  }
  drawScanlines(ctx, view.scale)
}
