import { describe, expect, it } from 'vitest'
import type { Direction } from '../../src/core/direction'
import { parseMaze } from '../../src/core/maze'
import { glitchArrival, sparkArrival } from '../../src/core/glitch/arrival'

const CORRIDOR = parseMaze(['#######', '#S...G#', '#######'])
const TUNNEL = parseMaze(['#######', 'tS...Gt', '#######'])
const at = (x: number, dir: Direction, progress = 0, turningBack = false) => ({
  tile: { x, y: 1 },
  dir,
  progress,
  moving: true,
  turningBack,
})

describe('arrival times', () => {
  it('makes a Glitch go round a dead end to reach the tile behind it', () => {
    const times = glitchArrival(CORRIDOR, at(3, 'right'), 1)
    expect(times.get('4,1')).toBe(1)
    expect(times.get('2,1')).toBe(5)
  })

  it('sends a Glitch flagged to turn back along its new heading first', () => {
    const times = glitchArrival(CORRIDOR, at(3, 'left', 0, true), 1)
    expect(times.get('2,1')).toBe(1)
    expect(times.get('4,1')).toBe(5)
  })

  it('slows a Glitch in tunnels and follows the wrap-around', () => {
    const times = glitchArrival(TUNNEL, at(3, 'right'), 1)
    expect(times.get('6,1')).toBe(4)
    expect(times.get('0,1')).toBe(6)
    expect(times.get('1,1')).toBe(7)
  })

  it('lets Spark reverse mid-tile to reach the tile behind it', () => {
    const times = sparkArrival(CORRIDOR, at(3, 'right', 0.5), 2)
    expect(times.get('4,1')).toBe(0.25)
    expect(times.get('3,1')).toBe(0.25)
    expect(times.get('2,1')).toBe(0.75)
  })
})
