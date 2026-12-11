# Hard Trap AI, Game Speed and Main Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hard Glitches trap Spark by reasoning about when each side could reach every tile, and shadow Spark at the edge of its reach during Overcharge. The overlay shows that reasoning. Settings gains a Speed choice and a Main menu button.

**Architecture:** Two new pure modules in `src/core/glitch/` do the reasoning:
- `arrival.ts` computes per-tile arrival times for Spark and for each Glitch, with the Glitches' no-reverse rule built in.
- `trap.ts` turns those times into Spark's safe area and a team plan of CHASE and CUT OFF roles.

A third module, `shadow.ts`, handles frightened Glitches on Hard. `game.ts` builds the plan once per step and uses it both for steering and for `state.insight`, which the overlay reads. Speed only scales the real seconds fed into the shell's fixed-step loop in `src/main.ts`, so the core is untouched by it.

**Tech Stack:** TypeScript (strict, `noUncheckedIndexedAccess`), Vite 8, Vitest 5, yarn 1.22.

**Spec:**
- `docs/specs/game/glitch-ai.md` (Hard, Must Not Do, Tuning, AI overlay, Performance, Testing Strategy)
- `docs/specs/game/game.md` (Settings, Resilience, Data Model)
- Design: `docs/plans/2026-12-11-hard-trap-ai-design.md`

## Global Constraints

- Core code in `src/core/` stays pure: no DOM, no `Math.random`, fixed steps of 1/60 s, and randomness only from the seeded generator.
- Medium and Hard decisions use no randomness, so a given state always produces the same move.
- Easy and Medium behaviour must not change. Task 1's determinism test must pass, unchanged, after every task.
- No Glitch reads queued input or bets on which way Spark will turn. Hard considers every tile Spark could reach.
- Hard Glitches are never faster than Spark. Hard's tuning column and its 3 s opening Scatter are not retuned. All added difficulty comes from trapping.
- A Glitch wins a tile only when it would arrive strictly before Spark. A tie goes to Spark.
- Each simulation step, including all Hard thinking, must finish in under 2 ms on desktop. Up to 5 steps run per frame, and Hard must not drop frames on a mid-range phone.
- The overlay reads `state.insight` and `Glitch.target` from the step that steered the Glitches. It never recomputes them, and drawing never changes state.
- Save format: the new key is `spark.speed`, holding `"slow"`, `"normal"` or `"fast"`. Anything else reads as `"normal"`. Existing keys don't change. High scores stay one table per difficulty.
- No code comments, unless tooling requires them. Tests stay small and few, with no duplicated coverage, and match the nearest sibling spec's style.
- Use yarn only and add no new dependencies.
- Commits carry no Claude signature. Nothing is ever pushed.

## Review Focus

1. **Wrap-around tunnels.** A Glitch's arrival time through a tunnel follows the wrap and pays the tunnel slowdown. Pinned in Task 2.
2. **Spark caught mid-tile.** Spark halfway between two tiles can reach the tile behind it by reversing, so both tiles get an early arrival time. Pinned in Task 2.
3. **A Glitch flagged to turn back at a tile center** (a mode-change reversal) reaches the tiles behind it first, not the ones ahead. Pinned in Task 2.
4. **No active Glitches**, for example when all are boxed or frightened. There is then no plan, so no roles, no safe area and no shading. Pinned in Task 3.
5. **A second cube taken during Overcharge** restarts the timer, so Spark's reach grows again and frightened Glitches re-check their safety. Pinned in Task 5.

---

### Task 1: Baseline bot and Easy/Medium determinism lock

**Files:**
- Create: `scripts/vitest.config.ts`
- Create: `scripts/hard.bot.ts`
- Create: `tests/core/determinism.test.ts`
- Modify: `package.json` (add a `bot` script)

**Interfaces:**
- Produces:
  - `yarn bot`, which prints, for Easy, Medium and Hard over seeds 1–20, the mean and median seconds until Spark first loses a life, capped at 120 s of game time.
  - For Hard it also prints the mean and worst `stepGame` time in ms.
  - These numbers are the baseline that Tasks 4 and 5 compare against.

- [ ] **Step 1: Write the determinism test**

