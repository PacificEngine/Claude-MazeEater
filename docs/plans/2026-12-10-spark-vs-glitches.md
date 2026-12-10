# Spark vs the Glitches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a browser maze-chase game in which four Glitches, each with its own personality, hunt the player. The difficulty setting changes how smart they are: they wander on Easy, follow their personalities on Medium and hunt as a coordinated team on Hard.

**Architecture:** All game rules and AI live in `src/core/` as pure TypeScript. That code has no DOM access, advances in fixed 1/60 s steps, and takes its randomness from an RNG passed in, so Vitest can test it deterministically. A thin shell (`src/main.ts`, `src/render/`, `src/input.ts`, `src/audio.ts`, `src/storage.ts`) runs the loop, draws the state on a canvas, and wires in the keyboard, touch, sound and `localStorage`.

**Tech Stack:** TypeScript, Vite, Vitest, HTML canvas, Web Audio, and yarn 1.x on Node 22.

**Spec:** `docs/specs/game/game.md`, `docs/specs/game/glitch-ai.md` (design: `docs/plans/2026-12-10-spark-vs-glitches-design.md`)

## Global Constraints

- Package manager: `yarn` only.
- No network requests after load, and no image or audio asset files. All art is drawn on the canvas and all sound is synthesized.
- No `Math.random` in `src/core/`. All randomness comes from the `Rng` passed in.
- Simulation step: `STEP_SECONDS = 1 / 60`. Rendering never changes the game state.
- Nothing may read as a copy of an existing game: no wedge-mouthed hero, no ghost shapes, no well-known maze layout, names or jingles.
- Only add comments that tooling requires (developer preference).
- Commits: work on the branch `feature/spark-vs-glitches`. The developer approved one local commit per task. Never push. At the end, ask the developer before squashing everything into a single commit that explains why. Commits carry no Claude signature.

## Review Focus

1. **Spark and a Glitch swap tiles in one step:** this must count as a touch, never a pass-through. *(Task 9 test: `counts passing through each other as a touch`)*
2. **An Overcharge cell is collected while Overcharge is already active:** the timer restarts and the catch chain keeps counting, so the next catch is worth 400 rather than 200. *(Task 9 test: `restarts Overcharge without resetting the catch chain`)*
3. **Spark is held against a wall with a queued direction that is blocked:** Spark stops on the tile center and keeps the queued direction until it opens. It must not jitter or drop the input. *(Task 3 test: `waits at a wall and takes the queued turn once it opens`)*
4. **A path through the side tunnel:** path distance and Glitch steering use the wrap, so Hard Glitches chase Spark through the tunnel rather than going the long way round. *(Task 2 test: `counts the tunnel as a shortcut`)*
5. **`localStorage` throws or holds garbage:** the game uses 0 for high scores and "not muted", and never crashes. *(Task 10 test: `falls back to defaults when storage is broken`)*

---

## File Structure

```
index.html
package.json, tsconfig.json, vite.config.ts
src/
  main.ts                 screens (title, playing, paused, game over), fixed-step loop, wiring
  input.ts                keyboard + swipe → Direction; swipeDirection() is pure
  audio.ts                Web Audio synthesized effects + mute
  storage.ts              high scores + mute in localStorage, defensive
  render/renderer.ts      canvas drawing: maze, bits, Spark, Glitches, HUD, scanlines
  render/shapes.ts        neon shape paths for Spark and each Glitch
  core/rng.ts             seedable RNG
  core/direction.ts       Direction, deltas, opposite, tie-break order
  core/maze.ts            parse layouts, neighbours with tunnel wrap, exits, nearest open tile
  core/mazes.ts           the original layouts
  core/paths.ts           breadth-first distances on the maze
  core/movement.ts        actor stepping, Spark buffered turns and reversal
  core/glitch/cast.ts     Glitch ids, home corners, personality targets
  core/glitch/tuning.ts   per-difficulty tuning table + waves
  core/glitch/steering.ts Easy / Medium / Hard / Frightened direction choice
  core/glitch/coordinator.ts Hard team role assignment
  core/game.ts            GameState, createGame, stepGame, steerSpark, events
tests/core/*.test.ts, tests/storage.test.ts, tests/input.test.ts
```

