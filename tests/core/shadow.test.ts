import { describe, expect, it } from 'vitest'
import { parseMaze } from '../../src/core/maze'
import { sparkReach, steerShadow } from '../../src/core/glitch/shadow'
import type { Choice } from '../../src/core/glitch/steering'

const CORRIDOR = parseMaze(['#######', '#S...G#', '#######'])
const glitch = { tile: { x: 3, y: 1 }, dir: 'right' as const, progress: 0, moving: true }
const choice: Choice = { maze: CORRIDOR, glitch, options: ['left', 'right'] }
const sparkTimes = new Map([
  ['2,1', 2],
  ['4,1', 5],
])

describe('Hard frightened steering', () => {
  it('flees while Spark could still reach it', () => {
    const reach = sparkReach(sparkTimes, 10)
    expect(steerShadow(choice, reach, sparkTimes, { x: 1, y: 1 }, [])).toBe('right')
  })

  it("never steps back inside Spark's reach once outside it", () => {
    const reach = sparkReach(sparkTimes, 3)
    expect(reach.has('2,1')).toBe(true)
    expect(steerShadow(choice, reach, sparkTimes, { x: 1, y: 1 }, [])).toBe('right')
  })
})