`tests/core/determinism.test.ts`, test name `plays seeded Easy and Medium games exactly as they played before the Hard trap AI`:
- For each of `easy` and `medium`, run `createGame(difficulty, 3)` for 3600 steps.
- Before step `i`, whenever `i % 30 === 0`, call `steerSparkInGame(state, DIRECTIONS[(i / 30) % 4]!)`.
- Every 60 steps, append to a string:
  - Spark's tile
  - each Glitch's id, mode and tile
  - the score, lives and phase
- Assert an FNV-1a 32-bit hash of the whole string equals a literal, one literal per difficulty.

- [ ] **Step 2: Fill in the literals**

Run the test once with placeholder literals. Paste in the actual hashes it reports, then run it again.

Run: `yarn vitest run tests/core/determinism.test.ts`
Expected: PASS, with the literals computed from today's code.

- [ ] **Step 3: Write the bot**

- `scripts/vitest.config.ts` uses `include: ['scripts/**/*.bot.ts']` and `testTimeout: 600000`.
- Add the `bot` script to `package.json`: `vitest run --config scripts/vitest.config.ts`.
- `scripts/hard.bot.ts` holds one `it` that plays the games and prints its table with `console.log`.

The bot steers only when Spark is at a tile center, `progress === 0`. It is deterministic, and ties go in `DIRECTIONS` order. Among Spark's legal exits it chooses in two stages:
1. **Safety first.** Pick the exits whose next tile maximises `min(4, path steps to the nearest active or leaving Glitch)`.
2. **Then the goal.** Among those, pick the exit with the fewest path steps to the goal. The goal is the nearest uneaten Overcharge cell when a Glitch is within 4 steps and a cell is within 6. Otherwise it is the nearest bit.

- [ ] **Step 4: Record the baseline**

Run: `yarn bot`
Expected: a table of mean and median survival for each difficulty, and Hard step timings. Copy the table into the task report under "Baseline".

- [ ] **Step 5: Verify and commit**

Run: `yarn test && yarn ts && yarn build`
Expected: all green. The bot is not part of `yarn test`.

```bash
git add scripts tests/core/determinism.test.ts package.json
git commit -m "Add a survival bot and lock Easy and Medium behaviour before reworking Hard"
```

### Task 2: Arrival times

**Files:**
- Create: `src/core/glitch/arrival.ts`
- Test: `tests/core/arrival.test.ts`

**Interfaces:**
- Consumes:
  - `Actor` from `src/core/movement.ts`
  - `tileKey`, `exits`, `neighbour`, `isTunnel` and `Maze` from `src/core/maze.ts`
- Produces:
  - `export type ArrivalTimes = Map<string, number>`: seconds until first arrival, keyed by `tileKey`.
  - `export function sparkArrival(maze: Maze, spark: Actor, tilesPerSecond: number): ArrivalTimes`
  - `export function glitchArrival(maze: Maze, glitch: Actor & { turningBack: boolean }, tilesPerSecond: number): ArrivalTimes`

Rules both functions must follow:
- **Spark** can reverse at any moment.
  - At `progress === 0`, its tile is at time 0.
  - Mid-tile, the tile it is leaving is at `progress / v` and the tile ahead is at `(1 - progress) / v`. Each step after that costs `1 / v`.
  - Spark never passes the box door.
- **A Glitch** never reverses, except at a dead end. When `turningBack` is set at `progress === 0`, `dir` already holds the new heading (see `reverse` in `game.ts`), and its only legal first move is `dir`, falling back to the normal rule if `dir` is blocked.
  - Its tile is at time 0, and the tile ahead is at `(1 - progress) / v`.
  - Moving into a tunnel tile costs `2 / v`, and any other tile costs `1 / v`.
  - It never passes the box door.
  - Use a search over (tile, heading) states and keep the earliest time per tile.

- [ ] **Step 1: Write the failing tests**