---

### Task 1: Project scaffold, RNG and directions

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/core/rng.ts`, `src/core/direction.ts`, `src/main.ts` (placeholder that draws a blank canvas)
- Test: `tests/core/rng.test.ts`

**Interfaces:**
- Produces:
  - `type Rng = { next(): number; pick<T>(items: readonly T[]): T }`, where `next()` returns a value in `[0, 1)`.
  - `createRng(seed: number): Rng`, implemented with mulberry32.
  - `type Direction = 'up' | 'left' | 'down' | 'right'`.
  - `DIRECTIONS: readonly Direction[] = ['up', 'left', 'down', 'right']`. This order is also the spec's tie-break order.
  - `DELTA: Record<Direction, { x: number; y: number }>`.
  - `opposite(d: Direction): Direction`.
  - `type Tile = { x: number; y: number }`.

- [ ] **Step 1:** Run `git init -b main`, then `git checkout -b feature/spark-vs-glitches`. Run `yarn init -y` and `yarn add -D vite typescript vitest`. Add the scripts `dev: vite`, `build: tsc --noEmit && vite build`, `test: vitest run` and `ts: tsc --noEmit`. Set `"type": "module"`. Use a `tsconfig` with `strict: true` and `noUncheckedIndexedAccess: true`. `.gitignore` covers `node_modules`, `dist` and `.superpowers`.
- [ ] **Step 2: Write the failing test** `tests/core/rng.test.ts`:

```ts
it('replays the same sequence for the same seed so AI tests are deterministic', () => {
  const a = createRng(42), b = createRng(42)
  const seqA = Array.from({ length: 5 }, () => a.next())
  expect(Array.from({ length: 5 }, () => b.next())).toEqual(seqA)
  expect(seqA.every(v => v >= 0 && v < 1)).toBe(true)
})
```

- [ ] **Step 3:** Run `yarn test`. Expected: FAIL, because the module is not found.
- [ ] **Step 4:** Implement `rng.ts` and `direction.ts`. `pick` uses `Math.floor(next() * items.length)`.
- [ ] **Step 5:** Run `yarn test && yarn ts`. Expected: PASS, with no type errors. Run `yarn dev` and confirm the page loads.

### Task 2: Maze parsing, tunnel wrap, paths and the original mazes

**Files:**
- Create: `src/core/maze.ts`, `src/core/mazes.ts`, `src/core/paths.ts`
- Test: `tests/core/maze.test.ts`

**Interfaces:**
- Consumes: `Direction`, `DELTA`, `DIRECTIONS`, `Tile` (Task 1).
- Produces:
  - The layout legend: `#` wall, `.` bit, `o` Overcharge cell, `' '` open and empty, `S` Spark start (open), `-` box door, `H` box interior, `G` box exit tile (open, sits directly above the door), `t` tunnel tile (open and empty; Glitches move at half speed on it).
  - `type Maze = { width: number; height: number; bits: Set<string>; cells: Set<string>; sparkStart: Tile; boxExit: Tile; boxTiles: Tile[]; homeCorners: { topLeft: Tile; topRight: Tile; bottomLeft: Tile; bottomRight: Tile } }`. `homeCorners` holds the nearest open, non-box tile to each grid corner.
  - `tileKey(t: Tile): string`, which returns `"x,y"`.
  - `parseMaze(rows: string[]): Maze`. It throws if the rows have unequal lengths or there isn't exactly one `S` and one `G`.
  - `isWalkable(maze, t, opts: { throughDoor: boolean }): boolean`.
  - `isTunnel(maze, t): boolean`.
  - `neighbour(maze, t, d): Tile`. This wraps x when stepping off the left or right edge.
  - `exits(maze, t, opts): Direction[]`, in `DIRECTIONS` order.
  - `nearestOpenTile(maze, target: Tile): Tile`, which clamps to the grid and then runs a breadth-first search outward to the nearest walkable non-box tile.
  - `distancesFrom(maze, from: Tile, opts): Map<string, number>`: a breadth-first search over `exits` and `neighbour`.
  - `MAZES: string[][]`, holding at least two original layouts. Each is 21 wide and 23 tall, with a box near the center that holds 4 `H` tiles, and side tunnels in at least one layout.

