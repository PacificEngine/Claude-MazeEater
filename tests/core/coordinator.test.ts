import { describe, expect, it } from 'vitest'
import { parseMaze } from '../../src/core/maze'
import { regroupPoint } from '../../src/core/glitch/coordinator'
import { type Choice, steerByPath, steerFlee, steerToward } from '../../src/core/glitch/steering'

const glitchAt = (x: number, y: number) => ({ tile: { x, y }, dir: 'left' as const, progress: 0, moving: true })

describe('Hard steering', () => {
  it("follows the maze's real shortest path instead of the straight-line direction", () => {
    const maze = parseMaze([
      '#######',
      '#.....#',
      '#.###.#',
      '#.#.#.#',
      '#...#.#',
      '#S###G#',
      '#######',
    ])
    const choice: Choice = { maze, glitch: glitchAt(3, 4), options: ['up', 'left'] }
    const target = { x: 3, y: 1 }
    expect(steerByPath(choice, target)).toBe('left')
    expect(steerToward(choice, target)).toBe('up')
  })

  it('flees away from Spark and toward the shared regroup corner', () => {
    const maze = parseMaze([
      '#######',
      '#.....#',
      '#.#.#.#',
      '#.#S#.#',
      '#.###.#',
      '#.###.#',
      '#####.#',
      '####G.#',
      '#######',
    ])
    const spark = { x: 3, y: 3 }
    const choice: Choice = { maze, glitch: glitchAt(3, 1), options: ['left', 'down', 'right'] }
    expect(steerFlee(choice, spark, regroupPoint(maze, spark))).toBe('right')
  })
})
