import { describe, expect, it } from 'vitest'
import type { Direction } from '../../src/core/direction'
import { parseMaze } from '../../src/core/maze'
import { glitchArrival, sparkArrival } from '../../src/core/glitch/arrival'
import { tileIndex } from '../../src/core/glitch/graph'

const CORRIDOR = parseMaze(['#######', '#S...G#', '#######'])
const TUNNEL = parseMaze(['#######', 'tS...Gt', '#######'])
const at = (x: number, dir: Direction, progress = 0, turningBack = false) => ({
  tile: { x, y: 1 },
  dir,
  progress,
  moving: true,
  turningBack,
})
const onRow = (x: number) => tileIndex(CORRIDOR, { x, y: 1 })

describe('arrival times', () => {
  it('makes a Glitch go round a dead end to reach the tile behind it', () => {
    const times = glitchArrival(CORRIDOR, at(3, 'right'), 1)
    expect(times[onRow(4)]).toBe(1)
    expect(times[onRow(2)]).toBe(5)
  })

  it('sends a Glitch flagged to turn back along its new heading first', () => {
    const times = glitchArrival(CORRIDOR, at(3, 'left', 0, true), 1)
    expect(times[onRow(2)]).toBe(1)
    expect(times[onRow(4)]).toBe(5)
  })

  it('slows a Glitch in tunnels and follows the wrap-around', () => {
    const times = glitchArrival(TUNNEL, at(3, 'right'), 1)
    expect(times[onRow(6)]).toBe(4)
    expect(times[onRow(0)]).toBe(6)
    expect(times[onRow(1)]).toBe(7)
  })

  it('lets Spark reverse mid-tile to reach the tile behind it', () => {
    const times = sparkArrival(CORRIDOR, at(3, 'right', 0.5), 2)
    expect(times[onRow(4)]).toBe(0.25)
    expect(times[onRow(3)]).toBe(0.25)
    expect(times[onRow(2)]).toBe(0.75)
  })
})
