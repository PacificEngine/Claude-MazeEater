import { DELTA, opposite, type Direction, type Tile } from '../direction'
import { exits, nearestOpenTile, neighbour, tileKey, type Maze, type PassOptions } from '../maze'
import { distancesFrom } from '../paths'
import { GLITCH_ORDER, type GlitchId } from './cast'

export type Role = { kind: 'chase' } | { kind: 'cover'; tile: Tile } | { kind: 'ambush' }

export type EscapeJunction = { via: Direction; tile: Tile; sparkSteps: number }

const OUTSIDE_BOX: PassOptions = { throughDoor: false }
const AMBUSH_LEAD = 4

function walkToJunction(maze: Maze, spark: Tile, via: Direction): EscapeJunction | null {
  const seen = new Set([tileKey(spark)])
  const limit = maze.width * maze.height
  let heading = via
  let tile = neighbour(maze, spark, via)
  for (let steps = 1; steps <= limit; steps++) {
    if (seen.has(tileKey(tile))) return null
    const out = exits(maze, tile, OUTSIDE_BOX)
    if (out.length >= 3) return { via, tile, sparkSteps: steps }
    seen.add(tileKey(tile))
    const onward = out.find((d) => d !== opposite(heading))
    if (!onward) return null
    heading = onward
    tile = neighbour(maze, tile, onward)
  }
  return null
}

export function escapeJunctions(maze: Maze, spark: Tile, heading: Direction): EscapeJunction[] {
  return exits(maze, spark, OUTSIDE_BOX)
    .map((via) => walkToJunction(maze, spark, via))
    .filter((j): j is EscapeJunction => j !== null)
}

export function roleTarget(maze: Maze, role: Role, spark: Tile, heading: Direction): Tile {
  switch (role.kind) {
    case 'chase':
      return spark
    case 'cover':
      return role.tile
    case 'ambush':
      return nearestOpenTile(maze, {
        x: spark.x + DELTA[heading].x * AMBUSH_LEAD,
        y: spark.y + DELTA[heading].y * AMBUSH_LEAD,
      })
  }
}

type Candidate = { role: Role; junction: EscapeJunction | null }

function prefers(id: GlitchId, candidate: Candidate, heading: Direction): boolean {
  const via = candidate.junction?.via
  switch (id) {
    case 'triangle':
      return candidate.role.kind === 'chase'
    case 'hexagon':
      return via === heading
    case 'square':
      return via === opposite(heading)
    case 'diamond':
      return candidate.role.kind === 'cover'
  }
}

type Score = [covered: number, coverCount: number, preferences: number, totalSteps: number]

function better(a: Score, b: Score): boolean {
  if (a[0] !== b[0]) return a[0] > b[0]
  if (a[1] !== b[1]) return a[1] > b[1]
  if (a[2] !== b[2]) return a[2] > b[2]
  return a[3] < b[3]
}

export function assignRoles(
  maze: Maze,
  glitches: { id: GlitchId; tile: Tile }[],
  spark: Tile,
  heading: Direction,
): Map<GlitchId, Role> {
  const team = [...glitches].sort((a, b) => GLITCH_ORDER.indexOf(a.id) - GLITCH_ORDER.indexOf(b.id))
  const junctions = escapeJunctions(maze, spark, heading)
  const ambushTile = roleTarget(maze, { kind: 'ambush' }, spark, heading)
  const candidates: Candidate[] = [
    { role: { kind: 'chase' }, junction: null },
    ...junctions.map((j) => ({ role: { kind: 'cover' as const, tile: j.tile }, junction: j })),
    { role: { kind: 'ambush' }, junction: null },
  ]
  const steps = team.map((g) => {
    const dist = distancesFrom(maze, g.tile, OUTSIDE_BOX)
    return (t: Tile) => dist.get(tileKey(t)) ?? Infinity
  })
  const targetOf = (c: Candidate) => (c.role.kind === 'cover' ? c.role.tile : c.role.kind === 'chase' ? spark : ambushTile)

  const best: { picks: Candidate[]; score: Score | null } = { picks: [], score: null }
  const picked: Candidate[] = []

  const score = (): Score => {
    let covered = 0
    let coverCount = 0
    let preferences = 0
    let totalSteps = 0
    picked.forEach((c, i) => {
      const stepsTo = steps[i]!
      if (c.junction) {
        coverCount++
        if (stepsTo(c.junction.tile) < c.junction.sparkSteps) covered++
      }
      if (prefers(team[i]!.id, c, heading)) preferences++
      totalSteps += stepsTo(targetOf(c))
    })
    return [covered, coverCount, preferences, totalSteps]
  }

  const choose = (i: number, chaseTaken: boolean, coveredTiles: Set<string>) => {
    if (i === team.length) {
      if (!chaseTaken) return
      const s = score()
      if (!best.score || better(s, best.score)) {
        best.picks = [...picked]
        best.score = s
      }
      return
    }
    for (const c of candidates) {
      if (c.role.kind === 'chase' && chaseTaken) continue
      const key = c.role.kind === 'cover' ? tileKey(c.role.tile) : null
      if (key && coveredTiles.has(key)) continue
      picked.push(c)
      if (key) coveredTiles.add(key)
      choose(i + 1, chaseTaken || c.role.kind === 'chase', coveredTiles)
      if (key) coveredTiles.delete(key)
      picked.pop()
    }
  }
  choose(0, false, new Set())

  return new Map(best.picks.map((c, i) => [team[i]!.id, c.role]))
}

export function regroupPoint(maze: Maze, spark: Tile): Tile {
  const dist = distancesFrom(maze, spark, OUTSIDE_BOX)
  let farthest = maze.homeCorners.topLeft
  let farthestSteps = -Infinity
  for (const corner of Object.values(maze.homeCorners)) {
    const steps = dist.get(tileKey(corner)) ?? -1
    if (steps > farthestSteps) {
      farthest = corner
      farthestSteps = steps
    }
  }
  return farthest
}
