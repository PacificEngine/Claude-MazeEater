import { expect, it } from 'vitest'
import { DIRECTIONS } from '../../src/core/direction'
import { createGame, steerSparkInGame, stepGame } from '../../src/core/game'
import type { Difficulty } from '../../src/core/glitch/tuning'

const STEPS = 3600
const STEER_EVERY = 30
const SNAPSHOT_EVERY = 60

function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

function playedHash(difficulty: Difficulty): number {
  const state = createGame(difficulty, 3)
  let log = ''
  for (let i = 0; i < STEPS; i++) {
    if (i % STEER_EVERY === 0) steerSparkInGame(state, DIRECTIONS[(i / STEER_EVERY) % 4]!)
    stepGame(state)
    if ((i + 1) % SNAPSHOT_EVERY === 0) {
      const glitches = state.glitches.map((g) => `${g.id}:${g.mode}:${g.tile.x},${g.tile.y}`).join(' ')
      log += `${state.spark.tile.x},${state.spark.tile.y}|${glitches}|${state.score}|${state.lives}|${state.phase}\n`
    }
  }
  return fnv1a(log)
}

it('plays seeded Easy and Medium games exactly as they played before the Hard trap AI', () => {
  expect({ easy: playedHash('easy'), medium: playedHash('medium') }).toEqual({ easy: 470080657, medium: 1349210750 })
})
