import type { Difficulty } from './core/glitch/tuning'

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>

const SCORES_KEY = 'spark.highScores'
const MUTED_KEY = 'spark.muted'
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

export function createSaves(store: KeyValueStore | null) {
  const scores = readScores(store)
  let muted = false
  try {
    muted = store?.getItem(MUTED_KEY) === 'true'
  } catch {
    muted = false
  }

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
      try {
        store?.setItem(MUTED_KEY, m ? 'true' : 'false')
      } catch {
        return
      }
    },
  }
}
