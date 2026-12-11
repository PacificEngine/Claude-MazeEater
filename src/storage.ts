import type { Difficulty } from './core/glitch/tuning'

export type GameSpeed = 'slow' | 'normal' | 'fast'

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>

const SCORES_KEY = 'spark.highScores'
const MUTED_KEY = 'spark.muted'
const AI_OVERLAY_KEY = 'spark.aiOverlay'
const SPEED_KEY = 'spark.speed'
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']

function validScore(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function readScores(store: KeyValueStore | null): Record<Difficulty, number> {
  const scores: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 }
  try {
    const raw = store?.getItem(SCORES_KEY)
    if (!raw) return scores
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return scores
    const record = parsed as Record<string, unknown>
    for (const d of DIFFICULTIES) scores[d] = validScore(record[d])
  } catch {
    return { easy: 0, medium: 0, hard: 0 }
  }
  return scores
}

function readFlag(store: KeyValueStore | null, key: string): boolean {
  try {
    return store?.getItem(key) === 'true'
  } catch {
    return false
  }
}

function writeFlag(store: KeyValueStore | null, key: string, on: boolean): void {
  try {
    store?.setItem(key, on ? 'true' : 'false')
  } catch {
    return
  }
}

function readSpeed(store: KeyValueStore | null): GameSpeed {
  try {
    const raw = store?.getItem(SPEED_KEY)
    return raw === 'slow' || raw === 'fast' ? raw : 'normal'
  } catch {
    return 'normal'
  }
}

export function createSaves(store: KeyValueStore | null) {
  const scores = readScores(store)
  let muted = readFlag(store, MUTED_KEY)
  let aiOverlay = readFlag(store, AI_OVERLAY_KEY)
  let speed = readSpeed(store)

  return {
    highScores(): Record<Difficulty, number> {
      return { ...scores }
    },
    recordScore(d: Difficulty, score: number): boolean {
      if (!(validScore(score) > scores[d])) return false
      scores[d] = score
      try {
        store?.setItem(SCORES_KEY, JSON.stringify(scores))
      } catch {
        return true
      }
      return true
    },
    muted(): boolean {
      return muted
    },
    setMuted(m: boolean): void {
      muted = m
      writeFlag(store, MUTED_KEY, m)
    },
    aiOverlay(): boolean {
      return aiOverlay
    },
    setAiOverlay(on: boolean): void {
      aiOverlay = on
      writeFlag(store, AI_OVERLAY_KEY, on)
    },
    speed(): GameSpeed {
      return speed
    },
    setSpeed(s: GameSpeed): void {
      speed = s
      try {
        store?.setItem(SPEED_KEY, s)
      } catch {
        return
      }
    },
  }
}
