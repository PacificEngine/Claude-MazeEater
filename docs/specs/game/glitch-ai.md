# Glitch AI

## Overview

The four Glitches are the heart of the game. Each has its own personality, and the difficulty setting changes how intelligent they are and how well they cooperate. They wander on Easy, follow individual personalities on Medium, and hunt as a coordinated team on Hard. Difficulty changes behaviour, not only speed.

## Parent Domain

`./game.md`

## Dependencies

- The maze from `./game.md`: open tiles, intersections, tunnels, home corners, the center box and its exit tile.
- Spark's current tile and heading. The AI never reads queued input, so it cannot know a turn before Spark makes it.
- The seedable random number generator from `./game.md`.

## Personas

- **Easy player:** wants a relaxed game where the Glitches are a mild threat.
- **Medium player:** wants classic arcade tension, with readable personalities they can learn and exploit.
- **Hard player:** wants to be hunted by a team that cooperates and tries to trap them.

## Core Requirements

### Must Have

#### The cast

| Glitch | Shape and color | Home corner | Personality target |
|---|---|---|---|
| Triangle | Red triangle | Top right | **Chaser:** Spark's tile. |
| Hexagon | Purple hexagon | Top left | **Ambusher:** 4 tiles ahead of Spark along its heading. |
| Square | Orange square | Bottom right | **Flanker:** take the tile 2 ahead of Spark, then double the vector from the Triangle to it. |
| Diamond | Green diamond | Bottom left | **Shy:** Spark's tile while the straight-line distance to Spark is `> 8` tiles; otherwise its home corner. |

Each Glitch has two white pixel eyes that point in its direction of travel.

#### Rules at every difficulty

- Glitches decide their direction only on entering a tile with more than one legal exit. In a corridor they keep going.
- A Glitch never turns back the way it came, except at the moment its mode changes from Chase to Scatter, Scatter to Chase, or into Frightened. At that moment every Glitch that is outside the box reverses.
- A Glitch never enters a wall. Only a Glitch that is leaving or returning may pass through the center box's door.
- Glitches leave the center box one at a time, Triangle first, then Hexagon, Square and Diamond, at the release times in the tuning table.
- **Frightened** (during Overcharge): Glitches are drawn as hollow white wireframes, move at frightened speed, and can be caught. During the last 2 s they flash between wireframe and their own color.
- **Returning** (after being caught): a Glitch is drawn as a faint outline of its shape, takes the shortest path to the box at returning speed, cannot hurt Spark, re-forms in the box and comes back out in its current wave mode.
- Speed is halved in tunnel tiles for Glitches only.

#### Easy

- At each decision, the Glitch takes the direction that moves it closest to its personality target with probability `0.25`. Otherwise it picks uniformly among its other legal directions.
- Waves: Scatter 7 s, then Chase 20 s, repeating for the whole level.
- Frightened: each move is chosen uniformly at random among legal directions.

#### Medium

- At each decision, the Glitch chooses the legal direction whose next tile has the smallest straight-line distance to its target. Ties are broken in the fixed order up, left, down, right.
- The target is the personality target in Chase and the home corner in Scatter.
- Waves: Scatter 7 s, Chase 20 s, Scatter 7 s, Chase 20 s, Scatter 5 s, Chase 20 s, Scatter 5 s, then Chase for the rest of the level.
- Frightened: each move is chosen uniformly at random among legal directions.

#### Hard

- Glitches move by true shortest paths. Distances are counted in steps through the maze (including tunnels), not in straight lines.
- **Team coordinator:** at each decision, every Glitch's target comes from a shared plan built from Spark's tile and heading:
  - It finds Spark's **escape junctions**: the first intersection reached in each open direction from Spark's tile.
  - It assigns one Glitch to chase Spark directly, and assigns the others to escape junctions, so that as many of Spark's exits as possible are covered by a Glitch that can reach them first. A junction counts as covered only when the Glitch needs strictly fewer steps than Spark. A tie goes to Spark, because Glitches are never faster.
  - The plan is computed once per simulation step and shared by every Hard decision in that step.
  - No two Glitches cover the same junction while an uncovered junction remains. A Glitch with nothing to cover targets the Ambusher tile.
  - Personality sets each Glitch's preferred role when several assignments are equally good. The Triangle prefers chasing. The Hexagon prefers the junction ahead of Spark's heading. The Square prefers the junction behind Spark. The Diamond prefers any remaining junction.