```ts
const CORRIDOR = parseMaze(['#######', '#S...G#', '#######'])
const TUNNEL = parseMaze(['#######', 'tS...Gt', '#######'])
const at = (x: number, dir: Direction, progress = 0, turningBack = false) =>
  ({ tile: { x, y: 1 }, dir, progress, moving: true, turningBack })

it('makes a Glitch go round a dead end to reach the tile behind it', () => {
  const times = glitchArrival(CORRIDOR, at(3, 'right'), 1)
  expect(times.get('4,1')).toBe(1)
  expect(times.get('2,1')).toBe(5)
})

it('sends a Glitch flagged to turn back along its new heading first', () => {
  const times = glitchArrival(CORRIDOR, at(3, 'left', 0, true), 1)
  expect(times.get('2,1')).toBe(1)
  expect(times.get('4,1')).toBe(5)
})

it('slows a Glitch in tunnels and follows the wrap-around', () => {
  const times = glitchArrival(TUNNEL, at(3, 'right'), 1)
  expect(times.get('6,1')).toBe(4)
  expect(times.get('0,1')).toBe(6)
  expect(times.get('1,1')).toBe(7)
})

it('lets Spark reverse mid-tile to reach the tile behind it', () => {
  const times = sparkArrival(CORRIDOR, at(3, 'right', 0.5), 2)
  expect(times.get('4,1')).toBe(0.25)
  expect(times.get('3,1')).toBe(0.25)
  expect(times.get('2,1')).toBe(0.75)
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `yarn vitest run tests/core/arrival.test.ts`
Expected: FAIL, because `arrival` doesn't exist.

- [ ] **Step 3: Implement `sparkArrival` and `glitchArrival` in `src/core/glitch/arrival.ts`**

Use a binary heap with integer state ids and typed-array bookkeeping. Spark's search is a plain per-tile search, because heading doesn't matter to Spark. On the real mazes, 4 `glitchArrival` calls plus 1 `sparkArrival` must cost well under 0.5 ms in total, leaving the rest of the 2 ms step for Task 3.

- [ ] **Step 4: Run to verify they pass**

Run: `yarn vitest run tests/core/arrival.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/glitch/arrival.ts tests/core/arrival.test.ts
git commit -m "Compute when Spark and each Glitch could reach every tile, honouring the no-reverse rule"
```

### Task 3: Safe area and team plan

**Files:**
- Create: `src/core/glitch/trap.ts`
- Test: `tests/core/trap.test.ts`

**Interfaces:**
- Consumes:
  - `ArrivalTimes`, `sparkArrival` and `glitchArrival` (Task 2)
  - `GlitchId` and `GLITCH_ORDER` from `src/core/glitch/cast.ts`
  - `distancesFrom` from `src/core/paths.ts`
- Produces:
  - `export type TrapRole = { kind: 'chase' } | { kind: 'cutOff'; tile: Tile }`
  - `export type TrapPlan = { roles: Map<GlitchId, TrapRole>; safeArea: Set<string> }`
  - `export type Hunter = { id: GlitchId; actor: Actor & { turningBack: boolean } }`
  - `export function safeArea(maze: Maze, spark: Tile, sparkTimes: ArrivalTimes, glitchTimes: ArrivalTimes[]): Set<string>`: a flood from `spark` over the tiles where `sparkTime <= every glitchTime`. A tile with no time counts as Infinity.
  - `export function planTrap(maze: Maze, spark: Actor, sparkTilesPerSecond: number, hunters: Hunter[], hunterTilesPerSecond: number): TrapPlan`
  - `export function holdBack(maze: Maze, from: Tile, spark: Tile, steps: number): Tile`: of the tiles exactly `steps` path steps from `spark`, the one closest to `from` by path. Ties go to the first in maze row-major order.

The `planTrap` algorithm. The tests don't pin this down, so follow it:
1. Compute Spark's times and every hunter's times, then the current safe area `S`.
2. **Candidates.** A hunter's candidate spots are tiles outside `S`, next to a tile in `S`, that it wins strictly. Keep at most its 4 earliest. Add `chase` to every hunter's candidates.
3. **Projected coverage.** For an assignment, a hunter sent to spot `c` covers tile `x` at `time_h(c) + steps(c, x) / v`, where `steps` comes from `distancesFrom(c)`. A chaser is projected the same way, as if sent to Spark's current tile. This is what makes holding a spot worth more than trailing Spark.
4. **Projected safe area.** Flood from Spark over the tiles where Spark's time is at most every hunter's projected cover time.
5. **Search.** Try every assignment with at least one `chase` and distinct `cutOff` spots. Rank them, best first:
   1. smallest projected safe area
   2. most personality preferences met: Triangle chases; Hexagon's spot is ahead of Spark's heading; Square's spot is behind it; Diamond takes any spot
   3. smallest total hunter time to its target
   4. hunters in `GLITCH_ORDER`, first candidate wins
6. **Result.** Return the roles and the current `S`. With no hunters, return empty roles and an empty `safeArea`.

- [ ] **Step 1: Write the failing tests**

```ts
const T_JUNCTION = parseMaze([
  '###########',
  '#S.......G#',
  '#####.#####',
  '#####.#####',
  '###########',
])
const hunter = (id: GlitchId, x: number, dir: Direction) =>
  ({ id, actor: { tile: { x, y: 1 }, dir, progress: 0, moving: true, turningBack: false } })
