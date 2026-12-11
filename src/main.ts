import { createAudio } from './audio'
import type { Direction } from './core/direction'
import { createGame, steerSparkInGame, stepGame, STEP_SECONDS, type GameState } from './core/game'
import type { Difficulty } from './core/glitch/tuning'
import { MAZES } from './core/mazes'
import { bindInput } from './input'
import { positionsOf, type Positions } from './render/actors'
import { HUD_BOTTOM_ROWS, HUD_TOP_ROWS } from './render/palette'
import { render, type Screen, type View } from './render/renderer'
import { TITLE_DIFFICULTIES, titleDifficultyAt } from './render/screens'
import { createSaves, type GameSpeed } from './storage'

const MAX_STEPS_PER_FRAME = 5
const MAX_FRAME_SECONDS = 0.25
const SPEED_FACTORS: Record<GameSpeed, number> = { slow: 0.6, normal: 0.8, fast: 1 }
const FRAME_SLACK_SECONDS = 0.001
const GAME_OVER_SECONDS = 2.5
const GAME_OVER_IGNORE_INPUT_SECONDS = 0.6
const BOARD_COLUMNS = Math.max(...MAZES.map((rows) => rows[0]?.length ?? 0))
const BOARD_ROWS = HUD_TOP_ROWS + Math.max(...MAZES.map((rows) => rows.length)) + HUD_BOTTOM_ROWS

function browserStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const stage = document.getElementById('stage') as HTMLElement
const canvas = document.getElementById('game') as HTMLCanvasElement
const pauseButton = document.getElementById('pause') as HTMLButtonElement
const muteButton = document.getElementById('mute') as HTMLButtonElement
const controls = document.querySelector('.controls') as HTMLElement
const settingsButton = document.getElementById('settings-open') as HTMLButtonElement
const settingsPanel = document.getElementById('settings') as HTMLElement
const soundSwitch = document.getElementById('sound-switch') as HTMLButtonElement
const aiOverlaySwitch = document.getElementById('ai-overlay-switch') as HTMLButtonElement
const settingsCloseButton = document.getElementById('settings-close') as HTMLButtonElement
const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-speed]'))
const settingsLeave = document.getElementById('settings-leave') as HTMLElement
const settingsMenuButton = document.getElementById('settings-menu') as HTMLButtonElement
const settingsConfirm = document.getElementById('settings-confirm') as HTMLElement
const settingsLeaveButton = document.getElementById('settings-leave-confirm') as HTMLButtonElement
const settingsStayButton = document.getElementById('settings-stay') as HTMLButtonElement
const ctx = canvas.getContext('2d')!
const saves = createSaves(browserStorage())
const audio = createAudio()

let screen: Screen = 'title'
let game: GameState | null = null
let selected: Difficulty = 'medium'
let muted = saves.muted()
let aiOverlay = saves.aiOverlay()
let speed = saves.speed()
let settingsOpen = false
let newHigh = false
let gameOverAt = 0
let cssTile = 1
let accumulator = 0
let lastFrame: number | null = null
let previous: Positions | null = null

audio.setMuted(muted)

function resize(): void {
  const dpr = window.devicePixelRatio || 1
  cssTile = Math.max(1, Math.floor(Math.min(window.innerWidth / BOARD_COLUMNS, window.innerHeight / BOARD_ROWS)))
  canvas.style.width = `${BOARD_COLUMNS * cssTile}px`
  canvas.style.height = `${BOARD_ROWS * cssTile}px`
  canvas.width = Math.round(BOARD_COLUMNS * cssTile * dpr)
  canvas.height = Math.round(BOARD_ROWS * cssTile * dpr)
  stage.style.setProperty('--tile', `${cssTile}px`)
}

function view(): View {
  return {
    scale: canvas.width / BOARD_COLUMNS,
    screen,
    highScores: saves.highScores(),
    selected,
    muted,
    newHigh,
    aiOverlay,
    motion: screen === 'playing' && previous ? { previous, alpha: Math.min(Math.max(accumulator / STEP_SECONDS, 0), 1) } : null,
  }
}

function syncButtons(): void {
  pauseButton.hidden = screen !== 'playing' && screen !== 'paused'
  pauseButton.textContent = screen === 'paused' ? 'RESUME' : 'PAUSE'
  pauseButton.setAttribute('aria-label', screen === 'paused' ? 'Resume game' : 'Pause game')
  muteButton.textContent = muted ? 'MUTED' : 'SOUND'
  muteButton.setAttribute('aria-pressed', String(muted))
  soundSwitch.setAttribute('aria-checked', String(!muted))
  aiOverlaySwitch.setAttribute('aria-checked', String(aiOverlay))
  for (const b of speedButtons) b.setAttribute('aria-pressed', String(b.dataset.speed === saves.speed()))
}

function setScreen(next: Screen): void {
  screen = next
  lastFrame = null
  accumulator = 0
  previous = null
  syncButtons()
}

function startGame(d: Difficulty): void {
  selected = d
  game = createGame(d, Date.now())
  newHigh = false
  setScreen('playing')
}

function finishGame(state: GameState): void {
  newHigh = saves.recordScore(state.difficulty, state.score)
  gameOverAt = performance.now()
  setScreen('gameOver')
}

