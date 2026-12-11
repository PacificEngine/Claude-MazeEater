import { describe, it, expect, vi, afterEach } from 'vitest'
import { bindInput, swipeDirection } from '../src/input'

describe('swipeDirection', () => {
  it('turns a swipe into the direction of greater travel and ignores short taps', () => {
    expect(swipeDirection(30, 5)).toBe('right')
    expect(swipeDirection(-3, -40)).toBe('up')
    expect(swipeDirection(10, 10)).toBeNull()
  })
})

describe('bindInput', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lets Enter activate a focused button instead of confirming', () => {
    class FakeElement {
      closest(selector: string) {
        return selector === 'button' ? this : null
      }
    }
    const keydown: ((e: KeyboardEvent) => void)[] = []
    const target = { addEventListener: (type: string, fn: (e: KeyboardEvent) => void) => type === 'keydown' && keydown.push(fn) }
    vi.stubGlobal('Element', FakeElement)
    vi.stubGlobal('window', target)
    vi.stubGlobal('document', target)
    const confirm = vi.fn()
    bindInput(target as unknown as HTMLCanvasElement, { direction() {}, pause() {}, confirm, tap() {} })
    const enter = { code: 'Enter', target: new FakeElement(), preventDefault: vi.fn() }
    keydown[0]!(enter as unknown as KeyboardEvent)
    expect(confirm).not.toHaveBeenCalled()
    expect(enter.preventDefault).not.toHaveBeenCalled()
  })
})
