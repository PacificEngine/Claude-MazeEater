import { DELTA, DIRECTIONS, type Tile } from '../direction'
import { isWalkable, type Maze } from '../maze'

const adjacencies = new WeakMap<Maze, Int32Array>()

export function adjacencyFor(maze: Maze): Int32Array {
  const cached = adjacencies.get(maze)
  if (cached) return cached
  const adjacent = new Int32Array(maze.width * maze.height * 4).fill(-1)
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const i = y * maze.width + x
      DIRECTIONS.forEach((d, h) => {
        const ny = y + DELTA[d].y
        const nx = (x + DELTA[d].x + maze.width) % maze.width
        if (ny >= 0 && ny < maze.height && isWalkable(maze, { x: nx, y: ny }, { throughDoor: false })) {
          adjacent[i * 4 + h] = ny * maze.width + nx
        }
      })
    }
  }
  adjacencies.set(maze, adjacent)
  return adjacent
}

export function tileIndex(maze: Maze, tile: Tile): number {
  return tile.y * maze.width + tile.x
}
