import { describe, expect, it } from 'vitest'
import { parseMaze } from '../../src/core/maze'
import { DIRECTIONS } from '../../src/core/direction'
import { personalityTarget, type GlitchId } from '../../src/core/glitch/cast'
import { steerByPath, steerEasy, steerToward, type Choice } from '../../src/core/glitch/steering'
import { createRng } from '../../src/core/rng'

const side = '#'.padEnd(14, '.') + '#'
const maze = parseMaze([
  '#'.repeat(15),
  ...Array.from({ length: 13 }, (_, i) => (i === 0 ? '#S' + '.'.repeat(12) + '#' : i === 1 ? '#G' + '.'.repeat(12) + '#' : side)),
  '#'.repeat(15),
])

const sight = { spark: { x: 5, y: 5 }, heading: 'right' as const, triangle: { x: 3, y: 5 } }

describe('Medium steering', () => {
  it.each<[string, GlitchId, { x: number; y: number }, { x: number; y: number }]>([
    ['Triangle chases Spark', 'triangle', { x: 3, y: 5 }, { x: 5, y: 5 }],
    ['Hexagon ambushes 4 tiles ahead', 'hexagon', { x: 3, y: 5 }, { x: 9, y: 5 }],
    ['Square flanks by doubling the Triangle vector', 'square', { x: 3, y: 5 }, { x: 11, y: 5 }],
    ['Diamond within 8 tiles retreats home', 'diamond', { x: 5, y: 9 }, { x: 1, y: 13 }],
    ['Diamond beyond 8 tiles chases Spark', 'diamond', { x: 13, y: 13 }, { x: 5, y: 5 }],
  ])('sends each Glitch toward its own target on Medium: %s', (_, id, glitchTile, expected) => {
    expect(personalityTarget(id, glitchTile, sight, maze)).toEqual(expected)
  })

  it('breaks ties in the order up, left, down, right', () => {
    const glitch = { tile: { x: 7, y: 7 }, dir: 'right' as const, progress: 0, moving: true }
    expect(steerToward({ maze, glitch, options: [...DIRECTIONS] }, { x: 5, y: 5 })).toBe('up')
  })
})

describe('Easy steering', () => {
  it('follows its target only about a quarter of the time on Easy', () => {
    const glitch = { tile: { x: 7, y: 7 }, dir: 'right' as const, progress: 0, moving: true }
    const choice = { maze, glitch, options: ['up', 'left', 'down'] as const }
    const rng = createRng(1)
    const counts = { up: 0, left: 0, down: 0 }
    const runs = 2000
    for (let i = 0; i < runs; i++) {
      counts[steerEasy({ ...choice, options: [...choice.options] }, { x: 7, y: 1 }, rng) as keyof typeof counts]++
    }
    expect(counts.up / runs).toBeGreaterThanOrEqual(0.22)
    expect(counts.up / runs).toBeLessThanOrEqual(0.28)
    for (const other of [counts.left, counts.down]) {
      expect(other / runs).toBeGreaterThanOrEqual(0.34)
      expect(other / runs).toBeLessThanOrEqual(0.41)
    }
  })
})

describe('Hard steering', () => {
  it("follows the maze's real shortest path instead of the straight-line direction", () => {
    const pathMaze = parseMaze([
      '#######',
      '#.....#',
      '#.###.#',
      '#.#.#.#',
      '#...#.#',
      '#S###G#',
      '#######',
    ])
    const glitch = { tile: { x: 3, y: 4 }, dir: 'left' as const, progress: 0, moving: true }
    const choice: Choice = { maze: pathMaze, glitch, options: ['up', 'left'] }
    const target = { x: 3, y: 1 }
    expect(steerByPath(choice, target)).toBe('left')
    expect(steerToward(choice, target)).toBe('up')
  })
})
