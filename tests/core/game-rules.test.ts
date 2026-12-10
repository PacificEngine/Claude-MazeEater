import { describe, expect, it } from 'vitest'
import { parseMaze } from '../../src/core/maze'
import type { Actor } from '../../src/core/movement'
import {
  createGameFromMaze,
  DYING_SECONDS,
  LEVEL_CLEAR_SECONDS,
  STEP_SECONDS,
  stepGame,
  type GameEvent,
  type GameState,
} from '../../src/core/game'
import { tuningFor } from '../../src/core/glitch/tuning'

const ROWS = [
  '#########',
  '#.o.o...#',
  '#.#####.#',
  '#...S...#',
  '####G####',
  '####-####',
  '###HHH###',
  '#########',
]

function gameWithActiveGlitchesAt(...tiles: { x: number; y: number }[]): GameState {
  const state = createGameFromMaze('medium', parseMaze(ROWS), 1)
  state.glitches = tiles.map((tile, i) => ({ ...state.glitches[i]!, tile, mode: 'active' }))
  return state
}

function putAt(actor: Actor, x: number, y: number): void {
  Object.assign(actor, { tile: { x, y }, progress: 0 })
}

function stepFor(state: GameState, seconds: number): GameEvent[] {
  const events: GameEvent[] = []
  for (let i = 0; i < Math.round(seconds / STEP_SECONDS); i++) events.push(...stepGame(state))
  return events
}

describe('game rules', () => {
  it('scores bits and cells and doubles the reward for each Glitch caught in one Overcharge', () => {
    const state = gameWithActiveGlitchesAt({ x: 7, y: 1 }, { x: 7, y: 3 })
    const [first, second] = state.glitches
    putAt(state.spark, 1, 1)
    stepGame(state)
    putAt(state.spark, 2, 1)
    stepGame(state)
    putAt(first!, 2, 1)
    stepGame(state)
    putAt(second!, 2, 1)
    stepGame(state)
    expect(state.score).toBe(10 + 50 + 200 + 400)
  })

  it('restarts Overcharge without resetting the catch chain', () => {
    const state = gameWithActiveGlitchesAt({ x: 7, y: 1 }, { x: 7, y: 3 })
    const [first, second] = state.glitches
    putAt(state.spark, 2, 1)
    stepGame(state)
    putAt(first!, 2, 1)
    stepGame(state)
    state.overchargeLeft = 1
    putAt(state.spark, 4, 1)
    stepGame(state)
    expect(state.overchargeLeft).toBeCloseTo(tuningFor('medium', 1).overchargeSeconds, 1)
    putAt(second!, 4, 1)
    stepGame(state)
    expect(state.score).toBe(50 + 200 + 50 + 400)
  })

  it('counts passing through each other as a touch', () => {
    const state = gameWithActiveGlitchesAt({ x: 3, y: 3 })
    state.spark = { tile: { x: 2, y: 3 }, dir: 'right', progress: 0.45, moving: true, queued: null }
    Object.assign(state.glitches[0]!, { dir: 'left', progress: 0.45, moving: true })
    expect(stepGame(state)).toContain('death')
  })

  it('awards exactly one extra life at 10,000 points', () => {
    const state = gameWithActiveGlitchesAt()
    state.score = 9990
    putAt(state.spark, 1, 1)
    expect(stepGame(state)).toContain('extraLife')
    expect(state.lives).toBe(4)
    state.score = 19995
    putAt(state.spark, 3, 1)
    expect(stepGame(state)).not.toContain('extraLife')
    expect(state.lives).toBe(4)
  })

  it('ends the game after the last life and moves to the next maze after a clear', () => {
    const dying = gameWithActiveGlitchesAt({ x: 4, y: 3 })
    dying.lives = 1
    expect(stepGame(dying)).toContain('death')
    expect(stepFor(dying, DYING_SECONDS)).toContain('gameOver')

    const clearing = gameWithActiveGlitchesAt()
    clearing.bits = new Set(['1,1'])
    clearing.cells = new Set()
    putAt(clearing.spark, 1, 1)
    expect(stepGame(clearing)).toContain('levelClear')
    stepFor(clearing, LEVEL_CLEAR_SECONDS)
    expect(clearing.level).toBe(2)
    expect(clearing.mazeIndex).toBe(1)
  })

  it('respawns Spark after a death with the eaten bits and the score kept', () => {
    const state = gameWithActiveGlitchesAt({ x: 7, y: 3 })
    state.lives = 2
    putAt(state.spark, 1, 1)
    stepGame(state)
    const bits = new Set(state.bits)
    const score = state.score
    putAt(state.glitches[0]!, 1, 1)
    expect(stepGame(state)).toContain('death')
    stepFor(state, DYING_SECONDS)
    expect(state).toMatchObject({ lives: 1, phase: 'playing', score })
    expect(state.spark.tile).toEqual(state.maze.sparkStart)
    expect(state.bits).toEqual(bits)
  })

  it('sends a Glitch reversed on a tile center back the way it came', () => {
    const state = gameWithActiveGlitchesAt({ x: 7, y: 3 })
    state.difficulty = 'hard'
    state.glitches[0]!.dir = 'down'
    putAt(state.spark, 2, 1)
    stepGame(state)
    expect(state.glitches[0]!.dir).toBe('up')
  })
})
