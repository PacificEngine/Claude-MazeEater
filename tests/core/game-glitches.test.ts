import { describe, expect, it } from 'vitest'
import { opposite } from '../../src/core/direction'
import { parseMaze, tileKey } from '../../src/core/maze'
import { createGame, createGameFromMaze, nearCube, stepGame, STEP_SECONDS, type GlitchMode } from '../../src/core/game'
import { tileIndex } from '../../src/core/glitch/graph'
import { waveMode } from '../../src/core/glitch/tuning'
import { occupiedTile } from '../../src/core/movement'
import { distancesFrom } from '../../src/core/paths'

const FIRST_CHASE_CHECK_SECONDS = 8

const SPARK_SEALED_AWAY = parseMaze([
  '#############',
  '#.....G.....#',
  '#.#.##-##.#.#',
  '#.#.#HHH#.#.#',
  '#...#####...#',
  '#.#.#####.#.#',
  '#.#..#S#..#.#',
  '#.##.###.##.#',
  '#...........#',
  '#############',
])

describe('Glitch lifecycle', () => {
  it("releases Glitches from the box one at a time on the difficulty's schedule", () => {
    const state = createGame('medium', 1)
    for (let i = 0; i < 186; i++) stepGame(state)
    const modes = Object.fromEntries(state.glitches.map((g) => [g.id, g.mode]))
    expect(modes.triangle).not.toBe('boxed')
    expect(modes.hexagon).not.toBe('boxed')
    expect(modes.square).toBe('boxed')
    expect(modes.diamond).toBe('boxed')
  })

  it.each([
    ['medium', 5],
    ['hard', 1],
  ] as const)('never turns a Glitch back on %s except when the wave mode changes', (difficulty, waveChanges) => {
    const state = createGameFromMaze(difficulty, SPARK_SEALED_AWAY, 7)
    const reversalSteps = new Set<number>()
    const waveChangeSteps = new Set<number>()
    for (let step = 0; step < 60 / STEP_SECONDS; step++) {
      const waveBefore = waveMode(state.difficulty, state.waveClock)
      const dirsBefore = state.glitches.map((g) => (g.mode === 'active' ? g.dir : null))
      stepGame(state)
      if (waveMode(state.difficulty, state.waveClock) !== waveBefore) waveChangeSteps.add(step)
      state.glitches.forEach((g, i) => {
        const before = dirsBefore[i]
        if (g.mode === 'active' && before && g.dir === opposite(before)) reversalSteps.add(step)
      })
    }
    expect(state.phase).toBe('playing')
    expect(waveChangeSteps.size).toBe(waveChanges)
    expect(reversalSteps).toEqual(waveChangeSteps)
  })

  it('sends a caught Glitch home and back into play', () => {
    const state = createGame('medium', 1)
    for (let i = 0; i < 300; i++) stepGame(state)
    const triangle = state.glitches.find((g) => g.id === 'triangle')!
    triangle.mode = 'returning' as GlitchMode
    const boxKeys = new Set(state.maze.boxTiles.map(tileKey))
    let visitedBox = false
    for (let i = 0; i < 600 && triangle.mode !== 'active'; i++) {
      stepGame(state)
      visitedBox ||= boxKeys.has(tileKey(triangle.tile))
    }
    expect(triangle.mode).toBe('active')
    expect(visitedBox).toBe(true)
  })

  it('records the target each Glitch is pursuing on every step, across a wave change', () => {
    const state = createGame('medium', 1)
    const triangle = state.glitches.find((g) => g.id === 'triangle')!
    while (triangle.mode !== 'active') stepGame(state)
    const sparkTile = occupiedTile(state.maze, state.spark)
    const wavesSeen = new Set<string>()
    while (state.phase === 'playing' && state.waveClock < FIRST_CHASE_CHECK_SECONDS) {
      stepGame(state)
      const mode = waveMode(state.difficulty, state.waveClock)
      wavesSeen.add(mode)
      expect(triangle.target).toEqual(mode === 'chase' ? sparkTile : state.maze.homeCorners.topRight)
    }
    expect(wavesSeen).toEqual(new Set(['scatter', 'chase']))
  })

  it("shows the Hard team's roles and Spark's safe area", () => {
    const state = createGame('hard', 1)
    while (state.glitches.filter((g) => g.mode === 'active').length < 2 || waveMode('hard', state.waveClock) !== 'chase') {
      stepGame(state)
    }
    stepGame(state)
    const { roles, safeArea } = state.insight
    const sparkTile = occupiedTile(state.maze, state.spark)
    expect(nearCube(state)).toBe(false)
    expect([...roles.values()]).toContain('chase')
    for (const g of state.glitches.filter((g) => roles.get(g.id) === 'cutOff')) {
      expect(safeArea.has(tileIndex(state.maze, g.target!))).toBe(false)
      expect(g.target).not.toEqual(sparkTile)
    }
    expect(safeArea.has(tileIndex(state.maze, state.spark.tile))).toBe(true)

    for (const g of state.glitches) g.mode = 'frightened'
    state.overchargeLeft = 5
    stepGame(state)
    expect(state.insight.safeArea.size).toBe(0)
    expect(state.insight.roles.size).toBe(0)
    expect(state.insight.reach.size).toBeGreaterThan(0)
  })

  it('backs the Hard chaser off when Spark is next to a cube', () => {
    const maze = parseMaze([
      '#############',
      '#o.S.....G..#',
      '#########-###',
      '########HHH##',
      '#############',
    ])
    const state = createGameFromMaze('hard', maze, 1)
    const chaser = state.glitches[0]!
    Object.assign(chaser, { mode: 'active', tile: { x: 7, y: 1 }, dir: 'left', moving: true })
    state.waveClock = 10
    stepGame(state)
    const sparkTile = occupiedTile(maze, state.spark)
    expect(chaser.target).not.toEqual(sparkTile)
    expect(distancesFrom(maze, chaser.target!, { throughDoor: false }).get(tileKey(sparkTile))).toBe(2)
  })

  it('keeps a Hard cut-off Glitch on its spot when Spark is next to a cube', () => {
    const maze = parseMaze([
      '###############',
      '#...o.S.....G.#',
      '############-##',
      '###########HHH#',
      '###############',
    ])
    const state = createGameFromMaze('hard', maze, 1)
    state.spark = { tile: { x: 6, y: 1 }, dir: 'left', progress: 0, moving: false, queued: null }
    Object.assign(state.glitches[0]!, { mode: 'active', tile: { x: 7, y: 1 }, dir: 'left', moving: true })
    Object.assign(state.glitches[1]!, { mode: 'active', tile: { x: 1, y: 1 }, dir: 'right', moving: true })
    state.waveClock = 10
    stepGame(state)
    const cutOff = state.glitches[0]!
    expect(nearCube(state)).toBe(true)
    expect(state.insight.roles.get(cutOff.id)).toBe('cutOff')
    expect(cutOff.target).toEqual({ x: 7, y: 1 })
    expect(distancesFrom(maze, cutOff.target!, { throughDoor: false }).get(tileKey(occupiedTile(maze, state.spark)))).toBe(1)
  })

  it("spreads frightened Hard Glitches outside Spark's shrinking reach", () => {
    const state = createGame('hard', 1)
    while (state.glitches.filter((g) => g.mode === 'active').length < 2 || waveMode('hard', state.waveClock) !== 'chase') {
      stepGame(state)
    }
    const frightened = state.glitches.filter((g) => g.mode === 'active')
    for (const g of frightened) g.mode = 'frightened'
    state.spark.tile = { ...state.maze.homeCorners.bottomRight }
    state.overchargeLeft = 3
    stepGame(state)
    const { reach } = state.insight
    const targets = frightened.map((g) => g.target!)
    for (const target of targets) expect(reach.has(tileIndex(state.maze, target))).toBe(false)
    expect(new Set(targets.map(tileKey)).size).toBe(targets.length)

    while (state.overchargeLeft >= 1) stepGame(state)
    const shrunk = state.insight.reach.size
    expect(shrunk).toBeLessThan(reach.size)

    state.overchargeLeft = 3
    stepGame(state)
    expect(state.insight.reach.size).toBeGreaterThan(shrunk)
  })
})
