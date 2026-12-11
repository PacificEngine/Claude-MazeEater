import { it } from 'vitest'
import { DIRECTIONS, opposite, type Direction, type Tile } from '../src/core/direction'
import { createGame, steerSparkInGame, stepGame, STEP_SECONDS, type GameState } from '../src/core/game'
import { glitchArrival, sparkArrival } from '../src/core/glitch/arrival'
import { safeArea } from '../src/core/glitch/trap'
import { sparkSpeed, tuningFor, waveMode, type Difficulty } from '../src/core/glitch/tuning'
import { exits, neighbour, tileKey } from '../src/core/maze'
import { occupiedTile } from '../src/core/movement'
import { distancesFrom } from '../src/core/paths'
import { createRng, type Rng } from '../src/core/rng'

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']
const CAP_SECONDS = 120
const FULL_GAME_CAP_SECONDS = 1200
const WARM_UP_SEED = 1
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

type Bot = { name: string; decide: (state: GameState, rng: Rng) => Direction | null; everyTile: boolean }

function greedyDirection(state: GameState, rng: Rng): Direction | null {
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

function upcomingTile(state: GameState): Tile {
  const { spark } = state
  return spark.progress === 0 ? spark.tile : neighbour(state.maze, spark.tile, spark.dir)
}

function evasiveDirection(state: GameState, rng: Rng): Direction | null {
  const { maze, spark } = state
  const at = upcomingTile(state)
  const v = sparkSpeed(state.level)
  const hunterTilesPerSecond = tuningFor(state.difficulty, state.level).glitchSpeed * v
  const margin = 0.5 / v + 0.5 / hunterTilesPerSecond
  const glitchTimes = state.glitches
    .filter((g) => g.mode === 'active' || g.mode === 'leaving')
    .map((g) => new Map([...glitchArrival(maze, g, hunterTilesPerSecond)].map(([key, t]) => [key, t - margin])))
  const earliestGlitch = (key: string) => Math.min(Infinity, ...glitchTimes.map((times) => times.get(key) ?? Infinity))
  const toAt = spark.progress === 0 ? 0 : (1 - spark.progress) / v
  const back = spark.moving ? opposite(spark.dir) : null
  const rate = (dir: Direction, next: Tile, offset: number) => {
    const fromNext = sparkArrival(maze, { tile: next, dir, progress: 0, moving: false }, v)
    const sparkTimes = new Map([...fromNext].map(([key, t]) => [key, t + offset]))
    const toBits = distancesFrom(maze, next, OUTSIDE_BOX)
    const bitKey = nearest(state.bits, toBits)
    return {
      dir,
      area: safeArea(maze, next, sparkTimes, glitchTimes).size,
      bitSteps: bitKey === null ? Infinity : toBits.get(bitKey)!,
    }
  }
  const atIsSafe = toAt <= earliestGlitch(tileKey(at))
  const forward = atIsSafe
    ? exits(maze, at, OUTSIDE_BOX)
        .filter((dir) => dir !== back)
        .map((dir) => rate(dir, neighbour(maze, at, dir), toAt + 1 / v))
    : []
  const cornered = forward.every((r) => r.area === 0)
  const turnBack =
    cornered && back !== null
      ? [spark.progress === 0 ? rate(back, neighbour(maze, at, back), 1 / v) : rate(back, spark.tile, spark.progress / v)]
      : []
  const ranked = [...forward, ...turnBack]
  if (ranked.length === 0) return null
  const largest = Math.max(...ranked.map((r) => r.area))
  const safest = ranked.filter((r) => r.area === largest)
  const closest = Math.min(...safest.map((r) => r.bitSteps))
  return rng.pick(safest.filter((r) => r.bitSteps === closest)).dir
}

const BOTS: Bot[] = [
  { name: 'greedy', decide: greedyDirection, everyTile: false },
  { name: 'evasive', decide: evasiveDirection, everyTile: true },
]

function inChase(state: GameState): boolean {
  return state.phase === 'playing' && state.overchargeLeft <= 0 && waveMode(state.difficulty, state.waveClock) === 'chase'
}

type Tally = { overcharges: number; catches: number }

function play(
  difficulty: Difficulty,
  seed: number,
  bot: Bot,
  stepTimes: number[] | null,
  untilGameOver: boolean,
  tally: Tally | null = null,
): number {
  const state = createGame(difficulty, seed)
  const rng = createRng(seed)
  let chaseSteps = 0
  let playingSteps = 0
  let decidedAt: string | null = null
  const maxChaseSteps = Math.round(CAP_SECONDS / STEP_SECONDS)
  const maxPlayingSteps = Math.round(FULL_GAME_CAP_SECONDS / STEP_SECONDS)
  while (state.phase !== 'gameOver' && playingSteps < maxPlayingSteps && (untilGameOver || chaseSteps < maxChaseSteps)) {
    const playing = state.phase === 'playing'
    const upcoming = playing ? tileKey(upcomingTile(state)) : null
    if (playing && bot.everyTile) {
      if (upcoming !== decidedAt || !state.spark.moving) {
        const dir = bot.decide(state, rng)
        if (dir) steerSparkInGame(state, dir)
        decidedAt = tileKey(upcomingTile(state))
      }
    } else if (playing && state.spark.progress === 0) {
      const dir = bot.decide(state, rng)
      if (dir) steerSparkInGame(state, dir)
    }
    const chasing = inChase(state)
    const started = performance.now()
    const events = stepGame(state)
    stepTimes?.push(performance.now() - started)
    if (tally) {
      tally.overcharges += events.filter((e) => e === 'overcharge').length
      tally.catches += events.filter((e) => e === 'catch').length
    }
    if (playing) playingSteps++
    if (chasing) chaseSteps++
    if (events.includes('death') && !untilGameOver) break
  }
  return chaseSteps * STEP_SECONDS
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

it('plays both scripted bots on every difficulty and prints Chase time until the first death', () => {
  for (const bot of BOTS) play('hard', WARM_UP_SEED, bot, null, true)
  const header = 'bot'.padEnd(9) + 'difficulty'.padEnd(10) + ['mean s', 'median s', 'min s', 'max s'].map((h) => h.padStart(10)).join('')
  const rows: string[] = []
  const hardStepTimes: number[] = []
  const hardSeeds: string[] = []
  const tally: Tally = { overcharges: 0, catches: 0 }
  for (const bot of BOTS) {
    for (const difficulty of DIFFICULTIES) {
      const stepTimes = difficulty === 'hard' ? hardStepTimes : null
      const counting = difficulty === 'hard' && bot.name === 'greedy' ? tally : null
      const chase = SEEDS.map((seed) => play(difficulty, seed, bot, stepTimes, false, counting))
      if (difficulty === 'hard') hardSeeds.push(bot.name.padEnd(9) + chase.map((v) => v.toFixed(1)).join(' '))
      const cells = [mean(chase), median(chase), Math.min(...chase), Math.max(...chase)]
      rows.push(bot.name.padEnd(9) + difficulty.padEnd(10) + cells.map((v) => v.toFixed(1).padStart(10)).join(''))
    }
  }
  console.log(['Chase seconds until the first death', header, ...rows].join('\n'))
  console.log(['Hard Chase seconds per seed ' + SEEDS.join(' '), ...hardSeeds].join('\n'))
  console.log(
    `Hard greedy catches per Overcharge: ${(tally.catches / tally.overcharges).toFixed(3)} (${tally.catches} catches over ${tally.overcharges} Overcharges)`,
  )
  console.log(
    `Hard stepGame ms: mean ${mean(hardStepTimes).toFixed(4)}, p99 ${percentile(hardStepTimes, 0.99).toFixed(4)}, worst ${Math.max(...hardStepTimes).toFixed(4)}`,
  )
})