- [ ] **Step 1: Write the failing tests** using a small hand-built maze:

```ts
const tiny = [
  '#######',
  '#S...o#',
  't.###.t',
  '#..G..#',
  '###-###',
  '###H###',
  '#######',
]
it('wraps through the side tunnel to the opposite edge', () => {
  const m = parseMaze(tiny)
  expect(neighbour(m, { x: 0, y: 2 }, 'left')).toEqual({ x: 6, y: 2 })
})
it('counts the tunnel as a shortcut', () => {
  const m = parseMaze(tiny)
  const d = distancesFrom(m, { x: 1, y: 2 }, { throughDoor: false })
  expect(d.get('5,2')).toBe(3)
})
it('keeps only Glitches leaving or returning able to cross the box door', () => {
  const m = parseMaze(tiny)
  expect(exits(m, { x: 3, y: 3 }, { throughDoor: false })).not.toContain('down')
  expect(exits(m, { x: 3, y: 3 }, { throughDoor: true })).toContain('down')
})
it.each(MAZES.map((rows, i) => [i, rows] as const))('lets Spark reach every collectible in maze %i', (_i, rows) => {
  const m = parseMaze(rows)
  const reach = distancesFrom(m, m.sparkStart, { throughDoor: false })
  for (const k of [...m.bits, ...m.cells]) expect(reach.has(k)).toBe(true)
})
```

- [ ] **Step 2:** Run `yarn test tests/core/maze.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `maze.ts` and `paths.ts`. Then design the layouts in `mazes.ts` by hand, so they are original and not a known arcade layout: symmetrical left to right, with every corridor 1 tile wide, 4 Overcharge cells near the corners, and no dead ends.
- [ ] **Step 4:** Run `yarn test tests/core/maze.test.ts`. Expected: PASS.

### Task 3: Actor movement and Spark's buffered turns

**Files:**
- Create: `src/core/movement.ts`
- Test: `tests/core/movement.test.ts`

**Interfaces:**
- Consumes: Maze API (Task 2).
- Produces:
  - `type Actor = { tile: Tile; dir: Direction; progress: number; moving: boolean }`. `progress` in `[0, 1)` is how far along the actor is from `tile` toward `neighbour(tile, dir)`.
  - `occupiedTile(maze, a: Actor): Tile`, which is `tile` when `progress < 0.5` and the next tile otherwise.
  - `advance(maze, a: Actor, tilesThisStep: number, chooseAtTile: (a: Actor) => Direction | null): Actor`. This moves the actor forward. Each time the actor reaches a tile center it calls `chooseAtTile`, which returns a new direction, or `null` to stop.
  - `type Spark = Actor & { queued: Direction | null }`.
  - `steerSpark(maze, s: Spark, d: Direction): Spark`. If `d === opposite(s.dir)` and Spark is moving, it reverses immediately (`tile` becomes the next tile and `progress` becomes `1 - progress`). Otherwise it sets `queued = d`.
  - `sparkChoice(maze, s: Spark): Direction | null`. This returns the queued direction if it is open (and clears it), otherwise the current direction if open, otherwise `null`. A queued direction that isn't open yet stays queued.

- [ ] **Step 1: Write the failing tests:**
  - `takes a turn pressed early at the next intersection where it opens`: queue `'down'` while Spark is moving right along a corridor, then advance until it reaches the first tile with a down exit. Expect `dir === 'down'` there.
  - `reverses immediately on the opposite direction`: Spark is moving right with `progress 0.3`. After `steerSpark(..., 'left')`, expect `dir 'left'`, `progress` close to `0.7`, and `tile` to be the tile Spark was heading toward.
  - `waits at a wall and takes the queued turn once it opens`: Spark moves into a dead end with `'up'` queued but blocked. Expect `moving === false`, `progress === 0` and `queued === 'up'` to stay that way across several steps. Then queue `'left'`, which is open, and expect Spark to move left.
- [ ] **Step 2:** Run `yarn test tests/core/movement.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `advance` loops while there is movement left this step, so one step can cross a tile center (returning speed reaches about 0.3 tiles per step).
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 4: Cast, personality targets and Medium steering

