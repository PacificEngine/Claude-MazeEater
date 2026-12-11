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
- **Hard player:** wants to be hunted by a team that reasons about every escape and closes them off. Surviving at all is the challenge.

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
- Hard is meant to be near impossible. Losing is expected, and surviving a while is the achievement. All of its difficulty comes from trapping. Its speeds and timings stay as in the tuning table.
- **Arrival times.** The team reasons about when each side could reach each tile, in seconds, at the actors' real speeds.
  - Spark can reverse at any moment, so its time to a tile follows its shortest path.
  - A Glitch can't reverse outside the moments above, so its time starts from its current heading and its progress within its tile. A tile directly behind a Glitch is not one it reaches quickly. Glitch times include the tunnel slowdown.
  - Only active Glitches count. A Glitch that is boxed, leaving or returning claims no tiles.
- A Glitch **wins** a tile when it would arrive strictly before Spark. A tie goes to Spark.
- **Spark's safe area** is the set of tiles Spark wins, counting only tiles it can reach without passing through a tile a Glitch wins.
- **Team plan:** in Chase, every Glitch's target comes from one shared plan, computed once per simulation step from Spark's tile and heading.
  - **CHASE.** At least one Glitch presses Spark directly, targeting Spark's tile.
  - **CUT OFF.** The other Glitches target cut-off spots: tiles on the edge of Spark's safe area that the Glitch wins. Together they are chosen so that, once held, they leave Spark's safe area as small as possible. A cut-off spot can lie further down a corridor than the nearest intersection.
  - A Glitch never targets a cut-off spot it would lose the race to. A Glitch that wins no useful spot joins the chase.
  - Once the safe area is sealed, the cut-off Glitches hold their spots and the chaser goes in after Spark. The team never waits for Spark to come out.
  - Personality breaks ties between equally good plans. The Triangle prefers chasing. The Hexagon prefers spots ahead of Spark's heading. The Square prefers spots behind Spark. The Diamond prefers any remaining spot.
- **Near a cube:** while Spark is within a short path distance of an uneaten Overcharge cell, every Glitch keeps a small extra distance from Spark, so it isn't caught the moment the cell is taken. The margin is small. Cut-off spots still hold, and the Glitches never guard a cell or steer Spark away from it.
- Waves: Scatter 3 s, then Chase for the rest of the level. The team plan applies only in Chase.
- **Frightened:** the Glitches scatter in different directions. They don't share a regroup point.
  - Each Glitch checks whether Spark could reach it before Overcharge ends.
  - While Spark could, the Glitch moves away. Once Spark couldn't, it turns back toward Spark and hovers just outside Spark's reach, a reach that shrinks as the time runs down.
  - A frightened Glitch never knowingly steps onto a tile Spark could reach before Overcharge ends.
  - When Overcharge ends, the team is already close and the plan resumes.
- Fairness: Hard Glitches are never faster than Spark (see the tuning table). They see only Spark's current tile and heading. They consider every place Spark could go, but never bet on one turn.

#### Tuning

Spark moves at 8 tiles/s on level 1 at every difficulty. Its speed rises by 0.2 tiles/s per level, up to 9 tiles/s. Glitch speeds are a fraction of Spark's speed on the current level.

Every number in this spec is a builder's call, not the developer's: the table below, the wave timings, the Easy probability, the Shy distance, and the Hard near-cube distance and margin. One exception is the developer's: the Hard column and Hard's 3 s Scatter are not retuned to make Hard harder.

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

- No Glitch reads queued input or bets on which way Spark will turn. Hard considers every tile Spark could reach, which is allowed. Assuming one particular choice is not.
- No Glitch passes through a wall or reverses outside the moments listed above.
- Medium and Hard decisions use no randomness, so a given state always produces the same move. Easy and Frightened moves draw only from the seeded random number generator.

#### AI overlay

An optional overlay draws what the AI is deciding, so a player can watch the personalities and the Hard team at work. It is turned on in Settings under Debug (see `./game.md`) and works in every build, including the published site.

- On every difficulty, each Glitch that has a target gets a crosshair on its target tile and a dashed line from the Glitch to it, both in the Glitch's color. A Glitch in the box with no target yet draws nothing.
- On Hard, while the team plan is in force, Spark's safe area is shaded. Each active Glitch is labelled with its role, CHASE or CUT OFF, and its crosshair sits on Spark or on its cut-off spot.
- During Overcharge on Hard, the area Spark could reach before Overcharge ends is shaded.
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

All four Glitches' decisions in one simulation step, including the Hard team plan and its arrival times, fit within the 2 ms per-step budget in `./game.md`. Up to 5 steps can run in one frame, so Hard must not drop frames on a mid-range phone.

Hard's strength is measured by two scripted bots, kept as scripts outside the test suite. Both play the same fixed seeds against the previous and the new Hard AI.
- **Greedy bot:** heads for the nearest bit, flees any Glitch within a few tiles, and takes a nearby Overcharge cell.
- **Evasive bot:** plays like a player who avoids being cornered. At each decision it takes the exit that leaves Spark the largest safe area, and moves toward bits only when exits are equally safe.
- Survival is measured as Chase time until Spark first loses a life. Scatter and Overcharge are excluded, because the team plan doesn't run during them.
- The new AI must make the evasive bot survive clearly and consistently less long. The greedy bot must not survive longer.

## Testing Strategy

Unit tests use small hand-built mazes and a fixed seed to cover:

- Each personality's chosen direction on Medium.
- That no Glitch reverses outside a mode change.
- The wave schedule for each difficulty.
- That Easy follows its target only some of the time, across a seeded run.
- That Hard uses true shortest paths where straight-line steering would choose wrongly.
- That a Hard Glitch's arrival time respects its heading, so it never claims a tile directly behind it as a quick win.
- That the Hard team never targets a cut-off spot it would lose the race to, and seals a dead end when it can.
- That frightened Glitches on Hard split up, stay outside Spark's reach, and close in as Overcharge runs down.
- That seeded games on Easy and Medium play out exactly as before the Hard change.

## Open Questions

None.
