import { describe, expect, it } from 'vitest'
import type { Direction, Tile } from '../../src/core/direction'
import { parseMaze } from '../../src/core/maze'
import { glitchArrival, sparkArrival } from '../../src/core/glitch/arrival'
import type { GlitchId } from '../../src/core/glitch/cast'
import { tileIndex } from '../../src/core/glitch/graph'
import { holdBack, planTrap, safeArea } from '../../src/core/glitch/trap'

const T_JUNCTION = parseMaze([
  '###########',
  '#S.......G#',
  '#####.#####',
  '#####.#####',
  '###########',
])
const hunter = (id: GlitchId, x: number, dir: Direction) =>
  ({ id, actor: { tile: { x, y: 1 }, dir, progress: 0, moving: true, turningBack: false } })
const sparkIn = (x: number, y: number, dir: Direction) => ({ tile: { x, y }, dir, progress: 0, moving: false })

describe('Hard team trap', () => {
  it("bounds Spark's safe area by the tiles a Glitch reaches first, giving ties to Spark", () => {
    const maze = parseMaze(['#########', '#S.....G#', '#########'])
    const spark = sparkArrival(maze, sparkIn(2, 1, 'left'), 1)
    const glitch = glitchArrival(maze, hunter('triangle', 6, 'left').actor, 1)
    expect(safeArea(maze, { x: 2, y: 1 }, spark, [glitch])).toEqual(new Set([1, 2, 3, 4].map((x) => tileIndex(maze, { x, y: 1 }))))
  })

  it('keeps the safe area ahead of Spark when a Glitch close behind wins the tile Spark is leaving', () => {
    const maze = parseMaze(['#########', '#S.....G#', '#########'])
    const spark = { tile: { x: 4, y: 1 }, dir: 'left' as const, progress: 0.75, moving: true }
    const glitch = { id: 'triangle' as const, actor: { tile: { x: 5, y: 1 }, dir: 'left' as const, progress: 0.5, moving: true, turningBack: false } }
    expect(planTrap(maze, spark, 1, [glitch], 1).safeArea).toEqual(new Set([1, 2, 3].map((x) => tileIndex(maze, { x, y: 1 }))))
  })

  it('seals both sides of a dead end with spots each Glitch wins, and never races for one it loses', () => {
    const spark = sparkIn(5, 3, 'up')
    const hunters = [hunter('triangle', 1, 'right'), hunter('hexagon', 9, 'left'), hunter('square', 1, 'right')]
    const plan = planTrap(T_JUNCTION, spark, 1, hunters, 1)
    const sparkTimes = sparkArrival(T_JUNCTION, spark, 1)
    const cutOffs = [...plan.roles].filter(([, r]) => r.kind === 'cutOff') as [GlitchId, { kind: 'cutOff'; tile: Tile }][]
    expect([...plan.roles.values()].some((r) => r.kind === 'chase')).toBe(true)
    for (const [id, role] of cutOffs) {
      const h = hunters.find((o) => o.id === id)!
      const spot = tileIndex(T_JUNCTION, role.tile)
      expect(glitchArrival(T_JUNCTION, h.actor, 1)[spot]!).toBeLessThan(sparkTimes[spot]!)
    }
    expect(cutOffs.some(([, r]) => r.tile.y === 1 && r.tile.x < 5)).toBe(true)
    expect(cutOffs.some(([, r]) => r.tile.y === 1 && r.tile.x > 5)).toBe(true)
  })

  it('has no plan when no Glitch is hunting', () => {
    expect(planTrap(T_JUNCTION, sparkIn(5, 3, 'up'), 1, [], 1)).toEqual({ roles: new Map(), safeArea: new Set() })
  })

  it('holds a Glitch back at a set distance from Spark', () => {
    const maze = parseMaze(['#########', '#S.....G#', '#########'])
    expect(holdBack(maze, { x: 6, y: 1 }, { x: 1, y: 1 }, 2)).toEqual({ x: 3, y: 1 })
    expect(holdBack(maze, { x: 2, y: 1 }, { x: 1, y: 1 }, 2)).toEqual({ x: 3, y: 1 })
  })
})
