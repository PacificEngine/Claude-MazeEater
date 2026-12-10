import type { GameEvent } from './core/game'

type Tone = { at: number; from: number; to: number; seconds: number; wave: OscillatorType; gain: number }

const BIT_GAP_SECONDS = 0.06
const MASTER_GAIN = 0.18

const SOUNDS: Record<Exclude<GameEvent, 'bit'>, Tone[]> = {
  overcharge: [{ at: 0, from: 220, to: 880, seconds: 0.28, wave: 'square', gain: 0.5 }],
  catch: [
    { at: 0, from: 784, to: 784, seconds: 0.07, wave: 'square', gain: 0.5 },
    { at: 0.07, from: 1175, to: 1400, seconds: 0.1, wave: 'square', gain: 0.5 },
  ],
  death: [{ at: 0, from: 640, to: 70, seconds: 0.9, wave: 'triangle', gain: 0.9 }],
  extraLife: [
    { at: 0, from: 587, to: 587, seconds: 0.08, wave: 'square', gain: 0.4 },
    { at: 0.09, from: 740, to: 740, seconds: 0.08, wave: 'square', gain: 0.4 },
    { at: 0.18, from: 1175, to: 1175, seconds: 0.16, wave: 'square', gain: 0.4 },
  ],
  levelClear: [
    { at: 0, from: 392, to: 392, seconds: 0.1, wave: 'triangle', gain: 0.8 },
    { at: 0.11, from: 494, to: 494, seconds: 0.1, wave: 'triangle', gain: 0.8 },
    { at: 0.22, from: 587, to: 587, seconds: 0.1, wave: 'triangle', gain: 0.8 },
    { at: 0.33, from: 784, to: 988, seconds: 0.3, wave: 'triangle', gain: 0.8 },
  ],
  gameOver: [
    { at: 0, from: 330, to: 320, seconds: 0.22, wave: 'square', gain: 0.4 },
    { at: 0.26, from: 262, to: 250, seconds: 0.22, wave: 'square', gain: 0.4 },
    { at: 0.52, from: 196, to: 120, seconds: 0.5, wave: 'square', gain: 0.4 },
  ],
}

function bitTone(high: boolean): Tone {
  const pitch = high ? 990 : 880
  return { at: 0, from: pitch, to: pitch * 1.1, seconds: 0.035, wave: 'triangle', gain: 0.6 }
}

function audioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const w = window as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

export function createAudio(): { play(e: GameEvent): void; setMuted(m: boolean): void; unlock(): void } {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let muted = false
  let lastBitAt = -Infinity
  let bitHigh = false

  function schedule(tones: Tone[]): void {
    if (!ctx || !master) return
    const now = ctx.currentTime
    for (const t of tones) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      const start = now + t.at
      const end = start + t.seconds
      osc.type = t.wave
      osc.frequency.setValueAtTime(t.from, start)
      osc.frequency.exponentialRampToValueAtTime(t.to, end)
      env.gain.setValueAtTime(t.gain, start)
      env.gain.exponentialRampToValueAtTime(0.001, end)
      osc.connect(env).connect(master)
      osc.start(start)
      osc.stop(end + 0.02)
    }
  }

  return {
    play(e) {
      if (muted || !ctx || ctx.state !== 'running') return
      if (e !== 'bit') return schedule(SOUNDS[e])
      if (ctx.currentTime - lastBitAt < BIT_GAP_SECONDS) return
      lastBitAt = ctx.currentTime
      bitHigh = !bitHigh
      schedule([bitTone(bitHigh)])
    },
    setMuted(m) {
      muted = m
    },
    unlock() {
      try {
        if (!ctx) {
          const Ctor = audioContextClass()
          if (!Ctor) return
          ctx = new Ctor()
          master = ctx.createGain()
          master.gain.value = MASTER_GAIN
          master.connect(ctx.destination)
        }
        if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
      } catch {
        ctx = null
        master = null
      }
    },
  }
}
