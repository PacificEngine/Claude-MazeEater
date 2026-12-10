import { describe, expect, it } from 'vitest'
import { tuningFor, waveMode, type Difficulty, type WaveMode } from '../../src/core/glitch/tuning'

describe('tuning', () => {
  it.each<[Difficulty, number, WaveMode]>([
    ['easy', 6.9, 'scatter'],
    ['easy', 27.1, 'scatter'],
    ['medium', 7.1, 'chase'],
    ['medium', 92, 'chase'],
    ['hard', 2.9, 'scatter'],
    ['hard', 3.1, 'chase'],
  ])('follows each difficulty\'s wave schedule: %s at %fs is %s', (difficulty, seconds, expected) => {
    expect(waveMode(difficulty, seconds)).toBe(expected)
  })

  it('speeds Glitches up per level but never past the cap', () => {
    expect(tuningFor('hard', 1).glitchSpeed).toBe(0.95)
    expect(tuningFor('hard', 10).glitchSpeed).toBe(1)
    expect(tuningFor('medium', 20).overchargeSeconds).toBe(2)
  })
})