**Files:**
- Create: `src/core/glitch/cast.ts`, `src/core/glitch/steering.ts`
- Test: `tests/core/steering.test.ts`

**Interfaces:**
- Consumes: Maze API and `Actor`.
- Produces:
  - `type GlitchId = 'triangle' | 'hexagon' | 'square' | 'diamond'`, and `GLITCH_ORDER: GlitchId[]` in the same order.
  - `HOME: Record<GlitchId, keyof Maze['homeCorners']>`: `triangle → topRight`, `hexagon → topLeft`, `square → bottomRight`, `diamond → bottomLeft`.
  - `type Sight = { spark: Tile; heading: Direction; triangle: Tile }`.
  - `personalityTarget(id, glitchTile: Tile, sight: Sight, maze): Tile`:
    - Chaser: the Spark tile.
    - Ambusher: the Spark tile plus 4 × heading.
    - Flanker: `pivot = spark + 2 × heading`, and the target is `2 × pivot − triangle`.
    - Shy: the Spark tile when `Math.hypot(dx, dy) > 8`, and its home corner otherwise.
    - Targets may lie off the grid.
  - `type Choice = { maze: Maze; glitch: Actor; options: Direction[] }`. `options` lists the legal exits other than the reverse direction, in `DIRECTIONS` order.
  - `steerToward(c: Choice, target: Tile): Direction`. It picks the option whose `neighbour` has the smallest squared straight-line distance to the target. The first option in order wins a tie.

- [ ] **Step 1: Write the failing tests:**
  - `sends each Glitch toward its own target on Medium` is one table-driven `it.each`. In an open hand-built maze with Spark at a fixed tile heading right and the Triangle at a fixed tile, it checks each id's target tile from `personalityTarget`. For the Shy Glitch it has one row within 8 tiles and one beyond 8.
  - `breaks ties in the order up, left, down, right`: place the target so that up and left are equally close. Expect `'up'`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 5: Tuning table and wave schedules

**Files:**
- Create: `src/core/glitch/tuning.ts`
- Test: `tests/core/tuning.test.ts`

**Interfaces:**
- Produces:
  - `type Difficulty = 'easy' | 'medium' | 'hard'`.
  - `type Tuning = { glitchSpeed: number; frightenedSpeed: number; returningSpeed: number; overchargeSeconds: number; releaseSeconds: [number, number, number, number] }`.
  - `tuningFor(d: Difficulty, level: number): Tuning`. It uses the values in the `glitch-ai.md` tuning table, applying the per-level gain and its cap, and the Overcharge reduction and its floor (level 1 is the base).
  - `sparkSpeed(level: number): number`, which is `min(8 + 0.2 × (level − 1), 9)` tiles/s.
  - `type WaveMode = 'scatter' | 'chase'`.
  - `waveMode(d: Difficulty, elapsedSeconds: number): WaveMode`, following these schedules:
    - Easy: `[scatter 7, chase 20]`, repeating.
    - Medium: `[s7, c20, s7, c20, s5, c20, s5]`, then chase.
    - Hard: `[s3]`, then chase.
  - Wave time does not advance while Overcharge is active. That is a plan decision, because the spec is silent and pausing keeps the waves predictable. `game.ts` owns this.

- [ ] **Step 1: Write the failing tests:**
  - `follows each difficulty's wave schedule` is an `it.each` of `[difficulty, seconds, expected]` rows: `easy 6.9 scatter`, `easy 27.1 scatter` (the cycle repeats), `medium 7.1 chase`, `medium 92 chase`, `hard 2.9 scatter`, `hard 3.1 chase`.
  - `speeds Glitches up per level but never past the cap` checks that `tuningFor('hard', 1).glitchSpeed` is 0.95, `tuningFor('hard', 10).glitchSpeed` is 1.00, and `tuningFor('medium', 20).overchargeSeconds` is 2.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 6: Easy steering and frightened wandering

