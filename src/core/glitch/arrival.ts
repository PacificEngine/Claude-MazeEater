import { opposite, type Direction, type Tile } from '../direction'
import { exits, isTunnel, neighbour, tileKey, type Maze } from '../maze'
import type { Actor } from '../movement'

export type ArrivalTimes = Map<string, number>

const NO_DOOR = { throughDoor: false }

type State = { tile: Tile; heading: Direction | null; time: number; anyDirection?: boolean }
type Step = { tile: Tile; heading: Direction; cost: number }

function search(seeds: State[], expand: (s: State) => Step[]): ArrivalTimes {
  const settled = new Set<string>()
  const earliest: ArrivalTimes = new Map()
  const open = [...seeds]
  while (open.length > 0) {
    let index = 0
    for (let i = 1; i < open.length; i++) if (open[i]!.time < open[index]!.time) index = i
    const state = open.splice(index, 1)[0]!
    const stateKey = `${tileKey(state.tile)}|${state.heading}`
    if (settled.has(stateKey)) continue
    settled.add(stateKey)
    const key = tileKey(state.tile)
    if (!earliest.has(key)) earliest.set(key, state.time)
    for (const step of expand(state)) {
      open.push({ tile: step.tile, heading: step.heading, time: state.time + step.cost })
    }
  }
  return earliest
}

export function sparkArrival(maze: Maze, spark: Actor, tilesPerSecond: number): ArrivalTimes {
  const v = tilesPerSecond
  const seeds: State[] =
    spark.progress === 0
      ? [{ tile: spark.tile, heading: null, time: 0 }]
      : [
          { tile: spark.tile, heading: null, time: spark.progress / v },
          { tile: neighbour(maze, spark.tile, spark.dir), heading: null, time: (1 - spark.progress) / v },
        ]
  return search(seeds, (s) =>
    exits(maze, s.tile, NO_DOOR).map((d) => ({ tile: neighbour(maze, s.tile, d), heading: d, cost: 1 / v })),
  )
}

export function glitchArrival(
  maze: Maze,
  glitch: Actor & { turningBack: boolean },
  tilesPerSecond: number,
): ArrivalTimes {
  const v = tilesPerSecond
  const expand = (s: State): Step[] => {
    if (s.heading === null) return []
    const all = exits(maze, s.tile, NO_DOOR)
    const forward = all.filter((d) => d !== opposite(s.heading as Direction))
    const dirs = s.anyDirection || forward.length === 0 ? all : forward
    return dirs.map((d) => {
      const tile = neighbour(maze, s.tile, d)
      return { tile, heading: d, cost: (isTunnel(maze, tile) ? 2 : 1) / v }
    })
  }
  const seeds: State[] =
    glitch.progress === 0
      ? [{ tile: glitch.tile, heading: glitch.dir, time: 0, anyDirection: glitch.turningBack }]
      : [
          { tile: glitch.tile, heading: null, time: 0 },
          { tile: neighbour(maze, glitch.tile, glitch.dir), heading: glitch.dir, time: (1 - glitch.progress) / v },
        ]
  return search(seeds, expand)
}
