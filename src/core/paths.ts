import type { Tile } from './direction'
import { type Maze, type PassOptions, exits, neighbour, tileKey } from './maze'

export function distancesFrom(maze: Maze, from: Tile, opts: PassOptions): Map<string, number> {
  const dist = new Map<string, number>([[tileKey(from), 0]])
  const queue = [from]
  for (const t of queue) {
    const base = dist.get(tileKey(t)) ?? 0
    for (const d of exits(maze, t, opts)) {
      const n = neighbour(maze, t, d)
      if (!dist.has(tileKey(n))) {
        dist.set(tileKey(n), base + 1)
        queue.push(n)
      }
    }
  }
  return dist
}
