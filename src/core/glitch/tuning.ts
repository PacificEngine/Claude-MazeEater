export type Difficulty = 'easy' | 'medium' | 'hard'

export type Tuning = {
  glitchSpeed: number
  frightenedSpeed: number
  returningSpeed: number
  overchargeSeconds: number
  releaseSeconds: [number, number, number, number]
}

export type WaveMode = 'scatter' | 'chase'

type Row = {
  speed: number
  gain: number
  cap: number
  frightened: number
  overcharge: number
  overchargeFloor: number
  release: [number, number, number, number]
}

const TABLE: Record<Difficulty, Row> = {
  easy: { speed: 0.75, gain: 0.01, cap: 0.85, frightened: 0.5, overcharge: 8, overchargeFloor: 4, release: [0, 4, 8, 12] },
  medium: { speed: 0.9, gain: 0.02, cap: 0.98, frightened: 0.5, overcharge: 6, overchargeFloor: 2, release: [0, 3, 6, 9] },
  hard: { speed: 0.95, gain: 0.02, cap: 1, frightened: 0.6, overcharge: 4, overchargeFloor: 1.5, release: [0, 1.5, 3, 4.5] },
}

const OVERCHARGE_STEP_SECONDS = 0.5
const RETURNING_SPEED = 2

const round2 = (x: number) => Math.round(x * 100) / 100

export function tuningFor(d: Difficulty, level: number): Tuning {
  const row = TABLE[d]
  const levelsGained = level - 1
  return {
    glitchSpeed: Math.min(round2(row.speed + row.gain * levelsGained), row.cap),
    frightenedSpeed: row.frightened,
    returningSpeed: RETURNING_SPEED,
    overchargeSeconds: Math.max(row.overchargeFloor, row.overcharge - OVERCHARGE_STEP_SECONDS * levelsGained),
    releaseSeconds: row.release,
  }
}

export function sparkSpeed(level: number): number {
  return Math.min(round2(8 + 0.2 * (level - 1)), 9)
}

const SCATTER_THEN_CHASE: Record<Difficulty, number[]> = {
  easy: [7, 20],
  medium: [7, 20, 7, 20, 5, 20, 5],
  hard: [3],
}

export function waveMode(d: Difficulty, elapsedSeconds: number): WaveMode {
  const phases = SCATTER_THEN_CHASE[d]
  let t = elapsedSeconds
  if (d === 'easy') {
    t %= phases[0]! + phases[1]!
  }
  for (let i = 0; i < phases.length; i++) {
    if (t < phases[i]!) return i % 2 === 0 ? 'scatter' : 'chase'
    t -= phases[i]!
  }
  return 'chase'
}