const sparkIn = (x: number, y: number, dir: Direction) => ({ tile: { x, y }, dir, progress: 0, moving: false })

it("bounds Spark's safe area by the tiles a Glitch reaches first, giving ties to Spark", () => {
  const maze = parseMaze(['#########', '#S.....G#', '#########'])
  const spark = sparkArrival(maze, sparkIn(2, 1, 'left'), 1)
  const glitch = glitchArrival(maze, hunter('triangle', 6, 'left').actor, 1)
  expect(safeArea(maze, { x: 2, y: 1 }, spark, [glitch])).toEqual(new Set(['1,1', '2,1', '3,1', '4,1']))
})

it('seals both sides of a dead end with spots each Glitch wins, and never races for one it loses', () => {
  const spark = sparkIn(5, 3, 'up')
  const hunters = [hunter('triangle', 1, 'right'), hunter('hexagon', 9, 'left'), hunter('square', 1, 'right')]
  const plan = planTrap(T_JUNCTION, spark, 1, hunters, 1)
  const sparkTimes = sparkArrival(T_JUNCTION, spark, 1)
  const cutOffs = [...plan.roles].filter(([, r]) => r.kind === 'cutOff') as [GlitchId, { kind: 'cutOff'; tile: Tile }][]
  expect([...plan.roles.values()].some((r) => r.kind === 'chase')).toBe(true)
  for (const [id, role] of cutOffs) {
    const h = hunters.find((o) => o.id === id)!
    expect(glitchArrival(T_JUNCTION, h.actor, 1).get(tileKey(role.tile))!).toBeLessThan(sparkTimes.get(tileKey(role.tile))!)
  }
  expect(cutOffs.some(([, r]) => r.tile.y === 1 && r.tile.x < 5)).toBe(true)
  expect(cutOffs.some(([, r]) => r.tile.y === 1 && r.tile.x > 5)).toBe(true)
})

it('has no plan when no Glitch is hunting', () => {
  expect(planTrap(T_JUNCTION, sparkIn(5, 3, 'up'), 1, [], 1)).toEqual({ roles: new Map(), safeArea: new Set() })
})