**Files:**
- Modify: `src/core/glitch/steering.ts`
- Test: `tests/core/steering.test.ts`

**Interfaces:**
- Consumes: `Rng`, `steerToward`, `Choice`.
- Produces:
  - `EASY_TARGET_CHANCE = 0.25`.
  - `steerEasy(c: Choice, target: Tile, rng: Rng): Direction`. With probability 0.25 it returns `steerToward`. Otherwise it returns `rng.pick` of the options other than that one, or the only option if there is just one.
  - `steerRandom(c: Choice, rng: Rng): Direction`, which is `rng.pick(c.options)`. Easy and Medium use it while frightened.

- [ ] **Step 1: Write the failing test** `follows its target only about a quarter of the time on Easy`. Use a junction with 3 options and a fixed seed, and run 2000 decisions. A random pick never includes the best option, so expect the best direction's share to fall in `[0.22, 0.28]` and each of the other two to fall in `[0.34, 0.41]` (each is expected to be 0.375).
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the test. Expected: PASS.

### Task 7: Hard shortest-path steering, team coordinator and intelligent fleeing

**Files:**
- Create: `src/core/glitch/coordinator.ts`
- Modify: `src/core/glitch/steering.ts`
- Test: `tests/core/coordinator.test.ts`

**Interfaces:**
- Consumes: `distancesFrom`, `nearestOpenTile`, `exits`, `neighbour`, `Sight`, `GlitchId`, `personalityTarget`.
- Produces:
  - `steerByPath(c: Choice, target: Tile): Direction`. It runs `distancesFrom(maze, nearestOpenTile(maze, target), { throughDoor: false })` and picks the option whose neighbour has the smallest path distance. Ties go in `DIRECTIONS` order.
  - `escapeJunctions(maze, spark: Tile, heading: Direction): { via: Direction; tile: Tile; sparkSteps: number }[]`. For each open exit from the Spark tile, it walks the corridor until it reaches a tile with `exits.length >= 3`, or one it has already visited.
  - `type Role = { kind: 'chase' } | { kind: 'cover'; tile: Tile } | { kind: 'ambush' }`.
  - `assignRoles(maze, glitches: { id: GlitchId; tile: Tile }[], spark: Tile, heading: Direction): Map<GlitchId, Role>`.
  - `steerFlee(c: Choice, spark: Tile, regroup: Tile): Direction`. It picks the option whose neighbour has the largest path distance from Spark, and breaks ties by the smallest path distance to `regroup`.
  - `regroupPoint(maze, spark: Tile): Tile`: the home corner farthest from Spark by path distance.

`assignRoles` enumerates every assignment by brute force. It is cheap: there are at most 4 Glitches and at most 4 junctions, so at most 6⁴ assignments. Exactly one Glitch gets `chase`, each `cover` tile goes to at most one Glitch, and any remaining Glitch gets `ambush`. Each Glitch's path distances are computed once. The best assignment is chosen lexicographically on these scores:

```
1. covered     = count of cover roles where glitchSteps(junction) <= junction.sparkSteps   (maximize)
2. coverCount  = count of cover roles, capped at the number of junctions                 (maximize)
3. preferences = count of glitches in their preferred role                               (maximize)
     triangle → chase; hexagon → cover via === heading; square → cover via === opposite(heading); diamond → any cover
4. totalSteps  = sum of each glitch's path steps to its role's tile (chase → Spark tile)  (minimize)
5. first in enumeration order (GLITCH_ORDER × [chase, junctions in DIRECTIONS order, ambush])
```

