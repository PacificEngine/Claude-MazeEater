import { describe, expect, it } from 'vitest'
import { parseMaze, type Maze } from '../../src/core/maze'
import { tileIndex } from '../../src/core/glitch/graph'
import { sparkReach, steerShadow } from '../../src/core/glitch/shadow'
import type { Choice } from '../../src/core/glitch/steering'

const CORRIDOR = parseMaze(['#######', '#S...G#', '#######'])
const timesIn = (maze: Maze, entries: [number, number, number][]) => {
  const times = new Float64Array(maze.width * maze.height).fill(Infinity)
  for (const [x, y, t] of entries) times[tileIndex(maze, { x, y })] = t
  return times
}
const glitch = { tile: { x: 3, y: 1 }, dir: 'right' as const, progress: 0, moving: true }
const choice: Choice = { maze: CORRIDOR, glitch, options: ['left', 'right'] }
const sparkTimes = timesIn(CORRIDOR, [
  [2, 1, 2],
  [4, 1, 5],
])

describe('Hard frightened steering', () => {
  it('flees while Spark could still reach it', () => {
    const reach = sparkReach(sparkTimes, 10)
    expect(steerShadow(choice, reach, sparkTimes, { x: 1, y: 1 }, [])).toBe('right')
  })

  it("never steps back inside Spark's reach once outside it, even when that is nearer its target", () => {
    const maze = parseMaze(['#######', '#S...G#', '#...###', '#.....#', '#######'])
    const times = timesIn(maze, [
      [3, 2, 1],
      [2, 3, 2],
      [4, 3, 1],
    ])
    const here = { tile: { x: 3, y: 3 }, dir: 'right' as const, progress: 0, moving: true }
    const options: Choice = { maze, glitch: here, options: ['up', 'left', 'right'] }
    expect(steerShadow(options, sparkReach(times, 1.5), times, { x: 3, y: 1 }, [])).toBe('left')
  })
})