it('holds a Glitch back at a set distance from Spark', () => {
  const maze = parseMaze(['#########', '#S.....G#', '#########'])
  expect(holdBack(maze, { x: 6, y: 1 }, { x: 1, y: 1 }, 2)).toEqual({ x: 3, y: 1 })
  expect(holdBack(maze, { x: 2, y: 1 }, { x: 1, y: 1 }, 2)).toEqual({ x: 3, y: 1 })
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `yarn vitest run tests/core/trap.test.ts`
Expected: FAIL, because `trap` doesn't exist.

- [ ] **Step 3: Implement `safeArea`, `planTrap` and `holdBack` in `src/core/glitch/trap.ts`**

- [ ] **Step 4: Run to verify they pass, then time it**

Run: `yarn vitest run tests/core/trap.test.ts`
Expected: PASS.

Also time `planTrap` with 4 hunters on `MAZES[0]` with a throwaway script, not a committed test. The worst case over 1,000 random positions should be under 1.5 ms. If it isn't, prune candidates, for example by skipping spots more than 12 steps from Spark, before moving on.

- [ ] **Step 5: Commit**

```bash
git add src/core/glitch/trap.ts tests/core/trap.test.ts
git commit -m "Plan a Hard trap that holds the cut-off spots leaving Spark the smallest safe area"
```

### Task 4: Hard hunts with the trap plan, and the overlay shows it

**Files:**
- Modify: `src/core/game.ts`:
  - `StepPlan`, `AiInsight`, `planStep`, `hardTeamPlan`, `buildInsight`, `activeTarget`, `emptyInsight`
  - a new `nearCube`
- Modify: `src/core/glitch/coordinator.ts`. Delete `assignRoles`, `escapeJunctions`, `roleTarget`, `Role`, `EscapeJunction` and the code only they use. Keep `regroupPoint` until Task 5.
- Modify: `src/render/overlay.ts` and `src/render/palette.ts`
- Test: `tests/core/game-glitches.test.ts` and `tests/core/coordinator.test.ts`

**Interfaces:**
- Consumes: `planTrap`, `holdBack`, `TrapRole` and `TrapPlan` (Task 3), `tuningFor` and `sparkSpeed`.
- Produces:
  - `AiInsight = { roles: Map<GlitchId, TrapRole['kind']>; safeArea: Set<string>; regroup: Tile | null }`
  - In Chase on Hard, `planStep` calls `planTrap` once per step. Its hunters are the `active` Glitches, and the speeds are `sparkSpeed(level)` and `glitchSpeed * sparkSpeed(level)`.
  - An empty plan gives empty roles and an empty `safeArea`.

Rules:
- **Hard active target in Chase:**
  - `chase` targets Spark's tile.
  - `cutOff` targets its spot.
  - A Glitch with no role chases.
- **Near a cube.** `nearCube(state)` is true when Spark's path distance to the nearest uneaten cell is `<= NEAR_CUBE_STEPS = 4`. While it holds, any Hard active target within `BACK_OFF_STEPS = 2` path steps of Spark becomes `holdBack(maze, glitchTile, sparkTile, BACK_OFF_STEPS)`.
- **Overlay labels.** `ROLE_LABELS = { chase: 'CHASE', cutOff: 'CUT OFF' }`.
- **Overlay shading.** Shade each `safeArea` tile with a low-alpha fill in Spark's cyan, drawn under the crosshairs.
- **Overlay removals.** Remove the junction rings, the OPEN label and `COLORS.openJunction`. The regroup marker stays until Task 5.

- [ ] **Step 1: Rewrite the Hard insight test and add the cube test**

In `tests/core/game-glitches.test.ts`:

Replace `shows which escape routes the Hard team covers and which are open` with `shows the Hard team's roles and Spark's safe area`. Keep the setup: a Hard game, stepped until at least 2 Glitches are active in Chase, then one more step. Assert:
- at least one role is `'chase'`
- every Glitch with role `'cutOff'` has a `target` outside `insight.safeArea` that is not Spark's tile
- `insight.safeArea` contains `tileKey(occupiedTile(maze, spark))`
- after setting every Glitch to `'frightened'` with `overchargeLeft = 5` and stepping, `insight.safeArea.size` is `0` and `insight.roles.size` is `0`

Add `backs the Hard chaser off when Spark is next to a cube`. The maze is a corridor with `S` two tiles from an `o`, a `G`, and one Glitch set `active` six tiles from Spark. Set `waveClock = 10` and step once. Assert:
- the chaser's `target` is not Spark's tile
- its path distance to Spark is `2`

In `tests/core/coordinator.test.ts`, delete the `assignRoles` test. Remove the `escapeJunctions` import from `game-glitches.test.ts`.

- [ ] **Step 2: Run to verify they fail**

Run: `yarn vitest run tests/core/game-glitches.test.ts`
Expected: FAIL. `insight.safeArea` is undefined, and the chaser targets Spark's tile.

- [ ] **Step 3: Wire `planTrap` into `game.ts`, add `nearCube`, delete the old coordinator code, and update the overlay**

- [ ] **Step 4: Verify**

Run: `yarn test && yarn ts && yarn build`
Expected: all green, and the determinism test unchanged.

Run: `yarn bot`
Expected: Hard survival lower than Task 1's baseline, and the Hard worst-case step under 2 ms. Record both in the report.

Check the overlay in the preview on Hard: a shaded safe area, and CHASE and CUT OFF labels with crosshairs on their spots.

- [ ] **Step 5: Commit**

```bash
git add src/core src/render tests/core
git commit -m "Have Hard Glitches hunt by holding cut-off spots, back off near cubes, and show the safe area"
```

### Task 5: Frightened Hard Glitches split and shadow Spark

**Files:**
- Create: `src/core/glitch/shadow.ts`
- Modify: `src/core/game.ts`:
  - `StepPlan` and `AiInsight`: `regroup` becomes `reach`
  - `planStep`, `targetFor` and `chooseDirection`
- Delete: `src/core/glitch/coordinator.ts`, and `steerFlee` from `src/core/glitch/steering.ts`
- Modify: `src/render/overlay.ts`
- Test: `tests/core/shadow.test.ts`, `tests/core/game-glitches.test.ts`, and `tests/core/coordinator.test.ts`. Move its remaining `steerByPath` test into `tests/core/steering.test.ts` and delete the file.

**Interfaces:**
- Consumes: `sparkArrival` and `ArrivalTimes` (Task 2), `Choice` from `steering.ts`.
- Produces:
  - `export function sparkReach(sparkTimes: ArrivalTimes, seconds: number): Set<string>`: the tiles with time `<= seconds`.
  - `export function shadowTargets(maze: Maze, frightened: { id: GlitchId; tile: Tile }[], reach: Set<string>): Map<GlitchId, Tile>`
    - Rim tiles are tiles outside `reach` that sit next to a tile in `reach`.
    - Glitches are taken in `GLITCH_ORDER`. Each takes its nearest rim tile by path steps, never one already taken. It also skips any within `SPREAD_STEPS = 4` of a taken tile, unless no other is left.
  - `export function steerShadow(c: Choice, reach: Set<string>, sparkTimes: ArrivalTimes, target: Tile, others: Tile[]): Direction`
    - If any option's next tile is outside `reach`, take, among those, the one with the fewest path steps to `target`.
    - Otherwise take the option with the largest Spark time.
    - Break ties by the larger summed path steps to `others`, then by `DIRECTIONS` order.
  - `AiInsight = { roles; safeArea; reach: Set<string> }`
  - On Hard, while any Glitch is frightened, `planStep` computes `reach = sparkReach(sparkArrival(...), state.overchargeLeft)` once per step.
  - A frightened Hard Glitch's `target` is its `shadowTargets` tile, and it steers with `steerShadow`. Easy and Medium frightened stay random.
  - The overlay shades `reach` in a low-alpha white and removes the regroup marker.

- [ ] **Step 1: Write the failing tests**

`tests/core/shadow.test.ts`, on the `CORRIDOR`-style mazes from Task 2:
- `flees while Spark could still reach it`: with every option inside `reach`, it takes the option with the larger Spark time.
- `never steps back inside Spark's reach once outside it`: with one option inside `reach` and one outside, it takes the outside one even when the inside one is nearer `target`.

`tests/core/game-glitches.test.ts`, test `spreads frightened Hard Glitches outside Spark's shrinking reach`. Use a Hard game with at least 2 Glitches active in Chase, then set them `'frightened'` with `overchargeLeft = 3` and step once. Record `insight.reach.size`. Assert:
- every frightened Glitch's `target` is outside `insight.reach`, and no two frightened targets are the same
- after stepping until `overchargeLeft < 1`, `insight.reach.size` is smaller
- after setting `overchargeLeft = 3` again and stepping once (Review Focus 5), `insight.reach.size` is larger than just before

Delete `flees away from Spark and toward the shared regroup corner`, and move the `steerByPath` test as listed under Files.

- [ ] **Step 2: Run to verify they fail**

Run: `yarn vitest run tests/core/shadow.test.ts tests/core/game-glitches.test.ts`
Expected: FAIL, because `shadow` doesn't exist and `insight.reach` is undefined.

- [ ] **Step 3: Implement `shadow.ts`, wire it into `game.ts`, delete the regroup code, and update the overlay**

- [ ] **Step 4: Verify**

Run: `yarn test && yarn ts && yarn build`
Expected: all green, and the determinism test unchanged.

Run: `yarn bot`
Expected: Hard survival at or below Task 4's figure, and the worst step under 2 ms. Record both.

Check in the preview: during Overcharge on Hard the Glitches split up, wait at the edge of the shaded reach, and close in as it shrinks.

- [ ] **Step 5: Commit**

```bash
git add src/core src/render tests/core
git commit -m "Have frightened Hard Glitches split up and wait just outside Spark's reach"
```

### Task 6: Game speed setting

**Files:**
- Modify: `src/storage.ts`
- Modify: `src/main.ts`
- Modify: `index.html`
- Test: `tests/storage.test.ts`

**Interfaces:**
- Produces:
  - `export type GameSpeed = 'slow' | 'normal' | 'fast'` in `src/storage.ts`
  - `saves.speed(): GameSpeed` and `saves.setSpeed(s: GameSpeed): void`, stored under `spark.speed`
  - `SPEED_FACTORS: Record<GameSpeed, number> = { slow: 0.6, normal: 0.8, fast: 1 }` in `src/main.ts`

Rules:
- **Layout.** The Settings panel gets a SPEED row under SOUND, with three buttons, SLOW, NORMAL and FAST.
  - They sit in a `role="group"` labelled by the row name.
  - Each button has `aria-pressed`. Pressed means the chosen speed.
  - All three are 44 px tall, and they are added to the focus trap order.
- **Saving.** Clicking a button saves the speed at once.
- **Applying.** The game uses the new speed from the moment the panel closes, by multiplying the frame's real seconds by `SPEED_FACTORS[speed]` before `advance`.

- [ ] **Step 1: Write the failing test**

In `tests/storage.test.ts`, add `remembers the game speed across visits and reads anything else as Normal`:
- `createSaves(store).setSpeed('fast')`, then `createSaves(store).speed()` is `'fast'`
- `store.setItem('spark.speed', 'warp')`, then `createSaves(store).speed()` is `'normal'`

In the existing broken-storage test, add `expect(saves.speed()).toBe('normal')`.

- [ ] **Step 2: Run to verify it fails**

Run: `yarn vitest run tests/storage.test.ts`
Expected: FAIL, because `speed` is not a function.

- [ ] **Step 3: Implement storage, the Speed row and the scaled advance**

- [ ] **Step 4: Verify**

Run: `yarn test && yarn ts && yarn build`
Expected: all green.

Check in the preview:
- Normal is visibly slower than Fast.
- The choice survives a reload.
- At 320×568 the row fits without overlap.

- [ ] **Step 5: Commit**

```bash
git add src/storage.ts src/main.ts index.html tests/storage.test.ts
git commit -m "Add a saved game speed, a little slower by default"
```

### Task 7: Main menu button

**Files:**
- Modify: `index.html`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `showSettings`, `setScreen` and the focus-trap order in `src/main.ts`.

Rules:
- **Placement.** A MAIN MENU button sits in the Settings panel above CLOSE. It is hidden while the screen is `'title'` or `'gameOver'`.
- **Confirmation.** Clicking it during `'playing'` or `'paused'` shows an inline confirmation inside the panel: the text "Leave this game?" with LEAVE and STAY buttons, both 44 px tall. Focus moves to STAY.
- **LEAVE:**
  - sets `game = null` and closes the panel
  - calls `setScreen('title')` and blurs the gear
  - never calls `saves.recordScore`
- **STAY** hides the confirmation and focuses MAIN MENU.
- **Escape** closes the panel as today and resets the confirmation.
- **Focus trap.** The trap cycles through whichever panel buttons are visible.

- [ ] **Step 1: Implement the button, the confirmation and the focus order**

The spec checks UI wiring by play-testing, and the core is unchanged, so there is no unit test.

- [ ] **Step 2: Verify**

Run: `yarn test && yarn ts && yarn build`
Expected: all green.

Check in the preview:
- MAIN MENU is hidden on the title.
- During play it asks first. STAY returns to the panel, and LEAVE lands on the title with the high score unchanged.
- Keyboard-only use works: Tab cycles, Enter activates, and Escape closes.

Capture screenshots of the Settings panel with the Speed row, and of the confirmation, into `screenshots/`.

- [ ] **Step 3: Commit**

```bash
git add index.html src/main.ts
git commit -m "Add a Main menu button to Settings that asks before leaving a game"
```
