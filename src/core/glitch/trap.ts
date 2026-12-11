import { DELTA, type Tile } from '../direction'
import { type Maze, tileKey } from '../maze'
import type { Actor } from '../movement'
import { type ArrivalTimes, glitchArrival, sparkArrival } from './arrival'
import { GLITCH_ORDER, type GlitchId } from './cast'
import { adjacencyFor } from './graph'

export type TrapRole = { kind: 'chase' } | { kind: 'cutOff'; tile: Tile }

export type TrapPlan = { roles: Map<GlitchId, TrapRole>; safeArea: Set<string> }

export type Hunter = { id: GlitchId; actor: Actor & { turningBack: boolean } }

const MAX_SPOTS = 4
const CHASE = -1
const LAST_STAMP = 0xffffffff

type Layout = {
  keys: string[]
  queue: Int32Array
  seen: Uint32Array
  stamp: number
  wins: Uint32Array
  steps: Float64Array
  stepsBack: Float64Array
  sparkTimes: Float64Array
}

const layouts = new WeakMap<Maze, Layout>()

function layoutFor(maze: Maze): Layout {
  const cached = layouts.get(maze)
  if (cached) return cached
  const tiles = maze.width * maze.height
  const keys: string[] = []
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) keys.push(tileKey({ x, y }))
  }
  const layout = {
    keys,
    queue: new Int32Array(tiles),
    seen: new Uint32Array(tiles),
    stamp: 0,
    wins: new Uint32Array(tiles),
    steps: new Float64Array(tiles),
    stepsBack: new Float64Array(tiles),
    sparkTimes: new Float64Array(tiles),
  }
  layouts.set(maze, layout)
  return layout
}

function readTimes(layout: Layout, times: ArrivalTimes, into: Float64Array): void {
  const { keys } = layout
  for (let t = 0; t < keys.length; t++) into[t] = times.get(keys[t]!) ?? Infinity
}

function markSparkWins(layout: Layout, glitchTimes: ArrivalTimes[]): void {
  const { keys, sparkTimes, wins } = layout
  for (let t = 0; t < keys.length; t++) {
    let earliest = Infinity
    for (const times of glitchTimes) earliest = Math.min(earliest, times.get(keys[t]!) ?? Infinity)
    wins[t] = sparkTimes[t]! <= earliest ? 1 : 0
  }
}

function flood(layout: Layout, adjacent: Int32Array, start: number, mask: number, limit: number): number {
  const { queue, seen, wins } = layout
  if (layout.stamp === LAST_STAMP) {
    seen.fill(0)
    layout.stamp = 0
  }
  const stamp = ++layout.stamp
  seen[start] = stamp
  if ((wins[start]! & mask) !== mask) return 0
  queue[0] = start
  let count = 1
  for (let head = 0; head < count; head++) {
    const base = queue[head]! * 4
    for (let d = 0; d < 4; d++) {
      const next = adjacent[base + d]!
      if (next < 0 || seen[next] === stamp) continue
      seen[next] = stamp
      if ((wins[next]! & mask) !== mask) continue
      queue[count++] = next
      if (count > limit) return count
    }
  }
  return count
}

function floodKeys(layout: Layout, count: number): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i < count; i++) out.add(layout.keys[layout.queue[i]!]!)
  return out
}

export function safeArea(maze: Maze, spark: Tile, sparkTimes: ArrivalTimes, glitchTimes: ArrivalTimes[]): Set<string> {
  const layout = layoutFor(maze)
  readTimes(layout, sparkTimes, layout.sparkTimes)
  markSparkWins(layout, glitchTimes)
  return floodKeys(layout, flood(layout, adjacencyFor(maze), spark.y * maze.width + spark.x, 1, Infinity))
}

function borderOf(layout: Layout, adjacent: Int32Array, count: number): number[] {
  const inside = new Set<number>()
  for (let i = 0; i < count; i++) inside.add(layout.queue[i]!)
  const border = new Set<number>()
  for (const tile of inside) {
    for (let d = 0; d < 4; d++) {
      const next = adjacent[tile * 4 + d]!
      if (next >= 0 && !inside.has(next)) border.add(next)
    }
  }
  return [...border].sort((a, b) => a - b)
}

function measureSteps(adjacent: Int32Array, queue: Int32Array, from: number, steps: Float64Array): Float64Array {
  steps.fill(Infinity)
  steps[from] = 0
  queue[0] = from
  let count = 1
  for (let head = 0; head < count; head++) {
    const tile = queue[head]!
    const next = steps[tile]! + 1
    for (let d = 0; d < 4; d++) {
      const to = adjacent[tile * 4 + d]!
      if (to < 0 || steps[to] !== Infinity) continue
      steps[to] = next
      queue[count++] = to
    }
  }
  return steps
}

type Option = { spot: number; target: number; arrive: number; liked: boolean; bit: number }

type Best = { size: number; liked: number; cost: number; picks: Option[] }

