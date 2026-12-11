import { describe, it, expect } from 'vitest'
import { createSaves, type KeyValueStore } from '../src/storage'

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

describe('saves', () => {
  it('keeps the best score per difficulty across visits', () => {
    const store = memoryStore()
    const first = createSaves(store)
    expect(first.recordScore('medium', 500)).toBe(true)
    expect(first.recordScore('medium', 300)).toBe(false)
    expect(createSaves(store).highScores()).toEqual({ easy: 0, medium: 500, hard: 0 })
  })

  it('remembers the AI overlay setting across visits', () => {
    const store = memoryStore()
    createSaves(store).setAiOverlay(true)
    expect(createSaves(store).aiOverlay()).toBe(true)
  })

  it('remembers the game speed across visits and reads anything else as Normal', () => {
    const store = memoryStore()
    createSaves(store).setSpeed('fast')
    expect(createSaves(store).speed()).toBe('fast')
    store.setItem('spark.speed', 'warp')
    expect(createSaves(store).speed()).toBe('normal')
  })

  it('falls back to defaults when storage is broken', () => {
    const throwing: KeyValueStore = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    const corrupt: KeyValueStore = {
      getItem: (key) => (key === 'spark.highScores' ? '{"easy":"lots"' : null),
      setItem: () => {},
    }
    for (const store of [throwing, corrupt, null]) {
      const saves = createSaves(store)
      expect(saves.highScores()).toEqual({ easy: 0, medium: 0, hard: 0 })
      expect(saves.muted()).toBe(false)
      expect(saves.aiOverlay()).toBe(false)
      expect(saves.speed()).toBe('normal')
      expect(() => saves.recordScore('hard', 10)).not.toThrow()
    }
  })
})
