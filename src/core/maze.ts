import { DELTA, DIRECTIONS, type Direction, type Tile } from './direction'

export type Maze = {
  width: number
  height: number
  rows: string[]
  bits: Set<string>
  cells: Set<string>
  sparkStart: Tile
  boxExit: Tile
  boxTiles: Tile[]
  homeCorners: { topLeft: Tile; topRight: Tile; bottomLeft: Tile; bottomRight: Tile }
}

type Grid = Pick<Maze, 'width' | 'height' | 'rows'>

export type PassOptions = { throughDoor: boolean }

export function tileKey(t: Tile): string {
  return `${t.x},${t.y}`
}

function charAt(maze: Grid, t: Tile): string {
  return maze.rows[t.y]?.[t.x] ?? '#'
}

export function isWalkable(maze: Grid, t: Tile, opts: PassOptions): boolean {
  const c = charAt(maze, t)
  if (c === '#') return false
  if (c === 'H' || c === '-') return opts.throughDoor
  return true
}

export function isTunnel(maze: Maze, t: Tile): boolean {
  return charAt(maze, t) === 't'
}

export function neighbour(maze: Maze, t: Tile, d: Direction): Tile {
  const { x, y } = DELTA[d]
  return { x: (t.x + x + maze.width) % maze.width, y: t.y + y }
}

export function exits(maze: Maze, t: Tile, opts: PassOptions): Direction[] {
  return DIRECTIONS.filter(d => isWalkable(maze, neighbour(maze, t, d), opts))
}

export function nearestOpenTile(maze: Grid, target: Tile): Tile {
  const start = {
    x: Math.min(Math.max(target.x, 0), maze.width - 1),
    y: Math.min(Math.max(target.y, 0), maze.height - 1),
  }
  const seen = new Set([tileKey(start)])
  const queue = [start]
  for (const t of queue) {
    if (isWalkable(maze, t, { throughDoor: false })) return t
    for (const d of DIRECTIONS) {
      const n = { x: t.x + DELTA[d].x, y: t.y + DELTA[d].y }
      if (n.x < 0 || n.y < 0 || n.x >= maze.width || n.y >= maze.height) continue
      if (!seen.has(tileKey(n))) {
        seen.add(tileKey(n))
        queue.push(n)
      }
    }
  }
  throw new Error('maze has no open tile')
}

export function parseMaze(rows: string[]): Maze {
  const width = rows[0]?.length ?? 0
  if (rows.some(r => r.length !== width)) throw new Error('maze rows must all have the same length')
  const bits = new Set<string>()
  const cells = new Set<string>()
  const boxTiles: Tile[] = []
  const starts: Tile[] = []
  const exitsFound: Tile[] = []
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const c = row[x]
      const t = { x, y }
      if (c === '.') bits.add(tileKey(t))
      else if (c === 'o') cells.add(tileKey(t))
      else if (c === 'H') boxTiles.push(t)
      else if (c === 'S') starts.push(t)
      else if (c === 'G') exitsFound.push(t)
    }
  })
  const [sparkStart, boxExit] = [starts[0], exitsFound[0]]
  if (starts.length !== 1 || !sparkStart) throw new Error('maze needs exactly one S')
  if (exitsFound.length !== 1 || !boxExit) throw new Error('maze needs exactly one G')
  const height = rows.length
  const grid = { width, height, rows }
  const open = (t: Tile) => nearestOpenTile(grid, t)
  const homeCorners = {
    topLeft: open({ x: 0, y: 0 }),
    topRight: open({ x: width - 1, y: 0 }),
    bottomLeft: open({ x: 0, y: height - 1 }),
    bottomRight: open({ x: width - 1, y: height - 1 }),
  }
  return { width, height, rows, bits, cells, sparkStart, boxExit, boxTiles, homeCorners }
}
