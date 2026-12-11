import { opposite, type Direction, type Tile } from './direction'
import { exits, isTunnel, neighbour, parseMaze, tileKey, type Maze, type PassOptions } from './maze'
import { MAZES } from './mazes'
import { advance, occupiedTile, steerSpark, stepSpark, type Actor, type Spark } from './movement'
import { createRng, type Rng } from './rng'
import { GLITCH_ORDER, HOME, personalityTarget, type GlitchId } from './glitch/cast'
import { sparkArrival, type ArrivalTimes } from './glitch/arrival'
import { shadowTargets, sparkReach, steerShadow } from './glitch/shadow'
import { steerByPath, steerEasy, steerRandom, steerToward, type Choice } from './glitch/steering'
import { holdBack, planTrap, type TrapPlan, type TrapRole } from './glitch/trap'
import { sparkSpeed, tuningFor, waveMode, type Difficulty } from './glitch/tuning'

export const STEP_SECONDS = 1 / 60
export const CATCH_SCORES = [200, 400, 800, 1600]
export const BIT_SCORE = 10
export const CELL_SCORE = 50
export const EXTRA_LIFE_SCORE = 10000
export const START_LIVES = 3
export const DYING_SECONDS = 1.5
export const LEVEL_CLEAR_SECONDS = 2

export type GlitchMode = 'boxed' | 'leaving' | 'active' | 'frightened' | 'returning'

export type Glitch = Actor & { id: GlitchId; mode: GlitchMode; turningBack: boolean; target: Tile | null }

export type GameEvent = 'bit' | 'overcharge' | 'catch' | 'death' | 'extraLife' | 'levelClear' | 'gameOver'

export type Phase = 'playing' | 'dying' | 'levelClear' | 'gameOver'

type StepPlan = {
  team: TrapPlan | null
  reach: Set<string> | null
  sparkTimes: ArrivalTimes | null
  shadow: Map<GlitchId, Tile> | null
  nearSpark: Set<string> | null
}

export type AiInsight = {
  roles: Map<GlitchId, TrapRole['kind']>
  safeArea: Set<string>
  reach: Set<string>
}

export type GameState = {
  difficulty: Difficulty
  level: number
  mazeIndex: number
  maze: Maze
  bits: Set<string>
  cells: Set<string>
  spark: Spark
  glitches: Glitch[]
  score: number
  lives: number
  extraLifeAwarded: boolean
  waveClock: number
  releaseClock: number
  overchargeLeft: number
  catchChain: number
  phase: Phase
  phaseTimer: number
  rng: Rng
  insight: AiInsight
}

const THROUGH_DOOR: PassOptions = { throughDoor: true }
const OUTSIDE_BOX: PassOptions = { throughDoor: false }
const TUNNEL_SLOWDOWN = 0.5
const FLASH_SECONDS = 2
const EPSILON = 1e-9
const NEAR_CUBE_STEPS = 4
const BACK_OFF_STEPS = 2

export function createGameFromMaze(difficulty: Difficulty, maze: Maze, seed: number): GameState {
  return {
    difficulty,
    level: 1,
    mazeIndex: 0,
    maze,
    bits: new Set(maze.bits),
    cells: new Set(maze.cells),
    spark: startSpark(maze),
    glitches: startGlitches(maze),
    score: 0,
    lives: START_LIVES,
    extraLifeAwarded: false,
    waveClock: 0,
    releaseClock: 0,
    overchargeLeft: 0,
    catchChain: 0,
    phase: 'playing',
    phaseTimer: 0,
    rng: createRng(seed),
    insight: emptyInsight(),
  }
}

function emptyInsight(): AiInsight {
  return { roles: new Map(), safeArea: new Set(), reach: new Set() }
}

function startSpark(maze: Maze): Spark {
  return { tile: { ...maze.sparkStart }, dir: 'left', progress: 0, moving: false, queued: null }
}

function startGlitches(maze: Maze): Glitch[] {
  return GLITCH_ORDER.map((id, i) => ({
    id,
    mode: 'boxed',
    tile: { ...maze.boxTiles[i % maze.boxTiles.length]! },
    dir: 'up',
    progress: 0,
    moving: false,
    turningBack: false,
    target: null,
  }))
}

export function createGame(difficulty: Difficulty, seed: number): GameState {
  return createGameFromMaze(difficulty, parseMaze(MAZES[0]!), seed)
}

export function steerSparkInGame(state: GameState, d: Direction): void {
  state.spark = steerSpark(state.maze, state.spark, d)
}

export function overchargeFlashing(state: GameState): boolean {
  return state.overchargeLeft > 0 && state.overchargeLeft <= FLASH_SECONDS
}

