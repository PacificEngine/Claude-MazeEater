# Spark vs the Glitches

## Overview

A single-player maze-chase arcade game that runs in the browser, styled as retro neon. The player steers Spark through a tile maze, collects every light bit and avoids four Glitches. The game exists to show off enemy AI whose behaviour, not just its speed, changes with the chosen difficulty. The Glitch AI has its own spec: `./glitch-ai.md`.

The game is original. It does not use the name, characters, maze layouts, art or sounds of any existing game.

## Personas

- **Player on a computer:** steers with the arrow keys or WASD.
- **Player on a phone:** holds the phone in portrait and steers by swiping on the play area.

## Core Requirements

### Must Have

- The title screen offers Easy, Medium and Hard, with Medium selected by default. It shows the saved high score for each difficulty.
- The maze is a tile grid. Spark and the Glitches move only along open tiles and never overlap a wall.
- Turns are buffered. A direction pressed before Spark reaches an intersection is taken at the first tile where that direction is open, and it stays queued until it is taken or replaced by another press.
- Pressing the direction opposite to Spark's current heading reverses Spark immediately.
- A swipe anywhere on the screen, except on the control buttons, sets the queued direction. On a portrait phone the canvas leaves empty space above and below it, and a thumb naturally rests there. A swipe registers once it travels at least 24 CSS pixels; a shorter touch is ignored. The axis of greater travel sets the direction.
- Arrow keys and WASD set the queued direction. P or Escape toggles pause, and an on-screen pause button does the same.
- Scoring: a light bit is worth 10, an Overcharge cell 50, and Glitches caught during one Overcharge are worth 200, 400, 800 and 1600 in the order caught. The chain resets when the next Overcharge starts.
- Collecting an Overcharge cell starts Overcharge (behaviour in `./glitch-ai.md`). Collecting another while one is active restarts the timer, and the catch chain carries on.
- A Glitch touching Spark costs a life, unless that Glitch is frightened or returning. A Glitch counts as touching Spark when both are in the same tile or they swap tiles in the same simulation step.
- The player starts with 3 lives and gains exactly one bonus life when their score first reaches `>= 10000`.
- After a life is lost, Spark and the Glitches return to their start positions and the remaining bits stay as they were. With 0 lives left, the game shows Game Over and then returns to the title screen.
- A level is cleared when no light bits or Overcharge cells remain. The next level loads the next maze in the rotation, refills it, and applies the per-level speed and Overcharge changes from `./glitch-ai.md`.
- There are at least two original mazes, rotating in order. Every open tile is reachable from Spark's start tile. Mazes may have a wrap-around side tunnel where leaving one edge enters the opposite edge.
- When the game ends, the final score is saved if it beats the stored high score for the current difficulty.
- Sound effects are synthesized in code for: collecting a bit, starting Overcharge, catching a Glitch, losing a life and clearing a level. The on-screen mute button toggles all sound and its setting is remembered between visits.
- A SETTINGS button sits beside the pause and sound buttons, on the title screen and during play. It opens a Settings panel:
  - **Sound:** a toggle that mirrors the sound button.
  - **Speed:** Slow, Normal or Fast, with Normal as the default. It is remembered between visits.
    - Normal is about 80% of the original pace, Fast is the original pace, and Slow is about 60%. The exact multipliers are the builder's call.
    - Speed changes how much game time passes per real second, so everything slows together: Spark, the Glitches, waves, release times and Overcharge.
    - The simulation's fixed step and every rule in `./glitch-ai.md` are unchanged.
    - A change applies when the panel closes.
  - **Main menu:** ends the current game and returns to the title screen.
    - While a game is in progress, including a paused one, it first asks for confirmation, with Leave and Stay.
    - The score of a game left this way is not saved as a high score.
    - On the title screen the button is hidden.
  - **Debug → AI overlay:** a toggle, off by default, that shows the AI overlay described in `./glitch-ai.md`. Its setting is remembered between visits.
  - Opening the panel during play pauses the game. Closing it with its CLOSE button or Escape leaves the game paused, so the player resumes when ready. *Builder's call.*
- The look: a deep purple-black background, glowing hot-pink walls, yellow bits, white Overcharge cells and a faint scanline overlay. Spark is a cyan glowing diamond with a dark center. Glitches are drawn as described in `./glitch-ai.md`.
- The canvas scales to fill the largest area that fits the viewport while keeping the maze's aspect ratio, on both desktop and portrait phone screens.

### Must Not Do

- No network requests after the page loads, no accounts and no telemetry.
- No image or audio asset files. Everything is drawn and synthesized in code.
- Nothing that reads as a copy of an existing game: a wedge-mouthed hero, ghost-shaped enemies, a well-known maze layout, names, or sound jingles.

### Nice to Have

- Gamepad support.
- An attract-mode demo on the title screen in which the AI plays.
- More mazes.

## Technical Constraints

- TypeScript, HTML canvas, Vite as dev server and bundler, and Vitest for tests.
- `yarn` is the package manager.
- Game rules and AI are pure TypeScript with no DOM access, so they run under Vitest without a browser. All randomness comes from a seedable random number generator that is passed in, never from `Math.random`, so tests are deterministic.
- The simulation advances in fixed steps of 1/60 s, separate from rendering. Rendering reads the state and never changes it.
- Drawing blends Spark and the Glitches between their last two steps, so Slow and Normal speeds stay smooth on any refresh rate.

## Resilience

No external dependencies. No resilience strategy required. Two browser features can be unavailable:

- **`localStorage`** may throw (for example in a privacy mode) or hold data that doesn't parse. The game then plays normally, treats every high score as 0, mute and the AI overlay as off, and speed as Normal, and does not crash. Saving fails silently for that session.
- **Web Audio** cannot start until the user interacts with the page. The audio context is created or resumed on the first key press, tap or click. If it cannot be created, the game runs silently.

## Observability

A client-only game with no backend. No logging, metrics or alerts beyond the browser console during development.

## Security

The game collects no personal data, has no auth and makes no network calls. Its only input from outside is the browser's own `localStorage`, which it reads defensively: anything that isn't a finite number `>= 0` is treated as 0.

## Performance & Scalability

- Target: a steady 60 fps on a mid-range phone and on desktop browsers.
- Each simulation step, including the Hard arrival-time search and trap plan, must complete in under 2 ms on desktop.
- The game is static files, so there is nothing to scale.

## Data Model

Values stored in `localStorage` (this is the save format, so keep it compatible):

| Key | Value |
|---|---|
| `spark.highScores` | JSON object `{ "easy": number, "medium": number, "hard": number }` |
| `spark.muted` | `"true"` or `"false"` |
| `spark.aiOverlay` | `"true"` or `"false"` |
| `spark.speed` | `"slow"`, `"normal"` or `"fast"`. Anything else reads as `"normal"`. |

High scores are kept per difficulty only. A score set at any speed competes in the same table.

## Testing Strategy

- Vitest unit tests cover the pure logic: maze parsing and reachability, movement and buffered turns, collision, scoring and the catch chain, lives and the bonus life, level progression, and all Glitch AI described in `./glitch-ai.md`.
- Rendering, input wiring and audio are checked by play-testing in a browser on desktop and on a phone-sized viewport.

## Open Questions

- Where will the game be hosted, if anywhere beyond running it locally? Not blocking: the build output is static files that any static host can serve.

## Feature Breakdown

- Movement and controls: covered in this spec.
- Scoring, lives and levels: covered in this spec.
- Mazes: covered in this spec.
- Rendering and audio: covered in this spec.
- Glitch AI → `./glitch-ai.md`
