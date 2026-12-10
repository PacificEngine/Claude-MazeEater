import { describe, expect, it } from 'vitest'
import { opposite } from '../../src/core/direction'
import { parseMaze, tileKey } from '../../src/core/maze'
import { createGame, createGameFromMaze, stepGame, STEP_SECONDS, type GlitchMode } from '../../src/core/game'
import { waveMode } from '../../src/core/glitch/tuning'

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
})