function leaveGameOver(): void {
  if (performance.now() - gameOverAt < GAME_OVER_IGNORE_INPUT_SECONDS * 1000) return
  game = null
  setScreen('title')
}

function togglePause(): void {
  if (screen === 'playing') setScreen('paused')
  else if (screen === 'paused') setScreen('playing')
}

function moveSelection(d: Direction): void {
  const step = d === 'up' ? -1 : d === 'down' ? 1 : 0
  const i = TITLE_DIFFICULTIES.indexOf(selected) + step
  selected = TITLE_DIFFICULTIES[Math.min(Math.max(i, 0), TITLE_DIFFICULTIES.length - 1)]!
}

function setMuted(m: boolean): void {
  muted = m
  saves.setMuted(muted)
  audio.setMuted(muted)
  syncButtons()
}

function showSettings(open: boolean): void {
  settingsOpen = open
  settingsPanel.hidden = !open
  canvas.inert = open
  controls.inert = open
}

function showLeaveConfirm(show: boolean): void {
  settingsConfirm.hidden = !show
  settingsMenuButton.hidden = show
}

function openSettings(): void {
  if (screen === 'playing') setScreen('paused')
  settingsLeave.hidden = screen === 'title' || screen === 'gameOver'
  showLeaveConfirm(false)
  showSettings(true)
  soundSwitch.focus()
}

function closeSettings(): void {
  speed = saves.speed()
  showSettings(false)
  showLeaveConfirm(false)
  if (screen === 'title') settingsButton.blur()
  else settingsButton.focus()
}

function trapFocus(e: KeyboardEvent): void {
  const order = Array.from(settingsPanel.querySelectorAll<HTMLButtonElement>('button')).filter(
    (b) => b.offsetParent !== null,
  )
  const i = order.indexOf(document.activeElement as HTMLButtonElement)
  const step = e.shiftKey ? -1 : 1
  const next = (i + step + order.length) % order.length
  order[i === -1 ? 0 : next]!.focus()
}

document.addEventListener(
  'keydown',
  (e) => {
    if (!settingsOpen) return
    e.stopPropagation()
    if (e.code === 'Escape') closeSettings()
    else if (e.code === 'Tab') trapFocus(e)
    else return
    e.preventDefault()
  },
  { capture: true },
)

bindInput(canvas, {
  direction(d) {
    if (settingsOpen) return
    if (screen === 'title') moveSelection(d)
    else if (screen === 'playing' && game) steerSparkInGame(game, d)
    else if (screen === 'gameOver') leaveGameOver()
  },
  pause: togglePause,
  confirm() {
    if (screen === 'title') startGame(selected)
    else if (screen === 'gameOver') leaveGameOver()
  },
  tap(_clientX, clientY) {
    if (screen === 'title') {
      const d = titleDifficultyAt((clientY - canvas.getBoundingClientRect().top) / cssTile)
      if (d) startGame(d)
    } else if (screen === 'gameOver') leaveGameOver()
  },
})

for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true })
}

pauseButton.addEventListener('click', () => {
  togglePause()
  pauseButton.blur()
})

muteButton.addEventListener('click', () => {
  setMuted(!muted)
  muteButton.blur()
})

settingsButton.addEventListener('click', openSettings)
settingsCloseButton.addEventListener('click', closeSettings)
settingsMenuButton.addEventListener('click', () => {
  showLeaveConfirm(true)
  settingsStayButton.focus()
})
settingsStayButton.addEventListener('click', () => {
  showLeaveConfirm(false)
  settingsMenuButton.focus()
})
settingsLeaveButton.addEventListener('click', () => {
  game = null
  setScreen('title')
  closeSettings()
})
soundSwitch.addEventListener('click', () => setMuted(!muted))
for (const b of speedButtons) {
  b.addEventListener('click', () => {
    saves.setSpeed(b.dataset.speed as GameSpeed)
    syncButtons()
  })
}
aiOverlaySwitch.addEventListener('click', () => {
  aiOverlay = !aiOverlay
  saves.setAiOverlay(aiOverlay)
  syncButtons()
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'playing') setScreen('paused')
})

window.addEventListener('resize', resize)

function advance(state: GameState, seconds: number): void {
  accumulator += seconds
  let steps = 0
  while (accumulator + FRAME_SLACK_SECONDS >= STEP_SECONDS && steps < MAX_STEPS_PER_FRAME) {
    previous = positionsOf(state)
    for (const e of stepGame(state)) audio.play(e)
    accumulator -= STEP_SECONDS
    steps += 1
    if (state.phase === 'gameOver') return finishGame(state)
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = Math.min(accumulator, STEP_SECONDS)
}

function frame(now: number): void {
  const seconds = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, MAX_FRAME_SECONDS)
  lastFrame = now
  if (screen === 'playing' && game) advance(game, seconds * SPEED_FACTORS[speed])
  if (screen === 'gameOver' && now - gameOverAt >= GAME_OVER_SECONDS * 1000) {
    game = null
    setScreen('title')
  }
  render(ctx, game, view())
  requestAnimationFrame(frame)
}

resize()
syncButtons()
requestAnimationFrame(frame)
