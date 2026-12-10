import { DELTA, type Direction, type Tile } from '../direction'
import type { Maze } from '../maze'

export type GlitchId = 'triangle' | 'hexagon' | 'square' | 'diamond'

export const GLITCH_ORDER: GlitchId[] = ['triangle', 'hexagon', 'square', 'diamond']

export const HOME: Record<GlitchId, keyof Maze['homeCorners']> = {
  triangle: 'topRight',
  hexagon: 'topLeft',
  square: 'bottomRight',
  diamond: 'bottomLeft',
}

export type Sight = { spark: Tile; heading: Direction; triangle: Tile }

const SHY_DISTANCE = 8

function ahead(t: Tile, heading: Direction, tiles: number): Tile {
  return { x: t.x + DELTA[heading].x * tiles, y: t.y + DELTA[heading].y * tiles }
}

export function personalityTarget(id: GlitchId, glitchTile: Tile, sight: Sight, maze: Maze): Tile {
  const { spark, heading, triangle } = sight
  switch (id) {
    case 'triangle':
      return spark
    case 'hexagon':
      return ahead(spark, heading, 4)
    case 'square': {
      const pivot = ahead(spark, heading, 2)
      return { x: 2 * pivot.x - triangle.x, y: 2 * pivot.y - triangle.y }
    }
    case 'diamond':
      return Math.hypot(spark.x - glitchTile.x, spark.y - glitchTile.y) > SHY_DISTANCE
        ? spark
        : maze.homeCorners[HOME.diamond]
  }
}