export function stepGame(state: GameState): GameEvent[] {
  const events: GameEvent[] = []
  if (state.phase === 'playing') playStep(state, events)
  else if (state.phase !== 'gameOver') runPhaseTimer(state, events)
  return events
}

function playStep(state: GameState, events: GameEvent[]): void {
  const sparkBefore = occupiedTile(state.maze, state.spark)
  const glitchesBefore = state.glitches.map((g) => occupiedTile(state.maze, g))
  moveSpark(state)
  collect(state, events)
  if (state.bits.size === 0 && state.cells.size === 0) {
    events.push('levelClear')
    beginPhase(state, 'levelClear', LEVEL_CLEAR_SECONDS)
    return
  }
  const plan = planStep(state)
  state.insight = buildInsight(plan)
  for (const g of state.glitches) moveGlitch(state, g, plan)
  if (resolveTouches(state, sparkBefore, glitchesBefore, events)) return
  advanceClocks(state)
  refreshTargets(state, plan)
}

function refreshTargets(state: GameState, plan: StepPlan): void {
  const sparkTile = occupiedTile(state.maze, state.spark)
  for (const g of state.glitches) g.target = targetFor(state, g, sparkTile, plan)
}

function collect(state: GameState, events: GameEvent[]): void {
  const key = tileKey(occupiedTile(state.maze, state.spark))
  if (state.bits.delete(key)) {
    events.push('bit')
    addScore(state, BIT_SCORE, events)
  } else if (state.cells.delete(key)) {
    events.push('overcharge')
    addScore(state, CELL_SCORE, events)
    startOvercharge(state)
  }
}

function startOvercharge(state: GameState): void {
  if (state.overchargeLeft <= 0) state.catchChain = 0
  state.overchargeLeft = tuningFor(state.difficulty, state.level).overchargeSeconds
  for (const g of state.glitches) {
    if (g.mode !== 'active') continue
    g.mode = 'frightened'
    reverse(state.maze, g)
  }
}

function addScore(state: GameState, points: number, events: GameEvent[]): void {
  state.score += points
  if (state.extraLifeAwarded || state.score < EXTRA_LIFE_SCORE) return
  state.extraLifeAwarded = true
  state.lives += 1
  events.push('extraLife')
}

function resolveTouches(state: GameState, sparkBefore: Tile, glitchesBefore: Tile[], events: GameEvent[]): boolean {
  const sparkNow = occupiedTile(state.maze, state.spark)
  for (const [i, g] of state.glitches.entries()) {
    const glitchNow = occupiedTile(state.maze, g)
    const swapped = sameTile(sparkNow, glitchesBefore[i]!) && sameTile(sparkBefore, glitchNow)
    if (!sameTile(sparkNow, glitchNow) && !swapped) continue
    if (g.mode === 'frightened') catchGlitch(state, g, events)
    else if (g.mode === 'active' || g.mode === 'leaving') {
      events.push('death')
      beginPhase(state, 'dying', DYING_SECONDS)
      return true
    }
  }
  return false
}

function sameTile(a: Tile, b: Tile): boolean {
  return a.x === b.x && a.y === b.y
}

function catchGlitch(state: GameState, g: Glitch, events: GameEvent[]): void {
  events.push('catch')
  addScore(state, CATCH_SCORES[Math.min(state.catchChain, CATCH_SCORES.length - 1)]!, events)
  state.catchChain += 1
  g.mode = 'returning'
}

function beginPhase(state: GameState, phase: Phase, seconds: number): void {
  state.phase = phase
  state.phaseTimer = seconds
}

function runPhaseTimer(state: GameState, events: GameEvent[]): void {
  state.phaseTimer -= STEP_SECONDS
  if (state.phaseTimer > EPSILON) return
  if (state.phase === 'levelClear') loadNextLevel(state)
  else loseLife(state, events)
}

function loseLife(state: GameState, events: GameEvent[]): void {
  state.lives -= 1
  if (state.lives > 0) {
    resetRound(state)
    return
  }
  events.push('gameOver')
  state.phase = 'gameOver'
}

function loadNextLevel(state: GameState): void {
  state.mazeIndex = state.level % MAZES.length
  state.level += 1
  state.maze = parseMaze(MAZES[state.mazeIndex]!)
  state.bits = new Set(state.maze.bits)
  state.cells = new Set(state.maze.cells)
  resetRound(state)
}

function resetRound(state: GameState): void {
  state.spark = startSpark(state.maze)
  state.glitches = startGlitches(state.maze)
  state.waveClock = 0
  state.releaseClock = 0
  state.overchargeLeft = 0
  state.catchChain = 0
  beginPhase(state, 'playing', 0)
}