export function planTrap(
  maze: Maze,
  spark: Actor,
  sparkTilesPerSecond: number,
  hunters: Hunter[],
  hunterTilesPerSecond: number,
): TrapPlan {
  if (hunters.length === 0) return { roles: new Map(), safeArea: new Set() }
  const layout = layoutFor(maze)
  const adjacent = adjacencyFor(maze)
  const { keys, sparkTimes, wins } = layout
  const width = maze.width
  const start = spark.tile.y * width + spark.tile.x
  const team = [...hunters].sort((a, b) => GLITCH_ORDER.indexOf(a.id) - GLITCH_ORDER.indexOf(b.id))
  readTimes(layout, sparkArrival(maze, spark, sparkTilesPerSecond), sparkTimes)
  const hunterTimes = team.map((h) => glitchArrival(maze, h.actor, hunterTilesPerSecond))
  markSparkWins(layout, hunterTimes)
  const safeCount = flood(layout, adjacent, start, 1, Infinity)
  const current = floodKeys(layout, safeCount)
  const border = borderOf(layout, adjacent, safeCount)

  const heading = DELTA[spark.dir]
  const along = (tile: number): number =>
    heading.x !== 0
      ? ((tile % width) - spark.tile.x) * heading.x
      : (Math.floor(tile / width) - spark.tile.y) * heading.y
  const likes = (id: GlitchId, spot: number): boolean => {
    if (id === 'triangle') return spot === CHASE
    if (spot === CHASE) return false
    if (id === 'hexagon') return along(spot) > 0
    if (id === 'square') return along(spot) < 0
    return true
  }

  const hunterTime = (k: number, tile: number) => hunterTimes[k]!.get(keys[tile]!) ?? Infinity
  const leftAfter = team.map(() => new Map<number, number>())
  for (const spot of border) {
    const steps = measureSteps(adjacent, layout.queue, spot, layout.steps)
    team.forEach((_, k) => {
      const arrive = hunterTime(k, spot)
      if (arrive >= sparkTimes[spot]!) return
      for (let t = 0; t < keys.length; t++) wins[t] = sparkTimes[t]! <= arrive + steps[t]! / hunterTilesPerSecond ? 1 : 0
      leftAfter[k]!.set(spot, flood(layout, adjacent, start, 1, Infinity))
    })
  }

  let bits = 0
  const options = team.map((h, k) => {
    const time = (tile: number) => hunterTime(k, tile)
    const left = leftAfter[k]!
    const spots = [...left.keys()]
      .sort((a, b) => left.get(a)! - left.get(b)! || time(a) - time(b) || a - b)
      .slice(0, MAX_SPOTS)
    return [...spots, CHASE].map((spot): Option => {
      const target = spot === CHASE ? start : spot
      return { spot, target, arrive: time(target), liked: likes(h.id, spot), bit: 1 << bits++ }
    })
  })

  wins.fill(0)
  const everyOption = options.flat()
  for (const target of new Set(everyOption.map((o) => o.target))) {
    const steps = measureSteps(adjacent, layout.queue, target, layout.steps)
    for (const option of everyOption) {
      if (option.target !== target) continue
      for (let t = 0; t < keys.length; t++) {
        if (sparkTimes[t]! <= option.arrive + steps[t]! / hunterTilesPerSecond) wins[t] = wins[t]! | option.bit
      }
    }
  }

  let best: Best = { size: Infinity, liked: -1, cost: Infinity, picks: [] }
  const picks: Option[] = []
  const search = (k: number, mask: number, chasers: number, liked: number, cost: number): void => {
    if (k === team.length) {
      if (chasers === 0) return
      const winsTie = liked > best.liked || (liked === best.liked && cost < best.cost)
      const limit = winsTie ? best.size : best.size - 1
      const size = flood(layout, adjacent, start, mask, limit)
      if (size <= limit) best = { size, liked, cost, picks: [...picks] }
      return
    }
    for (const option of options[k]!) {
      const chase = option.spot === CHASE
      if (!chase && picks.some((p) => p.spot === option.spot)) continue
      picks.push(option)
      search(k + 1, mask | option.bit, chasers + (chase ? 1 : 0), liked + (option.liked ? 1 : 0), cost + option.arrive)
      picks.pop()
    }
  }
  search(0, 0, 0, 0, 0)

  const roles = new Map<GlitchId, TrapRole>()
  team.forEach((h, k) => {
    const spot = best.picks[k]!.spot
    roles.set(h.id, spot === CHASE ? { kind: 'chase' } : { kind: 'cutOff', tile: { x: spot % width, y: Math.floor(spot / width) } })
  })
  return { roles, safeArea: current }
}

export function holdBack(maze: Maze, from: Tile, spark: Tile, steps: number): Tile {
  const layout = layoutFor(maze)
  const adjacent = adjacencyFor(maze)
  const width = maze.width
  const fromSpark = measureSteps(adjacent, layout.queue, spark.y * width + spark.x, layout.steps)
  const fromHunter = measureSteps(adjacent, layout.queue, from.y * width + from.x, layout.stepsBack)
  let farthest = 0
  for (const s of fromSpark) if (s !== Infinity && s > farthest) farthest = s
  const ring = Math.min(steps, farthest)
  let best = -1
  for (let t = 0; t < fromSpark.length; t++) {
    if (fromSpark[t] !== ring) continue
    if (best < 0 || fromHunter[t]! < fromHunter[best]!) best = t
  }
  return best < 0 ? spark : { x: best % width, y: Math.floor(best / width) }
}