- [ ] **Step 1: Write the failing tests:**
  - `follows the maze's real shortest path instead of the straight-line direction`: build a maze where the target lies straight across a wall, so `steerToward` would choose `'up'` toward a long detour while the true shortest path starts `'left'`. Expect `steerByPath` to return `'left'` and `steerToward` to return `'up'`.
  - `splits the team to cover Spark's different escape routes`: Spark sits in a corridor with two escape junctions, the Triangle is close behind, and the other three Glitches are near different junctions. Expect exactly one `chase` role, both junctions covered by different Glitches, and no two `cover` roles with the same tile.
  - `flees away from Spark and toward the shared regroup corner`: at a junction where two options are equally far from Spark, expect `steerFlee` to pick the one nearer `regroupPoint`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 8: Glitch lifecycle in the game state (box release, modes, reversal, returning)

**Files:**
- Create: `src/core/game.ts`
- Test: `tests/core/game-glitches.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `type GlitchMode = 'boxed' | 'leaving' | 'active' | 'frightened' | 'returning'`.
  - `type Glitch = Actor & { id: GlitchId; mode: GlitchMode }`.
  - `type GameEvent = 'bit' | 'overcharge' | 'catch' | 'death' | 'extraLife' | 'levelClear' | 'gameOver'`.
  - `type Phase = 'playing' | 'dying' | 'levelClear' | 'gameOver'`.
  - `type GameState = { difficulty: Difficulty; level: number; mazeIndex: number; maze: Maze; bits: Set<string>; cells: Set<string>; spark: Spark; glitches: Glitch[]; score: number; lives: number; extraLifeAwarded: boolean; waveClock: number; releaseClock: number; overchargeLeft: number; catchChain: number; phase: Phase; phaseTimer: number; rng: Rng }`.
  - `createGame(difficulty: Difficulty, seed: number): GameState`.
  - `stepGame(state: GameState): GameEvent[]`. It mutates `state` in place, because this is the hot path that runs 60 times a second.
  - `steerSparkInGame(state, d: Direction): void`.
  - `overchargeFlashing(state): boolean`, which returns `overchargeLeft > 0 && overchargeLeft <= 2`.

`stepGame` decides what each Glitch does at a tile center:
- `leaving` and `returning` use `steerByPath` with `throughDoor: true`, heading to `boxExit` or the first `boxTiles` tile. A `returning` Glitch that reaches the box becomes `leaving`. A `leaving` Glitch that reaches `boxExit` becomes `active`.
- `frightened` uses `steerRandom` on Easy and Medium, and `steerFlee` on Hard.
- `active` picks its target from `waveMode`. In Scatter that is its home corner. In Chase it is `personalityTarget` on Easy and Medium, and the tile from `assignRoles` on Hard. It then steers with `steerEasy`, `steerToward` or `steerByPath` depending on the difficulty.

A Glitch moves at `tuning.glitchSpeed × sparkSpeed(level)` tiles/s. That becomes `frightenedSpeed` or `returningSpeed` in those modes, and is halved on tunnel tiles. When the wave mode changes, every `active` Glitch reverses (its direction flips and `progress` becomes `1 − progress`).

- [ ] **Step 1: Write the failing tests:**
  - `releases Glitches from the box one at a time on the difficulty's schedule`: on `createGame('medium', 1)`, step 3.1 s (186 steps) with Spark kept away. Expect the Triangle and Hexagon not to be `boxed`, and the Square and Diamond to still be `boxed`.
  - `never turns a Glitch back except when the wave mode changes`: run 60 s on Medium with a fixed seed, and record each active Glitch's direction at every tile center. Expect every reversal to happen on a step where `waveMode` changed.
  - `sends a caught Glitch home and back into play`: set one Glitch to `returning`. Step until it becomes `active`, and expect it to have passed through a box tile.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement the Glitch half of `stepGame`.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 9: Scoring, Overcharge, collisions, lives and levels

**Files:**
- Modify: `src/core/game.ts`
- Test: `tests/core/game-rules.test.ts`

**Interfaces:**
- Consumes: Task 8.
- Produces:
  - `CATCH_SCORES = [200, 400, 800, 1600]`.
  - `BIT_SCORE = 10`.
  - `CELL_SCORE = 50`.
  - `EXTRA_LIFE_SCORE = 10000`.
  - `START_LIVES = 3`.
  - `DYING_SECONDS = 1.5`.
  - `LEVEL_CLEAR_SECONDS = 2`.

