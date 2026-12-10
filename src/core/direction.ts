export type Direction = 'up' | 'left' | 'down' | 'right'

export type Tile = { x: number; y: number }

export const DIRECTIONS: readonly Direction[] = ['up', 'left', 'down', 'right']

export const DELTA: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  right: { x: 1, y: 0 },
}

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  left: 'right',
  down: 'up',
  right: 'left',
}

export function opposite(d: Direction): Direction {
  return OPPOSITE[d]
}
