import { describe, it, expect } from 'vitest'
import { swipeDirection } from '../src/input'

describe('swipeDirection', () => {
  it('turns a swipe into the direction of greater travel and ignores short taps', () => {
    expect(swipeDirection(30, 5)).toBe('right')
    expect(swipeDirection(-3, -40)).toBe('up')
    expect(swipeDirection(10, 10)).toBeNull()
  })
})