Step order in `stepGame`, while `phase === 'playing'`:
1. Move Spark.
2. Collect at Spark's occupied tile.
3. Move the Glitches.
4. Resolve touches: the same occupied tile, or a swap of occupied tiles since the previous step.
5. Tick the clocks.

If a frightened Glitch is touched, it is caught: score `CATCH_SCORES[min(chain, 3)]`, increment the chain, and set the Glitch to `returning`. If an `active` or `leaving` Glitch is touched (a `boxed` one can't be reached), emit `death`, set `phase = 'dying'`, and when the timer runs out reset the positions and clocks while keeping the bits. When the lives are used up, emit `gameOver`. When the bits and cells are both empty, emit `levelClear`, and when the timer runs out load `MAZES[level % MAZES.length]` and increment `level`.

When an Overcharge cell is collected:
- Set `overchargeLeft = tuning.overchargeSeconds`.
- Turn every `active` Glitch to `frightened` and reverse it.
- Reset `catchChain = 0` only if Overcharge was not already active.

When Overcharge ends, `frightened` Glitches become `active`.

- [ ] **Step 1: Write the failing tests** on a tiny hand-built maze state (export `createGameFromMaze(difficulty, maze, seed)` for this):
  - `scores bits and cells and doubles the reward for each Glitch caught in one Overcharge`: collect a bit (+10) and a cell (+50), then catch two frightened Glitches. Expect the score to be 10 + 50 + 200 + 400.
  - `restarts Overcharge without resetting the catch chain`: catch one Glitch, collect a second cell, then catch another. Expect the second catch to be worth 400 and `overchargeLeft` to be the full duration right after the second cell.
  - `counts passing through each other as a touch`: place Spark and an active Glitch on adjacent tiles facing each other, with speeds that make them swap tiles in one step. Expect a `death` event.
  - `awards exactly one extra life at 10,000 points`: set the score to 9990, collect a bit and expect `lives + 1` and an `extraLife` event. Push the score past 20000 and expect no further life.
  - `ends the game after the last life and moves to the next maze after a clear`: with `lives = 1`, a death runs through `DYING_SECONDS` and then emits `gameOver`. With one bit left, collecting it emits `levelClear`, and after `LEVEL_CLEAR_SECONDS` the level is 2 and `mazeIndex` is 1.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `yarn test`. Expected: all suites PASS.

### Task 10: Saved high scores and mute

**Files:**
- Create: `src/storage.ts`
- Test: `tests/storage.test.ts`

**Interfaces:**
- Produces:
  - `type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>`.
  - `createSaves(store: KeyValueStore | null)`, which returns `{ highScores(): Record<Difficulty, number>; recordScore(d, score): boolean; muted(): boolean; setMuted(m: boolean): void }`. It uses the keys `spark.highScores` and `spark.muted` exactly as the domain spec's Data Model gives them. Every read and write sits in a `try` block. A value that isn't a finite number `>= 0` reads as 0.

- [ ] **Step 1: Write the failing tests:**
  - `keeps the best score per difficulty across visits`: use an in-memory store (a `Map`). Record 500 on medium, then 300 on medium. A new `createSaves` on the same store reads `{ easy: 0, medium: 500, hard: 0 }`.
  - `falls back to defaults when storage is broken`: give one store whose `getItem` throws and one whose `spark.highScores` holds `'{"easy":"lots"'`. Expect all scores to be 0, `muted()` to be false, and `recordScore` not to throw.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.

### Task 11: Input, rendering, audio and screens

**Files:**
- Create: `src/input.ts`, `src/audio.ts`, `src/render/renderer.ts`, `src/render/shapes.ts`
- Modify: `src/main.ts`, `index.html`
- Test: `tests/input.test.ts`

**Interfaces:**
- Consumes: `GameState`, `stepGame`, `steerSparkInGame`, `GameEvent`, `overchargeFlashing`, `createSaves`.
- Produces:
  - `SWIPE_MIN_PX = 24`.
  - `swipeDirection(dx: number, dy: number): Direction | null`. It returns `null` when `Math.hypot(dx, dy) < 24`, and otherwise the axis of greater travel.
  - `bindInput(canvas, handlers: { direction(d): void; pause(): void })`. It maps the arrow keys and WASD to directions and P or Escape to `pause`, and handles swipes through `touchstart`/`touchend`, calling `preventDefault` so the page doesn't scroll.
  - `createAudio(): { play(e: GameEvent): void; setMuted(m: boolean): void; unlock(): void }`. It uses Web Audio oscillators only, and `unlock` is called on the first key, tap or click. It plays nothing for `bit` events within 60 ms of the previous one, so the sound doesn't pile up.
  - `render(ctx, state, view: { scale: number; screen: 'title' | 'playing' | 'paused' | 'gameOver'; highScores; selected: Difficulty; muted: boolean })`.

Colors: background `#07031a`, walls `#ff2bd6`, bits `#fff6a8`, cells `#ffffff`, Spark `#21f6ff`, Triangle `#ff3355`, Hexagon `#b14bff`, Square `#ff8a00`, Diamond `#39ff88`. Draw the glow with `shadowBlur`. Draw the scanlines from a pre-rendered pattern at about 8% opacity. Wall glow is costly to redraw every frame, so render the maze walls to an offscreen canvas once per maze. Glitch eyes are two white squares offset toward `dir`. A frightened Glitch is a hollow white stroke of its own shape, and a returning Glitch is a faint outline at 30% alpha.

`main.ts`:
- An accumulator loop over `requestAnimationFrame` that runs `stepGame` once per `STEP_SECONDS` of elapsed time, capped at 5 steps per frame.
- Canvas sizing: an integer pixel scale that fits the viewport (`devicePixelRatio`-aware), recalculated on `resize`.
- A title screen where Up and Down or a tap selects the difficulty and Enter or a tap starts.
- On-screen pause and mute buttons, which are DOM buttons over the canvas.
- On `gameOver` it calls `recordScore`.

- [ ] **Step 1: Write the failing test** `turns a swipe into the direction of greater travel and ignores short taps`: `swipeDirection(30, 5)` returns `'right'`, `swipeDirection(-3, -40)` returns `'up'`, and `swipeDirection(10, 10)` returns `null`.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Implement `input.ts`, then `audio.ts`, `shapes.ts`, `renderer.ts` and `main.ts`.
- [ ] **Step 4:** Run `yarn test && yarn ts && yarn build`. Expected: all tests pass, there are no type errors and the build succeeds.

### Task 12: Play-test, tune and finish

**Files:**
- Modify: `docs/specs/game/glitch-ai.md` (tuning table, only if values change), `docs/specs/game/game.md` (only if a contract changes)
- Create: `.claude/launch.json` (dev server config for the preview pane)

- [ ] **Step 1:** Start the dev server in the preview pane on a desktop viewport. Play one level on each difficulty. Check the following:
  - On Easy, the Glitches clearly wander.
  - On Medium, the four personalities can be told apart.
  - On Hard, the Glitches split up and pincer you, but you can still escape by good routing or Overcharge.
  - The buffered turns feel responsive.
  - The tunnel wraps.
  - Pause and mute work, and mute is remembered after a reload.
  - The high score is saved per difficulty.
- [ ] **Step 2:** Resize to the mobile preset. Check that the canvas fits in portrait, that a swipe steers Spark and that the page doesn't scroll.
- [ ] **Step 3:** Measure `stepGame` on Hard with all four Glitches active, using `performance.now()` around 600 steps in the console. Expected: an average of `< 2 ms` per step.
- [ ] **Step 4:** If tuning changed, update the `glitch-ai.md` table to match `tuning.ts`. Then run `yarn test && yarn ts && yarn build` one last time. Expected: all pass.
- [ ] **Step 5:** Take screenshots of the title screen, a game on Hard and the mobile view. Ask the developer whether to commit. If they say yes, make one commit on `feature/spark-vs-glitches` whose message explains why the game exists, with no Claude signature.
