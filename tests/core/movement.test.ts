import { describe, expect, it } from 'vitest'
import { advance, stepSpark, steerSpark, type Spark } from '../../src/core/movement'
import { parseMaze } from '../../src/core/maze'

const maze = parseMaze([
  '#######',
  '#S....#',
  '#.###.#',
  '#....G#',
  '#######',
])

const spark = (over: Partial<Spark>): Spark => ({
  tile: { x: 1, y: 1 },
  dir: 'right',
  progress: 0,
  moving: true,
  queued: null,
  ...over,
})

describe('Spark movement', () => {
  it('takes a turn pressed early at the next intersection where it opens', () => {
    let s = steerSpark(maze, spark({ tile: { x: 2, y: 1 } }), 'down')
    for (let i = 0; i < 40 && s.dir !== 'down'; i++) s = stepSpark(maze, s, 0.25)
    expect(s.dir).toBe('down')
    expect(s.tile).toEqual({ x: 5, y: 1 })
  })

  it('reverses immediately on the opposite direction', () => {
    const s = steerSpark(maze, spark({ progress: 0.3 }), 'left')
    expect(s.dir).toBe('left')
    expect(s.progress).toBeCloseTo(0.7)
    expect(s.tile).toEqual({ x: 2, y: 1 })
  })

  it('waits at a wall and takes the queued turn once it opens', () => {
    let s = spark({ tile: { x: 5, y: 1 }, queued: 'up' })
    for (let i = 0; i < 5; i++) s = stepSpark(maze, s, 0.5)
    expect(s).toMatchObject({ moving: false, progress: 0, queued: 'up' })
    s = stepSpark(maze, steerSpark(maze, s, 'left'), 0.5)
    expect(s.dir).toBe('left')
    expect(s.moving).toBe(true)
  })

  it('stays put when stopped and the queued direction is blocked', () => {
    let s = spark({ tile: { x: 5, y: 1 }, dir: 'left', moving: false, queued: 'up' })
    for (let i = 0; i < 5; i++) s = stepSpark(maze, s, 0.5)
    expect(s).toMatchObject({ tile: { x: 5, y: 1 }, progress: 0, queued: 'up' })
  })
})

describe('advance', () => {
  it('crosses a tile center within one step', () => {
    const a = advance(maze, { tile: { x: 1, y: 1 }, dir: 'right', progress: 0.8, moving: true }, 0.5, a => a.dir, { throughDoor: false })
    expect(a.tile).toEqual({ x: 2, y: 1 })
    expect(a.progress).toBeCloseTo(0.3)
  })
})