- Waves: Scatter 3 s, then Chase for the rest of the level.
- **Frightened:** each Glitch moves to the neighbouring tile that is farthest from Spark by path distance. Ties go to the tile closest to the shared regroup point: the home corner farthest from Spark by path distance. The Glitches flee toward one another and re-form as a group.
- Fairness: Hard Glitches are never faster than Spark (see the tuning table). They see only Spark's current tile and heading.

#### Tuning

Spark moves at 8 tiles/s on level 1 at every difficulty. Its speed rises by 0.2 tiles/s per level, up to 9 tiles/s. Glitch speeds are a fraction of Spark's speed on the current level.

Every number in this spec (the table below, the wave timings, the Easy probability and the Shy distance) is a builder's call, not the developer's.

| | Easy | Medium | Hard |
|---|---|---|---|
| Glitch speed (level 1) | 0.75 | 0.90 | 0.95 |
| Speed gain per level | +0.01 | +0.02 | +0.02 |
| Speed cap | 0.85 | 0.98 | 1.00 |
| Frightened speed | 0.50 | 0.50 | 0.60 |
| Returning speed | 2.00 | 2.00 | 2.00 |
| Overcharge length (level 1) | 8 s | 6 s | 4 s |
| Overcharge length change per level | −0.5 s | −0.5 s | −0.5 s |
| Overcharge length floor | 4 s | 2 s | 1.5 s |
| Release times from the box | 0, 4, 8, 12 s | 0, 3, 6, 9 s | 0, 1.5, 3, 4.5 s |

These values are starting points for play-testing. If play-testing changes them, update this table.

### Must Not Do

- No Glitch reads queued input or predicts Spark's future turns.
- No Glitch passes through a wall or reverses outside the moments listed above.
- Medium and Hard decisions use no randomness, so a given state always produces the same move. Easy and Frightened moves draw only from the seeded random number generator.

#### AI overlay

An optional overlay draws what the AI is deciding, so a player can watch the personalities and the Hard team at work. It is turned on in Settings under Debug (see `./game.md`) and works in every build, including the published site.

- On every difficulty, each Glitch that has a target gets a crosshair on its target tile and a dashed line from the Glitch to it, both in the Glitch's color. A Glitch in the box with no target yet draws nothing.
- On Hard, while the team plan is in force, each active Glitch is labelled with its role (CHASE, COVER or AMBUSH). Each escape junction assigned to a Glitch gets a ring in that Glitch's color. An escape junction with no Glitch assigned gets a grey dashed ring labelled OPEN.
- During Overcharge on Hard, the shared regroup point is marked.
- The overlay shows the targets and plan the AI is pursuing on the latest step, not a separate recomputation that could disagree with it. Each Glitch's target is refreshed every step from the same target rule and team plan that its next decision will use, so a crosshair always agrees with the role label beside it, even between junctions. Drawing the overlay never changes the game state.

### Nice to Have

## Technical Constraints

- The AI is pure functions of game state and the random number generator, so it can be unit-tested without a browser.
- A path search on the maze must fit the per-step budget in `./game.md`. Breadth-first search on the tile graph is sufficient for a maze of this size.

## Resilience

No external dependencies. No resilience strategy required.

## Observability

The AI overlay is the only window into the AI's decisions. There is no logging.

## Security

Not applicable: the AI handles no user data and does no I/O.

## Performance & Scalability

All four Glitches' decisions in one simulation step, including the Hard coordinator, fit within the 2 ms per-step budget in `./game.md`.

## Testing Strategy

Unit tests use small hand-built mazes and a fixed seed to cover:

- Each personality's chosen direction on Medium.
- That no Glitch reverses outside a mode change.
- The wave schedule for each difficulty.
- That Easy follows its target only some of the time, across a seeded run.
- That Hard uses true shortest paths where straight-line steering would choose wrongly.
- That the Hard coordinator covers different escape junctions.
- That frightened Glitches on Hard flee and regroup.

## Open Questions

None.
