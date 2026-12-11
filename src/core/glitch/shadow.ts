import { DIRECTIONS, type Direction, type Tile } from '../direction'
import { neighbour, type Maze } from '../maze'
import { GLITCH_ORDER, type GlitchId } from './cast'
import type { ArrivalTimes } from './arrival'
import { adjacencyFor } from './graph'
import type { Choice } from './steering'

export const SPREAD_STEPS = 4

const UNREACHABLE = 1e6

type Scratch = {
  keys: string[]
  queue: Int32Array
  inReach: Uint8Array
  own: Int32Array
  taken: Int32Array[]
  toTarget: Int32Array
  toOther: Int32Array
}

const scratches = new WeakMap<Maze, Scratch>()

function scratchFor(maze: Maze): Scratch {
  const cached = scratches.get(maze)
  if (cached) return cached
  const tiles = maze.width * maze.height
  const keys: string[] = []
  for (let i = 0; i < tiles; i++) keys.push(`${i % maze.width},${Math.floor(i / maze.width)}`)
  const scratch = {
    keys,
    queue: new Int32Array(tiles),
    inReach: new Uint8Array(tiles),
    own: new Int32Array(tiles),
    taken: GLITCH_ORDER.map(() => new Int32Array(tiles)),
    toTarget: new Int32Array(tiles),
    toOther: new Int32Array(tiles),
  }
  scratches.set(maze, scratch)
  return scratch
}

function measure(adjacent: Int32Array, queue: Int32Array, from: number, out: Int32Array): void {
  out.fill(-1)
  out[from] = 0
  let head = 0
  let tail = 0
  queue[tail++] = from
  while (head < tail) {
    const tile = queue[head++]!
    for (let h = 0; h < 4; h++) {
      const to = adjacent[tile * 4 + h]!
      if (to < 0 || out[to]! >= 0) continue
      out[to] = out[tile]! + 1
      queue[tail++] = to
    }
  }
}

function indexOf(maze: Maze, tile: Tile): number {
  return tile.y * maze.width + tile.x
}

export function sparkReach(sparkTimes: ArrivalTimes, seconds: number): Set<string> {
  const reach = new Set<string>()
  for (const [key, time] of sparkTimes) if (time <= seconds) reach.add(key)
  return reach
}

export function shadowTargets(
  maze: Maze,
  frightened: { id: GlitchId; tile: Tile }[],
  reach: Set<string>,
): Map<GlitchId, Tile> {
  const adjacent = adjacencyFor(maze)
  const s = scratchFor(maze)
  const tiles = maze.width * maze.height
  for (let t = 0; t < tiles; t++) s.inReach[t] = reach.has(s.keys[t]!) ? 1 : 0
  const rim: number[] = []
  for (let t = 0; t < tiles; t++) {
    if (s.inReach[t]) continue
    for (let h = 0; h < 4; h++) {
      const to = adjacent[t * 4 + h]!
      if (to >= 0 && s.inReach[to]) {
        rim.push(t)
        break
      }
    }
  }
  const targets = new Map<GlitchId, Tile>()
  const takenIndexes: number[] = []
  const ordered = GLITCH_ORDER.map((id) => frightened.find((g) => g.id === id)).filter((g) => g !== undefined)
  for (const g of ordered) {
    measure(adjacent, s.queue, indexOf(maze, g.tile), s.own)
    let best = -1
    let bestSteps = Infinity
    let fallback = -1
    let fallbackSteps = Infinity
    for (const t of rim) {
      const steps = s.own[t]!
      if (steps < 0 || takenIndexes.includes(t)) continue
      if (steps < fallbackSteps) {
        fallback = t
        fallbackSteps = steps
      }
      if (steps >= bestSteps) continue
      if (takenIndexes.some((_, k) => s.taken[k]![t]! <= SPREAD_STEPS && s.taken[k]![t]! >= 0)) continue
      best = t
      bestSteps = steps
    }
    const pick = best >= 0 ? best : fallback
    if (pick < 0) continue
    measure(adjacent, s.queue, pick, s.taken[takenIndexes.length]!)
    takenIndexes.push(pick)
    targets.set(g.id, { x: pick % maze.width, y: Math.floor(pick / maze.width) })
  }
  return targets
}

export function steerShadow(
  c: Choice,
  reach: Set<string>,
  sparkTimes: ArrivalTimes,
  target: Tile,
  others: Tile[],
): Direction {
  const { maze } = c
  const adjacent = adjacencyFor(maze)
  const s = scratchFor(maze)
  const options = DIRECTIONS.filter((d) => c.options.includes(d))
  const nexts = options.map((d) => neighbour(maze, c.glitch.tile, d))
  const outside = nexts.map((n) => !reach.has(s.keys[indexOf(maze, n)]!))
  const anyOutside = outside.includes(true)
  measure(adjacent, s.queue, indexOf(maze, target), s.toTarget)
  const primary = options.map((_, i) => {
    const key = s.keys[indexOf(maze, nexts[i]!)]!
    if (anyOutside) {
      const steps = s.toTarget[indexOf(maze, nexts[i]!)]!
      return outside[i]! ? (steps >= 0 ? steps : UNREACHABLE) : Infinity
    }
    return -(sparkTimes.get(key) ?? Infinity)
  })
  const spread = options.map(() => 0)
  for (const other of others) {
    measure(adjacent, s.queue, indexOf(maze, other), s.toOther)
    nexts.forEach((n, i) => {
      const steps = s.toOther[indexOf(maze, n)]!
      spread[i] = spread[i]! + (steps >= 0 ? steps : UNREACHABLE)
    })
  }
  let best = 0
  for (let i = 1; i < options.length; i++) {
    if (primary[i]! < primary[best]! || (primary[i] === primary[best] && spread[i]! > spread[best]!)) best = i
  }
  return options[best]!
}
