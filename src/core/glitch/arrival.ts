import { DELTA, DIRECTIONS } from '../direction'
import { isTunnel, isWalkable, type Maze } from '../maze'
import type { Actor } from '../movement'

export type ArrivalTimes = Map<string, number>

const HEADINGS = 5
const NONE = 4

type Graph = {
  adjacent: Int32Array
  tunnel: Uint8Array
  dist: Float64Array
  heapTime: Float64Array
  heapState: Int32Array
}

const graphs = new WeakMap<Maze, Graph>()

function graphFor(maze: Maze): Graph {
  const cached = graphs.get(maze)
  if (cached) return cached
  const tiles = maze.width * maze.height
  const adjacent = new Int32Array(tiles * 4).fill(-1)
  const tunnel = new Uint8Array(tiles)
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const i = y * maze.width + x
      tunnel[i] = isTunnel(maze, { x, y }) ? 1 : 0
      DIRECTIONS.forEach((d, h) => {
        const ny = y + DELTA[d].y
        const nx = (x + DELTA[d].x + maze.width) % maze.width
        if (ny >= 0 && ny < maze.height && isWalkable(maze, { x: nx, y: ny }, { throughDoor: false })) {
          adjacent[i * 4 + h] = ny * maze.width + nx
        }
      })
    }
  }
  const graph = {
    adjacent,
    tunnel,
    dist: new Float64Array(tiles * HEADINGS),
    heapTime: new Float64Array(tiles * 4 * HEADINGS + 8),
    heapState: new Int32Array(tiles * 4 * HEADINGS + 8),
  }
  graphs.set(maze, graph)
  return graph
}

class Run {
  size = 0
  constructor(private g: Graph) {
    g.dist.fill(Infinity)
  }

  push(state: number, time: number): void {
    if (time >= this.g.dist[state]!) return
    this.g.dist[state] = time
    const { heapTime, heapState } = this.g
    let i = this.size++
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heapTime[parent]! <= time) break
      heapTime[i] = heapTime[parent]!
      heapState[i] = heapState[parent]!
      i = parent
    }
    heapTime[i] = time
    heapState[i] = state
  }

  pop(): void {
    const { heapTime, heapState } = this.g
    const time = heapTime[--this.size]!
    const state = heapState[this.size]!
    let i = 0
    for (;;) {
      let child = 2 * i + 1
      if (child >= this.size) break
      if (child + 1 < this.size && heapTime[child + 1]! < heapTime[child]!) child++
      if (heapTime[child]! >= time) break
      heapTime[i] = heapTime[child]!
      heapState[i] = heapState[child]!
      i = child
    }
    heapTime[i] = time
    heapState[i] = state
  }

  expandGlitch(tile: number, heading: number, time: number, forced: boolean, cost: number[]): void {
    const { adjacent, tunnel } = this.g
    const base = tile * 4
    if (forced && adjacent[base + heading]! >= 0) {
      this.step(adjacent[base + heading]!, heading, time, cost, tunnel)
      return
    }
    const back = (heading + 2) % 4
    let any = false
    for (let d = 0; d < 4; d++) {
      if (d === back || adjacent[base + d]! < 0) continue
      any = true
      this.step(adjacent[base + d]!, d, time, cost, tunnel)
    }
    if (!any && adjacent[base + back]! >= 0) this.step(adjacent[base + back]!, back, time, cost, tunnel)
  }

  private step(to: number, heading: number, time: number, cost: number[], tunnel: Uint8Array): void {
    this.push(to * HEADINGS + heading, time + cost[tunnel[to]!]!)
  }

  finish(maze: Maze): ArrivalTimes {
    const out: ArrivalTimes = new Map()
    const tiles = maze.width * maze.height
    for (let t = 0; t < tiles; t++) {
      let best = Infinity
      for (let h = 0; h < HEADINGS; h++) best = Math.min(best, this.g.dist[t * HEADINGS + h]!)
      if (best < Infinity) out.set(`${t % maze.width},${Math.floor(t / maze.width)}`, best)
    }
    return out
  }
}

function tileIndex(maze: Maze, a: Actor): number {
  return a.tile.y * maze.width + a.tile.x
}

function aheadIndex(maze: Maze, a: Actor): number {
  const d = DELTA[a.dir]
  return (a.tile.y + d.y) * maze.width + ((a.tile.x + d.x + maze.width) % maze.width)
}

function headingIndex(a: Actor): number {
  return DIRECTIONS.indexOf(a.dir)
}

export function sparkArrival(maze: Maze, spark: Actor, tilesPerSecond: number): ArrivalTimes {
  const v = tilesPerSecond
  const g = graphFor(maze)
  const run = new Run(g)
  const own = tileIndex(maze, spark)
  if (spark.progress === 0) {
    run.push(own * HEADINGS + NONE, 0)
  } else {
    run.push(own * HEADINGS + NONE, spark.progress / v)
    run.push(aheadIndex(maze, spark) * HEADINGS + NONE, (1 - spark.progress) / v)
  }
  const step = 1 / v
  while (run.size > 0) {
    const state = g.heapState[0]!
    const time = g.heapTime[0]!
    run.pop()
    if (time > g.dist[state]!) continue
    const tile = Math.floor(state / HEADINGS)
    for (let d = 0; d < 4; d++) {
      const to = g.adjacent[tile * 4 + d]!
      if (to >= 0) run.push(to * HEADINGS + NONE, time + step)
    }
  }
  return run.finish(maze)
}

export function glitchArrival(
  maze: Maze,
  glitch: Actor & { turningBack: boolean },
  tilesPerSecond: number,
): ArrivalTimes {
  const v = tilesPerSecond
  const g = graphFor(maze)
  const run = new Run(g)
  const cost = [1 / v, 2 / v]
  const own = tileIndex(maze, glitch)
  const heading = headingIndex(glitch)
  run.push(own * HEADINGS + NONE, 0)
  if (glitch.progress === 0) {
    run.expandGlitch(own, heading, 0, glitch.turningBack, cost)
  } else {
    run.push(aheadIndex(maze, glitch) * HEADINGS + heading, (1 - glitch.progress) / v)
  }
  while (run.size > 0) {
    const state = g.heapState[0]!
    const time = g.heapTime[0]!
    run.pop()
    if (time > g.dist[state]!) continue
    const h = state % HEADINGS
    if (h === NONE) continue
    run.expandGlitch(Math.floor(state / HEADINGS), h, time, false, cost)
  }
  return run.finish(maze)
}
