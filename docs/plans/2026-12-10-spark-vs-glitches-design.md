# Spark vs the Glitches: Design

## Intent

A browser maze-chase game in a retro neon arcade style. You steer a glowing energy spark through a maze, collect every light bit and avoid four Glitches that hunt you. The point of the game, per the developer, is the enemy AI: each Glitch has its own personality, and the difficulty setting changes how smart the Glitches are and how well they cooperate. On Easy they wander, and on Hard they hunt as a team that tries to trap you.

The game must be original. Its name, characters, mazes, art and sounds are our own. It is a game in a well-known genre, not a copy of any existing game.

## Goals

- The Glitch AI is the centerpiece. Every Glitch behaves differently at every difficulty, and the three difficulties feel clearly different.
  - **Easy:** Glitches mostly wander. At each intersection they pick a random direction, with a slight drift so the maze never feels empty. They are slower than the player. *Builder's call: each Glitch drifts toward its own Medium personality target rather than straight at the player, so the four still feel faintly different on Easy.*
  - **Medium (default):** Each Glitch follows its own personality (see Cast). They alternate between Chase waves and Scatter waves, where each one retreats to its home corner, so the player gets breathing room in cycles.
  - **Hard:** Glitches follow true shortest paths through the maze, not the "closest-looking direction". They act as a team: they share the player's position and heading and split up to cover the exits of the corridor the player is in, pincering instead of trailing. Scatter waves are short or absent, and they are faster than on Medium. *Builder's call: on Hard, Glitches stay at or just below the player's speed. The threat comes from coordination, not raw speed, so good routing stays a real way out.* When the player is Overcharged they flee intelligently and regroup rather than scattering at random.
- Retro neon look: a deep purple-black background, glowing hot-pink maze walls, yellow light bits, white Overcharge cells and a faint scanline overlay.
- It plays well on a computer (arrow keys or WASD) and on a phone (swipe on the play area). It scales to fit a portrait phone screen.
- It is a complete small arcade game, with a title screen, lives, levels, a score, saved high scores and sound.

## Non-goals

- Online leaderboards, accounts or any server.
- Multiplayer.
- A level editor.
- Image or audio asset files. All art is drawn in code on the canvas, and all sound is synthesized in code.

## Anti-goals (a failure even if it works)

- Anything that reads as a copy of an existing game: a yellow wedge-mouthed hero, ghost-shaped enemies, a well-known maze layout, enemy names or sound jingles from another game.
- Difficulties that only change speed. The AI behaviour itself must change.
- Hard that feels unfair or broken, such as Glitches clipping through walls, knowing the future, or cornering you with no possible counterplay. *Builder's call: Hard should feel ruthless, but well-timed Overcharge cells and good routing must still give a skilled player a way out.*

## Cast

| Glitch | Color | Medium personality |
|---|---|---|
| Triangle | Red | **Chaser:** targets the player's tile directly. |
| Hexagon | Purple | **Ambusher:** targets a few tiles ahead of the player's heading. |
| Square | Orange | **Flanker:** targets the point that puts the player between itself and the Triangle, pincering from the opposite side. |
| Diamond | Green | **Shy:** chases while far away, and retreats to its home corner once within a few tiles of the player. |

- **Spark (player):** a cyan glowing diamond with a dark center.
- **Overcharge:** while it is active, every Glitch turns into a hollow white wireframe, reverses direction and flees. A caught Glitch streaks back to the center box as a faint outline, respawns, and re-enters the maze a few seconds later. Wireframes flash shortly before Overcharge ends.
- On Easy and Hard, each Glitch keeps its color and shape, and its personality still shapes how it moves. *Builder's call: on Hard, each Glitch's personality decides which role the team coordinator hands it first, so the cast still reads as four different characters.*

## Game structure

- **Title screen:** you pick Easy, Medium or Hard. It shows the high score for each difficulty.
- **Lives:** you start with 3 and gain 1 bonus life at 10,000 points.
- **Scoring** *(builder's call)*: a light bit is worth 10, an Overcharge cell 50, and Glitches caught in one Overcharge are worth 200, 400, 800 and 1600.
- **Levels:** clearing every bit and Overcharge cell advances the level. Each level speeds everyone up slightly and shortens Overcharge, both up to a cap.
- **Mazes:** two or three original layouts rotate as you level up. *Builder's call: some include a wrap-around side tunnel that slows Glitches.*
- **High scores:** one saved per difficulty in the browser's local storage.
- **Sound:** retro synthesized bleeps for eating a bit, Overcharge, catching a Glitch, losing a life and clearing a level. A mute button remembers its setting.
- **Pause:** a pause button, and P or Escape on the keyboard.

## How it gets made (decided with the developer)

- A browser game in TypeScript, drawn on an HTML canvas, using Vite as the dev server and build tool. `yarn` is the package manager.
- Keyboard controls: arrow keys or WASD. Touch controls: swipe on the play area.

## Left to the builder

- Architecture. A suggested shape, which the builder may change:
  - A fixed-timestep simulation that is separate from rendering.
  - A seedable random number generator, so the AI and game rules can be tested deterministically.
  - Pure game logic (maze, movement, Glitch AI, team coordinator, scoring, level progression) kept apart from the canvas, input and audio code.
- Tile-based movement with buffered turns. A direction pressed shortly before an intersection is taken at that intersection.
- Exact speeds, Scatter and Chase wave timings, and Overcharge durations per difficulty and level, within the feel described above.
- The Hard coordinator's algorithm: how it finds the player's escape routes and assigns Glitches to cover them.
- Maze dimensions and layouts, as long as they are original and every bit is reachable.
- The test framework (Vitest fits Vite). Tests cover the pure game logic, above all the AI, and rendering is checked by play-testing.
