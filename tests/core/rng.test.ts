import { expect, it } from 'vitest'
import { createRng } from '../../src/core/rng'

it('replays the same sequence for the same seed so AI tests are deterministic', () => {
  const a = createRng(42), b = createRng(42)
  const seqA = Array.from({ length: 5 }, () => a.next())
  expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA)
  expect(seqA.every(v => v >= 0 && v < 1)).toBe(true)
})