function advanceClocks(state: GameState): void {
  state.releaseClock += STEP_SECONDS
  releaseGlitches(state)
  if (state.overchargeLeft > 0) return tickOvercharge(state)
  const before = waveMode(state.difficulty, state.waveClock)
  state.waveClock += STEP_SECONDS
  if (waveMode(state.difficulty, state.waveClock) !== before) {
    for (const g of state.glitches) if (g.mode === 'active') reverse(state.maze, g)
  }
}

function tickOvercharge(state: GameState): void {
  state.overchargeLeft -= STEP_SECONDS
  if (state.overchargeLeft > EPSILON) return
  state.overchargeLeft = 0
  for (const g of state.glitches) if (g.mode === 'frightened') g.mode = 'active'
}

function releaseGlitches(state: GameState): void {
  const { releaseSeconds } = tuningFor(state.difficulty, state.level)
  for (const g of state.glitches) {
    if (g.mode === 'boxed' && state.releaseClock >= releaseSeconds[GLITCH_ORDER.indexOf(g.id)]!) g.mode = 'leaving'
  }
}

function reverse(maze: Maze, g: Glitch): void {
  if (g.progress > 0) {
    g.tile = neighbour(maze, g.tile, g.dir)
    g.progress = 1 - g.progress
  } else {
    g.turningBack = true
  }
  g.dir = opposite(g.dir)
}

function moveSpark(state: GameState): void {
  const { spark } = state
  if (!spark.moving && spark.queued === null) return
  state.spark = stepSpark(state.maze, spark, sparkSpeed(state.level) * STEP_SECONDS)
}

function moveGlitch(state: GameState, g: Glitch, plan: StepPlan): void {
  if (g.mode === 'boxed') return
  const { maze } = state
  const moved = advance(
    maze,
    g,
    glitchTilesThisStep(state, g),
    (actor) => {
      g.tile = actor.tile
      g.dir = actor.dir
      g.progress = actor.progress
      const reformed = arrive(maze, g)
      return chooseDirection(state, g, reformed, plan)
    },
    passFor(g.mode),
  )
  g.tile = moved.tile
  g.dir = moved.dir
  g.progress = moved.progress
  g.moving = moved.moving
}

function glitchTilesThisStep(state: GameState, g: Glitch): number {
  const tuning = tuningFor(state.difficulty, state.level)
  const speed =
    g.mode === 'frightened' ? tuning.frightenedSpeed : g.mode === 'returning' ? tuning.returningSpeed : tuning.glitchSpeed
  const tunnel = isTunnel(state.maze, occupiedTile(state.maze, g)) ? TUNNEL_SLOWDOWN : 1
  return speed * sparkSpeed(state.level) * STEP_SECONDS * tunnel
}

function passFor(mode: GlitchMode): PassOptions {
  return mode === 'leaving' || mode === 'returning' ? THROUGH_DOOR : OUTSIDE_BOX
}

function arrive(maze: Maze, g: Glitch): boolean {
  if (g.mode === 'returning' && maze.boxTiles.some((t) => tileKey(t) === tileKey(g.tile))) {
    g.mode = 'leaving'
    return true
  }
  if (g.mode === 'leaving' && tileKey(g.tile) === tileKey(maze.boxExit)) g.mode = 'active'
  return false
}

function chooseDirection(state: GameState, g: Glitch, reformed: boolean, plan: StepPlan): Direction {
  const { maze, rng } = state
  const legal = exits(maze, g.tile, passFor(g.mode))
  const turningBack = g.turningBack
  g.turningBack = false
  if (turningBack && legal.includes(g.dir)) return g.dir
  const forward = reformed ? legal : legal.filter((d) => d !== opposite(g.dir))
  const options = forward.length > 0 ? forward : [opposite(g.dir)]
  if (options.length === 1) return options[0]!
  const c: Choice = { maze, glitch: g, options }
  const sparkTile = occupiedTile(maze, state.spark)
  const target = targetFor(state, g, sparkTile, plan)
  if (g.mode === 'frightened') return frightenedDirection(state, g, c, target, plan)
  if (g.mode !== 'active' || !target) return steerByPath(c, target ?? maze.boxExit, THROUGH_DOOR)
  if (state.difficulty === 'easy') return steerEasy(c, target, rng)
  if (state.difficulty === 'medium') return steerToward(c, target)
  return steerByPath(c, target)
}

