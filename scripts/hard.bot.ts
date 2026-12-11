import { it } from 'vitest'
import { DIRECTIONS, type Direction, type Tile } from '../src/core/direction'
import { createGame, steerSparkInGame, stepGame, STEP_SECONDS, type GameState } from '../src/core/game'
import type { Difficulty } from '../src/core/glitch/tuning'
import { exits, neighbour, tileKey } from '../src/core/maze'
import { occupiedTile } from '../src/core/movement'
import { distancesFrom } from '../src/core/paths'
import { createRng, type Rng } from '../src/core/rng'

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']
const CAP_SECONDS = 120
const SAFE_STEPS = 4
const CELL_GOAL_STEPS = 6
const SECOND_BEST_CHANCE = 0.1
const OUTSIDE_BOX = { throughDoor: false }

function tileFromKey(key: string): Tile {
  const [x = 0, y = 0] = key.split(',').map(Number)
  return { x, y }
}

function nearest(keys: Iterable<string>, dist: Map<string, number>): string | null {
  let best: string | null = null
  let bestDistance = Infinity
  for (const key of keys) {
    const d = dist.get(key)
    if (d !== undefined && d < bestDistance) {
      best = key
      bestDistance = d
    }
  }
  return best
}

function chooseDirection(state: GameState, rng: Rng): Direction | null {
  const { maze, spark } = state
  const options = exits(maze, spark.tile, OUTSIDE_BOX)
  if (options.length === 0) return null

  const threats = state.glitches
    .filter((g) => g.mode === 'active' || g.mode === 'leaving')
    .map((g) => distancesFrom(maze, occupiedTile(maze, g), OUTSIDE_BOX))
  const threatDistance = (tile: Tile) =>
    Math.min(SAFE_STEPS, ...threats.map((dist) => dist.get(tileKey(tile)) ?? SAFE_STEPS))

  const fromSpark = distancesFrom(maze, spark.tile, OUTSIDE_BOX)
  const danger = threatDistance(spark.tile) < SAFE_STEPS
  const cellKey = nearest(state.cells, fromSpark)
  const wantsCell = danger && cellKey !== null && (fromSpark.get(cellKey) ?? Infinity) <= CELL_GOAL_STEPS
  const goalKey = wantsCell ? cellKey : nearest(state.bits, fromSpark)

  const toGoal = goalKey === null ? null : distancesFrom(maze, tileFromKey(goalKey), OUTSIDE_BOX)
  const rank = (d: Direction): [number, number] => {
    const next = neighbour(maze, spark.tile, d)
    return [-threatDistance(next), toGoal?.get(tileKey(next)) ?? Infinity]
  }
  const sameRank = (a: Direction, b: Direction) => rank(a).every((v, i) => v === rank(b)[i])
  const ordered = [...options].sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1])
  const bestGroup = ordered.filter((d) => sameRank(d, ordered[0]!))
  const rest = ordered.filter((d) => !bestGroup.includes(d))
  const takeSecond = rng.next() < SECOND_BEST_CHANCE && rest.length > 0
  const group = takeSecond ? rest.filter((d) => sameRank(d, rest[0]!)) : bestGroup
  return rng.pick(group)
}

function survivalSeconds(difficulty: Difficulty, seed: number, stepTimes: number[]): number {
  const state = createGame(difficulty, seed)
  const rng = createRng(seed)
  let playingSteps = 0
  const maxPlayingSteps = Math.round(CAP_SECONDS / STEP_SECONDS)
  while (playingSteps < maxPlayingSteps) {
    if (state.phase === 'gameOver') break
    const playing = state.phase === 'playing'
    if (playing && state.spark.progress === 0) {
      const dir = chooseDirection(state, rng)
      if (dir) steerSparkInGame(state, dir)
    }
    const started = performance.now()
    const events = stepGame(state)
    stepTimes.push(performance.now() - started)
    if (playing) playingSteps++
    if (events.includes('death')) break
  }
  return playingSteps * STEP_SECONDS
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!
}

it('plays the scripted bot on every difficulty and prints the survival baseline', () => {
  survivalSeconds('hard', 0, [])
  const rows: string[] = []
  let hardStepTimes: number[] = []
  for (const difficulty of DIFFICULTIES) {
    const stepTimes: number[] = []
    const survival = SEEDS.map((seed) => survivalSeconds(difficulty, seed, stepTimes))
    if (difficulty === 'hard') hardStepTimes = stepTimes
    const cells = [mean(survival), median(survival), Math.min(...survival), Math.max(...survival)]
    rows.push(difficulty.padEnd(10) + cells.map((v) => v.toFixed(1).padStart(10)).join(''))
  }
  const header = 'difficulty'.padEnd(10) + ['mean s', 'median s', 'min s', 'max s'].map((h) => h.padStart(10)).join('')
  console.log(['Baseline', header, ...rows].join('\n'))
  console.log(
    `Hard stepGame ms: mean ${mean(hardStepTimes).toFixed(4)}, p99 ${percentile(hardStepTimes, 0.99).toFixed(4)}, worst ${Math.max(...hardStepTimes).toFixed(4)}`,
  )
})
