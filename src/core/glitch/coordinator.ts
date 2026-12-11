import type { Tile } from '../direction'
import { tileKey, type Maze, type PassOptions } from '../maze'
import { distancesFrom } from '../paths'

const OUTSIDE_BOX: PassOptions = { throughDoor: false }

export function regroupPoint(maze: Maze, spark: Tile): Tile {
  const dist = distancesFrom(maze, spark, OUTSIDE_BOX)
  let farthest = maze.homeCorners.topLeft
  let farthestSteps = -Infinity
  for (const corner of Object.values(maze.homeCorners)) {
    const steps = dist.get(tileKey(corner)) ?? -1
    if (steps > farthestSteps) {
      farthest = corner
      farthestSteps = steps
    }
  }
  return farthest
}