function frightenedDirection(state: GameState, g: Glitch, c: Choice, target: Tile | null, plan: StepPlan): Direction {
  if (!plan.reach || !plan.sparkTimes) return steerRandom(c, state.rng)
  const others = state.glitches.filter((o) => o !== g && o.mode === 'frightened').map((o) => occupiedTile(state.maze, o))
  return steerShadow(c, plan.reach, plan.sparkTimes, target ?? g.tile, others)
}

function targetFor(state: GameState, g: Glitch, sparkTile: Tile, plan: StepPlan): Tile | null {
  const { maze } = state
  switch (g.mode) {
    case 'returning':
      return maze.boxTiles[0]!
    case 'leaving':
      return maze.boxExit
    case 'boxed':
      return null
    case 'frightened':
      return plan.shadow?.get(g.id) ?? null
    case 'active':
      return activeTarget(state, g, sparkTile, plan)
  }
}

function planStep(state: GameState): StepPlan {
  const { maze, spark, level } = state
  const sparkTile = occupiedTile(maze, spark)
  const team = hardTeamPlan(state)
  const nearSpark = team && nearCube(state) ? tilesWithin(maze, sparkTile, BACK_OFF_STEPS) : null
  if (state.difficulty !== 'hard' || state.overchargeLeft <= 0) return { team, reach: null, sparkTimes: null, shadow: null, nearSpark }
  const sparkTimes = sparkArrival(maze, spark, sparkSpeed(level))
  const reach = sparkReach(sparkTimes, state.overchargeLeft)
  const frightened = state.glitches.filter((g) => g.mode === 'frightened')
  const shadow = shadowTargets(maze, frightened.map((g) => ({ id: g.id, tile: occupiedTile(maze, g) })), reach)
  return { team, reach, sparkTimes, shadow, nearSpark }
}

function hardTeamPlan(state: GameState): TrapPlan | null {
  const { maze, spark, difficulty, level } = state
  if (difficulty !== 'hard' || waveMode(difficulty, state.waveClock) === 'scatter') return null
  const hunters = state.glitches.filter((g) => g.mode === 'active').map((g) => ({ id: g.id, actor: g }))
  const sparkTilesPerSecond = sparkSpeed(level)
  const hunterTilesPerSecond = tuningFor(difficulty, level).glitchSpeed * sparkTilesPerSecond
  return planTrap(maze, spark, sparkTilesPerSecond, hunters, hunterTilesPerSecond)
}

export function nearCube(state: GameState): boolean {
  const near = tilesWithin(state.maze, occupiedTile(state.maze, state.spark), NEAR_CUBE_STEPS)
  for (const key of state.cells) if (near.has(key)) return true
  return false
}

function tilesWithin(maze: Maze, from: Tile, steps: number): Set<string> {
  const within = new Set([tileKey(from)])
  let frontier = [from]
  for (let step = 0; step < steps; step++) {
    const next: Tile[] = []
    for (const t of frontier) {
      for (const d of exits(maze, t, OUTSIDE_BOX)) {
        const n = neighbour(maze, t, d)
        if (within.has(tileKey(n))) continue
        within.add(tileKey(n))
        next.push(n)
      }
    }
    frontier = next
  }
  return within
}

function buildInsight({ team, reach }: StepPlan): AiInsight {
  const shaded = reach ?? new Set<string>()
  if (!team) return { ...emptyInsight(), reach: shaded }
  const roles = new Map([...team.roles].map(([id, role]) => [id, role.kind] as const))
  return { roles, safeArea: team.safeArea, reach: shaded }
}

function activeTarget(state: GameState, g: Glitch, sparkTile: Tile, plan: StepPlan): Tile {
  const target = waveTarget(state, g, sparkTile, plan.team)
  if (plan.team?.roles.get(g.id)?.kind === 'cutOff' || !plan.nearSpark?.has(tileKey(target))) return target
  return holdBack(state.maze, occupiedTile(state.maze, g), sparkTile, BACK_OFF_STEPS)
}

function waveTarget(state: GameState, g: Glitch, sparkTile: Tile, team: TrapPlan | null): Tile {
  const { maze, spark, difficulty } = state
  if (waveMode(difficulty, state.waveClock) === 'scatter') return maze.homeCorners[HOME[g.id]]
  if (difficulty === 'hard') {
    const role = team?.roles.get(g.id)
    return role?.kind === 'cutOff' ? role.tile : sparkTile
  }
  const triangle = state.glitches.find((o) => o.id === 'triangle')!
  const sight = { spark: sparkTile, heading: spark.dir, triangle: occupiedTile(maze, triangle) }
  return personalityTarget(g.id, g.tile, sight, maze)
}
