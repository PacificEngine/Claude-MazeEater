# AI Overlay and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Settings panel with a Debug → AI overlay toggle. The overlay draws each Glitch's target and, on Hard, the team's roles and covered or open escape junctions, using exactly what the AI decided.

**Architecture:** The core records what the AI used: each Glitch's last steering target, plus a per-step `insight` that holds the Hard plan, the escape junctions and the regroup point. The renderer only reads those fields. Settings is a DOM panel over the canvas. The overlay setting persists through `createSaves`.

**Tech Stack:** TypeScript, Vite, Vitest, canvas, DOM.

**Spec:** `docs/specs/game/game.md` (Settings, Data Model `spark.aiOverlay`), `docs/specs/game/glitch-ai.md` (AI overlay).

## Global Constraints

- yarn only. No `Math.random` in `src/core/`. Rendering never changes game state.
- Only add comments that tooling requires. Name every constant.
- Work on the branch `feature/ai-overlay`, with one local commit per task. At the end, ask the developer before squashing to a single commit and merging. Never push without asking.
- Tests: small and few, one per surface.

## Review Focus

1. **A Glitch decides only at intersections, so it travels through corridors between decisions:** its recorded target must persist until the next decision rather than flicker to null. *(Task 1 test: `records the target each Glitch last steered toward`)*
2. **The Hard plan shown is the same plan the Glitches used that step:** it must not be a second `assignRoles` call that could differ. *(Task 1 test: `shows which escape routes the Hard team covers and which are open`)*
3. **Scatter wave on Hard, or fewer than two active Glitches:** the plan is null, so no roles or rings are drawn, but targets still are. *(Covered by `insight.roles` being empty when the plan is null; checked in the Task 1 Hard test before the release.)*
4. **The Settings panel is opened from the title screen:** there is no game to pause, and closing the panel returns to the title. *(Play-test in Task 2.)*
5. **Escape is pressed while Settings is open:** it closes the panel and must not also toggle pause. *(Play-test in Task 2.)*

---

### Task 1: Record what the AI decided

**Files:**
- Modify: `src/core/game.ts`
- Test: `tests/core/game-glitches.test.ts`

**Interfaces:**
- Produces:
  - `Glitch.target: Tile | null`. This is set in `chooseDirection` every time a target is used to steer:
    - returning: `boxTiles[0]`
    - leaving: `boxExit`
    - Hard frightened: the regroup point
    - active: `activeTarget`
    - Easy/Medium frightened (random) and boxed: `null`
    - A decision with a single option keeps the previous value.
  - `type AiInsight = { roles: Map<GlitchId, Role['kind']>; junctions: { tile: Tile; via: Direction; coveredBy: GlitchId | null }[]; regroup: Tile | null }`
  - `GameState.insight: AiInsight`. `playStep` rebuilds it every step from the same plan object that it hands to `moveGlitch`.
    - `junctions` comes from `escapeJunctions(maze, sparkTile, spark.dir)` when the plan is not null, and is empty otherwise.
    - `coveredBy` is the Glitch whose `cover` role tile equals that junction's tile.
    - `regroup` is `regroupPoint(maze, sparkTile)` on Hard while any Glitch is frightened, and `null` otherwise.
    - `createGameFromMaze` starts it empty: an empty Map, `[]` and `null`.

- [ ] **Step 1:** On `feature/ai-overlay` (cut from `main`), write the failing tests:
  - `records the target each Glitch last steered toward`: on `createGame('medium', 1)` with Spark never steered, step until the Triangle is `active` and has made at least one decision, then keep stepping 30 more steps. On every step after its first decision, expect the Triangle's target to equal Spark's tile (the Chaser's target) during Chase, or `maze.homeCorners.topRight` during Scatter.
  - `shows which escape routes the Hard team covers and which are open`: on `createGame('hard', 1)`, step until at least two Glitches are `active` and the wave mode is Chase. Expect:
    - exactly one entry in `insight.roles` to be `'chase'`;
    - every junction with a `coveredBy` to point to a Glitch whose role is `'cover'`;
    - `insight.junctions.length` to equal the escape-junction count from Spark's tile.
- [ ] **Step 2:** Run `yarn test tests/core/game-glitches.test.ts`. Expected: FAIL, because `target` and `insight` are undefined.
- [ ] **Step 3:** Implement. `hardTeamPlan` keeps returning the plan, and `playStep` builds `insight` from that same object.
- [ ] **Step 4:** Run `yarn test && yarn ts`. Expected: PASS. Commit.

### Task 2: Settings panel, saved setting and overlay drawing

**Files:**
- Modify: `src/storage.ts`, `index.html`, `src/main.ts`, `src/render/renderer.ts`
- Create: `src/render/overlay.ts`
- Test: `tests/storage.test.ts`

**Interfaces:**
- Consumes: `Glitch.target`, `GameState.insight` (Task 1).
- Produces:
  - `createSaves(...)` gains `aiOverlay(): boolean` and `setAiOverlay(on: boolean): void`, using the key `spark.aiOverlay` with the values `"true"` or `"false"`. It reads as `false` when the key is missing or broken.
  - `drawAiOverlay(ctx, state, scale)` in `overlay.ts`. It draws:
    - per Glitch with a non-null `target`: a crosshair on the target tile and a dashed line from the Glitch to it, both in the Glitch's color;
    - on Hard: a role label (CHASE, COVER or AMBUSH) above each Glitch in `insight.roles`; a ring in the covering Glitch's color on each covered junction; a grey dashed ring labelled OPEN on each junction with `coveredBy === null`;
    - a marker on `insight.regroup` when it is set.
    - It uses the same tunnel-aware actor position as the actor drawing.
  - `View` gains `aiOverlay: boolean`. `render` calls `drawAiOverlay` after the actors when it is true and the screen is `playing` or `paused`.
  - A SETTINGS button sits in `.controls`, beside PAUSE and SOUND, at the same 44 px minimum height. It opens a `<dialog>`-style panel (`role="dialog"`, `aria-modal`, `aria-labelledby`) with:
    - a **Sound** switch (`role="switch"`, `aria-checked`) that stays in sync with the SOUND button;
    - a **Debug** heading;
    - an **AI overlay** switch with the hint text "Show each Glitch's target and team role";
    - a **CLOSE** button.
  - Opening the panel while playing pauses the game, and closing it leaves the game paused. Opening it from the title just shows the panel. While it is open, Escape and the CLOSE button close it, and game keys are ignored. Style it with the existing neon palette.

- [ ] **Step 1: Write the failing test** `remembers the AI overlay setting across visits`: on an in-memory store, call `setAiOverlay(true)`. A new `createSaves` on the same store then reads `true`.
- [ ] **Step 2:** Run `yarn test tests/storage.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the storage change, then `overlay.ts`, the renderer hook, and the panel and its wiring in `index.html` and `main.ts`.
- [ ] **Step 4:** Run `yarn test && yarn ts && yarn build`. Expected: PASS. Commit.
- [ ] **Step 5: Play-test in the preview pane:**
  - Open Settings from the title and from a game.
  - Toggle the overlay, watch Medium and Hard, and catch a Glitch on Hard to see the regroup marker.
  - Check that Escape closes the panel without unpausing.
  - Reload and confirm the setting stuck.
  - Repeat at the mobile preset.
  - Take a screenshot of the Hard overlay.
