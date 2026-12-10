import { expect, it } from 'vitest'
import { exits, isWalkable, neighbour, parseMaze } from '../../src/core/maze'
import { distancesFrom } from '../../src/core/paths'
import { MAZES } from '../../src/core/mazes'

const tiny = [
  '#######',
  '#S...o#',
  't.###.t',
  '#..G..#',
  '###-###',
  '###H###',
  '#######',
]

it('wraps through the side tunnel to the opposite edge', () => {
  const m = parseMaze(tiny)
  expect(neighbour(m, { x: 0, y: 2 }, 'left')).toEqual({ x: 6, y: 2 })
})

it('counts the tunnel as a shortcut', () => {
  const m = parseMaze(tiny)
  const d = distancesFrom(m, { x: 1, y: 2 }, { throughDoor: false })
  expect(d.get('5,2')).toBe(3)
})

it('keeps only Glitches leaving or returning able to cross the box door', () => {
  const m = parseMaze(tiny)
  expect(exits(m, { x: 3, y: 3 }, { throughDoor: false })).not.toContain('down')
  expect(exits(m, { x: 3, y: 3 }, { throughDoor: true })).toContain('down')
})

it('rejects layouts without exactly one start and one box exit', () => {
  expect(() => parseMaze(['###', '#S#', '###'])).toThrow()
})

it.each(MAZES.map((rows, i) => [i, rows] as const))('lets Spark reach every collectible in maze %i', (_i, rows) => {
  const m = parseMaze(rows)
  const reach = distancesFrom(m, m.sparkStart, { throughDoor: false })
  for (const k of [...m.bits, ...m.cells]) expect(reach.has(k)).toBe(true)
})

it.each(MAZES.map((rows, i) => [i, rows] as const))('has a 21 by 23 symmetric layout with 4 cells and a 4 tile box in maze %i', (_i, rows) => {
  const m = parseMaze(rows)
  expect([m.width, m.height, m.cells.size, m.boxTiles.length]).toEqual([21, 23, 4, 4])
  for (const r of rows) expect(r).toBe([...r].reverse().join(''))
  expect(isWalkable(m, { x: m.boxExit.x, y: m.boxExit.y + 1 }, { throughDoor: true })).toBe(true)
})

it.each(MAZES.map((rows, i) => [i, rows] as const))('has no dead ends in maze %i', (_i, rows) => {
  const m = parseMaze(rows)
  const box = new Set(m.boxTiles.map(t => `${t.x},${t.y}`))
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      const t = { x, y }
      if (isWalkable(m, t, { throughDoor: false }) && !box.has(`${x},${y}`)) {
        expect(exits(m, t, { throughDoor: false }).length).toBeGreaterThanOrEqual(2)
      }
    }
  }
})

it.each(MAZES.map((rows, i) => [i, rows] as const))('lets a Glitch path from every box tile to the door in maze %i', (_i, rows) => {
  const m = parseMaze(rows)
  for (const h of m.boxTiles) {
    expect(distancesFrom(m, h, { throughDoor: true }).has(`${m.boxExit.x},${m.boxExit.y}`)).toBe(true)
  }
})
