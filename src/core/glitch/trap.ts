import { DELTA, type Tile } from '../direction'
import { neighbour, type Maze } from '../maze'
import { occupiedTile, type Actor } from '../movement'
import { type ArrivalTimes, glitchArrival, sparkArrival } from './arrival'
import { GLITCH_ORDER, type GlitchId } from './cast'
import { adjacencyFor, tileIndex } from './graph'

export type TrapRole = { kind: 'chase' } | { kind: 'cutOff'; tile: Tile }

export type TrapPlan = { roles: Map<GlitchId, TrapRole>; safeArea: Set<number> }

export type Hunter = { id: GlitchId; actor: Actor & { turningBack: boolean } }

const MAX_SPOTS = 4
const CHASE = -1
const LAST_STAMP = 0xffffffff

type Layout = {
  queue: Int32Array
  seen: Uint32Array
  stamp: number
  wins: Uint32Array
  steps: Float64Array
  stepsBack: Float64Array
  sparkTimes: Float64Array
  hunterTimes: Float64Array[]
}

const layouts = new WeakMap<Maze, Layout>()

function layoutFor(maze: Maze): Layout {
  const cached = layouts.get(maze)
  if (cached) return cached
  const tiles = maze.width * maze.height
  const layout = {
    queue: new Int32Array(tiles),
    seen: new Uint32Array(tiles),
    stamp: 0,
    wins: new Uint32Array(tiles),
    steps: new Float64Array(tiles),
    stepsBack: new Float64Array(tiles),
    sparkTimes: new Float64Array(tiles),
    hunterTimes: GLITCH_ORDER.map(() => new Float64Array(tiles)),
  }
  layouts.set(maze, layout)
  return layout
}

function markSparkWins(layout: Layout, sparkTimes: ArrivalTimes, glitchTimes: ArrivalTimes[]): void {
  const { wins } = layout
  for (let t = 0; t < sparkTimes.length; t++) {
    let earliest = Infinity
    for (const times of glitchTimes) earliest = Math.min(earliest, times[t]!)
    wins[t] = sparkTimes[t]! <= earliest ? 1 : 0
  }
}

function nextStamp(layout: Layout): number {
  if (layout.stamp === LAST_STAMP) {
    layout.seen.fill(0)
    layout.stamp = 0
  }
  return ++layout.stamp
}

function flood(layout: Layout, adjacent: Int32Array, seeds: readonly number[], mask: number, limit: number): number {
  const { queue, seen, wins } = layout
  const stamp = nextStamp(layout)
  let count = 0
  for (const seed of seeds) {
    if (seen[seed] === stamp) continue
    seen[seed] = stamp
    if ((wins[seed]! & mask) === mask) queue[count++] = seed
  }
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

function floodTiles(layout: Layout, count: number): Set<number> {
  const out = new Set<number>()
  for (let i = 0; i < count; i++) out.add(layout.queue[i]!)
  return out
}

export function safeArea(maze: Maze, spark: Tile, sparkTimes: ArrivalTimes, glitchTimes: ArrivalTimes[]): Set<number> {
  const layout = layoutFor(maze)
  markSparkWins(layout, sparkTimes, glitchTimes)
  return floodTiles(layout, flood(layout, adjacencyFor(maze), [tileIndex(maze, spark)], 1, Infinity))
}

function borderOf(layout: Layout, adjacent: Int32Array, count: number): number[] {
  const { queue, seen } = layout
  const inside = nextStamp(layout)
  const found = nextStamp(layout)
  for (let i = 0; i < count; i++) seen[queue[i]!] = inside
  const border: number[] = []
  for (let i = 0; i < count; i++) {
    const base = queue[i]! * 4
    for (let d = 0; d < 4; d++) {
      const next = adjacent[base + d]!
      if (next < 0 || seen[next] === inside || seen[next] === found) continue
      seen[next] = found
      border.push(next)
    }
  }
  return border.sort((a, b) => a - b)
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
  const { wins } = layout
  const width = maze.width
  const tiles = width * maze.height
  const leaving = tileIndex(maze, spark.tile)
  const seeds = spark.progress > 0 ? [leaving, tileIndex(maze, neighbour(maze, spark.tile, spark.dir))] : [leaving]
  const anchor = tileIndex(maze, occupiedTile(maze, spark))
  const team = [...hunters].sort((a, b) => GLITCH_ORDER.indexOf(a.id) - GLITCH_ORDER.indexOf(b.id))
  const sparkTimes = sparkArrival(maze, spark, sparkTilesPerSecond, layout.sparkTimes)
  const hunterTimes = team.map((h, k) => glitchArrival(maze, h.actor, hunterTilesPerSecond, layout.hunterTimes[k]))
  markSparkWins(layout, sparkTimes, hunterTimes)
  const safeCount = flood(layout, adjacent, seeds, 1, Infinity)
  const current = floodTiles(layout, safeCount)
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

  const hunterTime = (k: number, tile: number) => hunterTimes[k]![tile]!
  const leftAfter = team.map(() => new Map<number, number>())
  for (const spot of border) {
    const steps = measureSteps(adjacent, layout.queue, spot, layout.steps)
    team.forEach((_, k) => {
      const arrive = hunterTime(k, spot)
      if (arrive >= sparkTimes[spot]!) return
      for (let t = 0; t < tiles; t++) wins[t] = sparkTimes[t]! <= arrive + steps[t]! / hunterTilesPerSecond ? 1 : 0
      leftAfter[k]!.set(spot, flood(layout, adjacent, seeds, 1, Infinity))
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
      const target = spot === CHASE ? anchor : spot
      return { spot, target, arrive: time(target), liked: likes(h.id, spot), bit: 1 << bits++ }
    })
  })

  wins.fill(0)
  const everyOption = options.flat()
  for (const target of new Set(everyOption.map((o) => o.target))) {
    const steps = measureSteps(adjacent, layout.queue, target, layout.steps)
    for (const option of everyOption) {
      if (option.target !== target) continue
      for (let t = 0; t < tiles; t++) {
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
      const size = flood(layout, adjacent, seeds, mask, limit)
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
