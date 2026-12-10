import { DIRECTIONS, type Direction, type Tile } from '../direction'
import { isWalkable, nearestOpenTile, neighbour, tileKey, type Maze, type PassOptions } from '../maze'
import type { Actor } from '../movement'
import { distancesFrom } from '../paths'
import type { Rng } from '../rng'

export type Choice = { maze: Maze; glitch: Actor; options: Direction[] }

function squaredDistance(a: Tile, b: Tile): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

export function steerToward(c: Choice, target: Tile): Direction {
  let best = c.options[0]!
  let bestDistance = Infinity
  for (const option of c.options) {
    const d = squaredDistance(neighbour(c.maze, c.glitch.tile, option), target)
    if (d < bestDistance) {
      best = option
      bestDistance = d
    }
  }
  return best
}

export const EASY_TARGET_CHANCE = 0.25

export function steerEasy(c: Choice, target: Tile, rng: Rng): Direction {
  const best = steerToward(c, target)
  const others = c.options.filter((option) => option !== best)
  if (rng.next() < EASY_TARGET_CHANCE || others.length === 0) return best
  return rng.pick(others)
}

export function steerRandom(c: Choice, rng: Rng): Direction {
  return rng.pick(c.options)
}

const OUTSIDE_BOX: PassOptions = { throughDoor: false }

function orderedOptions(c: Choice): Direction[] {
  return DIRECTIONS.filter((d) => c.options.includes(d))
}

function stepsAfter(c: Choice, option: Direction, dist: Map<string, number>): number {
  return dist.get(tileKey(neighbour(c.maze, c.glitch.tile, option))) ?? Infinity
}

export function steerByPath(c: Choice, target: Tile, opts: PassOptions = OUTSIDE_BOX): Direction {
  const goal = opts.throughDoor && isWalkable(c.maze, target, opts) ? target : nearestOpenTile(c.maze, target)
  const dist = distancesFrom(c.maze, goal, opts)
  const options = orderedOptions(c)
  let best = options[0]!
  let bestSteps = Infinity
  for (const option of options) {
    const steps = stepsAfter(c, option, dist)
    if (steps < bestSteps) {
      best = option
      bestSteps = steps
    }
  }
  return best
}

export function steerFlee(c: Choice, spark: Tile, regroup: Tile): Direction {
  const fromSpark = distancesFrom(c.maze, spark, OUTSIDE_BOX)
  const toRegroup = distancesFrom(c.maze, regroup, OUTSIDE_BOX)
  const options = orderedOptions(c)
  let best = options[0]!
  let bestAway = -Infinity
  let bestRegroup = Infinity
  for (const option of options) {
    const away = stepsAfter(c, option, fromSpark)
    const regroupSteps = stepsAfter(c, option, toRegroup)
    if (away > bestAway || (away === bestAway && regroupSteps < bestRegroup)) {
      best = option
      bestAway = away
      bestRegroup = regroupSteps
    }
  }
  return best
}
