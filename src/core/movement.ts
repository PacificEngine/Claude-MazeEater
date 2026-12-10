import { opposite, type Direction, type Tile } from './direction'
import { isWalkable, neighbour, type Maze, type PassOptions } from './maze'

export type Actor = { tile: Tile; dir: Direction; progress: number; moving: boolean }

export type Spark = Actor & { queued: Direction | null }

const EPSILON = 1e-9
const SPARK_PASS: PassOptions = { throughDoor: false }

export function occupiedTile(maze: Maze, a: Actor): Tile {
  return a.progress < 0.5 ? a.tile : neighbour(maze, a.tile, a.dir)
}

export function advance(
  maze: Maze,
  a: Actor,
  tilesThisStep: number,
  chooseAtTile: (a: Actor) => Direction | null,
  opts: PassOptions,
): Actor {
  let actor = { ...a }
  let remaining = tilesThisStep
  while (remaining > EPSILON) {
    if (actor.progress === 0) {
      const dir = chooseAtTile(actor)
      if (dir === null || !isWalkable(maze, neighbour(maze, actor.tile, dir), opts)) {
        return { ...actor, moving: false }
      }
      actor = { ...actor, dir, moving: true }
    }
    const travelled = Math.min(remaining, 1 - actor.progress)
    remaining -= travelled
    const progress = actor.progress + travelled
    actor =
      progress >= 1 - EPSILON
        ? { ...actor, tile: neighbour(maze, actor.tile, actor.dir), progress: 0 }
        : { ...actor, progress }
  }
  return actor
}

export function steerSpark(maze: Maze, s: Spark, d: Direction): Spark {
  if (s.moving && d === opposite(s.dir)) {
    if (s.progress === 0) return { ...s, dir: d, queued: null }
    return { ...s, tile: neighbour(maze, s.tile, s.dir), dir: d, progress: 1 - s.progress, queued: null }
  }
  return { ...s, queued: d }
}

export function sparkChoice(maze: Maze, s: Spark): { dir: Direction | null; queued: Direction | null } {
  const open = (d: Direction) => isWalkable(maze, neighbour(maze, s.tile, d), SPARK_PASS)
  if (s.queued !== null && open(s.queued)) return { dir: s.queued, queued: null }
  return { dir: s.moving && open(s.dir) ? s.dir : null, queued: s.queued }
}

export function stepSpark(maze: Maze, s: Spark, tilesThisStep: number): Spark {
  let queued = s.queued
  const moved = advance(
    maze,
    s,
    tilesThisStep,
    actor => {
      const choice = sparkChoice(maze, { ...actor, queued })
      queued = choice.queued
      return choice.dir
    },
    SPARK_PASS,
  )
  return { ...moved, queued }
}
