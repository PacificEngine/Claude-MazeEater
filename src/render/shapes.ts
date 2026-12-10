import type { GlitchId } from '../core/glitch/cast'

type Point = [number, number]

const SQUARE_TILT = (12 * Math.PI) / 180

const OUTLINES: Record<GlitchId, Point[]> = {
  triangle: [
    [0, -1],
    [1, 0.8],
    [-1, 0.8],
  ],
  hexagon: [
    [-1, 0],
    [-0.5, -0.85],
    [0.5, -0.85],
    [1, 0],
    [0.5, 0.85],
    [-0.5, 0.85],
  ],
  square: (
    [
      [-0.8, -0.8],
      [0.8, -0.8],
      [0.8, 0.8],
      [-0.8, 0.8],
    ] as Point[]
  ).map((p) => rotate(p, SQUARE_TILT)),
  diamond: [
    [0, -1],
    [0.9, 0],
    [0, 1],
    [-0.9, 0],
  ],
}

const SPARK_OUTLINE: Point[] = [
  [0, -1],
  [0.95, 0],
  [0, 1],
  [-0.95, 0],
]

function rotate([px, py]: Point, angle: number): Point {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return [px * cos - py * sin, px * sin + py * cos]
}

function polygon(ctx: CanvasRenderingContext2D, points: Point[], x: number, y: number, r: number): void {
  ctx.beginPath()
  points.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(x + px * r, y + py * r)
    else ctx.lineTo(x + px * r, y + py * r)
  })
  ctx.closePath()
}

export function sparkPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  polygon(ctx, SPARK_OUTLINE, x, y, r)
}

export function sparkCorePath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  ctx.arc(x, y, r * 0.3, 0, Math.PI * 2)
}

export function glitchPath(ctx: CanvasRenderingContext2D, id: GlitchId, x: number, y: number, r: number): void {
  polygon(ctx, OUTLINES[id], x, y, r)
}
