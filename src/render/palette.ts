import type { GlitchId } from '../core/glitch/cast'

export const COLORS = {
  background: '#07031a',
  wall: '#ff2bd6',
  door: '#ffb3f0',
  bit: '#fff6a8',
  cell: '#ffffff',
  spark: '#21f6ff',
  text: '#ffffff',
  scanline: '#000000',
  openJunction: '#888888',
}

export const GLITCH_COLORS: Record<GlitchId, string> = {
  triangle: '#ff3355',
  hexagon: '#b14bff',
  square: '#ff8a00',
  diamond: '#39ff88',
}

export const GLITCH_NAMES: Record<GlitchId, string> = {
  triangle: 'TRIANGLE',
  hexagon: 'HEXAGON',
  square: 'SQUARE',
  diamond: 'DIAMOND',
}

export const HUD_TOP_ROWS = 2
export const HUD_BOTTOM_ROWS = 3

export function font(sizePx: number): string {
  return `bold ${Math.max(1, Math.round(sizePx))}px "Courier New", ui-monospace, Menlo, Consolas, monospace`
}
