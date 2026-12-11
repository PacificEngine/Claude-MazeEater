# Hard Trap AI, Game Speed and Main Menu: Design

## Intent

On Hard, the Glitches should trap Spark the way a smart team would. Today they plan only one junction ahead and only count steps to that junction. When a Glitch loses that race it still heads there, so its trap has a hole in it. The developer escaped every trap by making sure they weren't boxed in for the next few tiles. When they had to clear a corner, they grabbed the Overcharge cube and walked through.

The developer wants Hard to reason about where Spark *could* be. For each Glitch, the AI should know every tile Spark could reach before that Glitch could get there. The team should use all of those possibilities to close Spark's escape routes and push it into a dead end or a corner.

Two smaller requests ride along. The game should run a little slower, with the speed chosen in Settings. Settings should also have a button that returns to the main menu.

## Goals

### Hard hunting

- **Hard is near impossible.** This is the developer's call. Losing is the expected outcome, and surviving a while is the achievement. It supersedes the original design's builder's call that "a skilled player [must have] a way out".
- **Each Glitch reasons from where Spark could be.** For every tile, the AI knows how soon Spark could reach it and how soon each Glitch could. A Glitch **wins** a tile when it would get there strictly before Spark, and a tie goes to Spark. Arrival times use the actors' real speeds, including the Glitch slowdown in tunnels. Comparing step counts alone, as today, flatters the slower Glitches.
- **Arrival times follow each side's movement rules.** *My call.*
  - Spark can reverse at any moment, so its time to a tile is its plain shortest path.
  - A Glitch can't reverse outside mode changes, so its time accounts for its current heading and its progress within the current tile. A tile directly behind a Glitch is not one it reaches quickly.
  - Only active Glitches count. Glitches that are boxed, leaving or returning don't claim tiles until they are back out and active.
- **Spark's safe area** is every tile Spark can reach before any Glitch. Spark can only reach it by passing through tiles it also reaches first.
- **When the trap runs.**
  - The team plan runs during Chase waves only.
  - Hard keeps its opening 3 s Scatter to the home corners, unchanged. *My call.*
- **The team shrinks the safe area.**
  - The Glitches pick targets so that, once they hold them, Spark's safe area is as small as possible.
  - The cut-off spot that seals a route may lie further down a corridor than the nearest junction. The team keeps tightening until the safe area is a dead end or a corner.
  - At least one Glitch keeps pressing Spark directly so the area keeps shrinking. *My call: without a chaser, Spark could sit still in a large area that is technically sealed.*
- **No hopeless races.** A Glitch never targets a cut-off spot it would lose the race to. A Glitch with no spot it can win joins the press on Spark. *My call.*
- **The finish.** Once Spark's safe area is sealed, the cut-off Glitches hold their spots and the chaser goes in after Spark. The team never waits for Spark to step out, so Spark can't stall forever. *My call.*
- **Near a cube, the Glitches back off a little.** When Spark gets near an uneaten Overcharge cell, the Glitches ease back slightly, so they aren't caught the moment it is grabbed. The margin is small, because a Glitch being caught isn't a big deal. They don't guard the cube or keep Spark away from it. The back-off only adds distance between each Glitch and Spark. The cut-off spots still hold, and a cube inside the safe area doesn't loosen the trap. *My call. The distance that counts as "near" and the size of the margin are the builder's call.*
- **During Overcharge, they split, then shadow.**
  - When Spark grabs a cube, the Glitches split off in different directions, and no longer flee to one shared regroup corner.
  - Each Glitch keeps checking whether Spark could reach it before Overcharge runs out. Once it is far enough away that Spark can't, it turns back toward Spark. It hovers just outside that reach, which shrinks as the time runs down.
  - When Overcharge ends, the team is already close and the hunt resumes at once.
  - A Glitch never knowingly steps inside Spark's reach while frightened. *My call: it can still be caught if Spark gets there first along a route the estimate missed, and that's acceptable.*

### Overlay

The AI overlay should show the new thinking:

- On Hard, the overlay shades Spark's safe area.
- On Hard, each Glitch's crosshair sits on its cut-off spot, or on Spark for the chaser.
- During Overcharge on Hard, the overlay shades the area Spark could reach before Overcharge ends.

The role labels change to match. *My call: CHASE and CUT OFF replace CHASE, COVER and AMBUSH. The OPEN junction rings and the regroup marker go away, because the shading now shows what is open.*

### Game speed

- A new **Speed** row in Settings offers Slow, Normal and Fast. It is saved between visits like the other settings.
- Normal is about 80% of today's pace, Fast is today's pace, and Slow is about 60%. The new default is Normal. *These values are my call, and the developer accepted them.*
- Speed scales the whole game evenly, because it changes how much game time passes per real second. Spark, the Glitches, the timers and Overcharge all slow together, so Hard's reasoning, its fairness and every simulation step are unchanged.
- A change takes effect as soon as the panel closes. A stored value that is missing or unreadable means Normal.

### Main menu

- A **Main menu** button in the Settings panel ends the current game and returns to the title screen.
- If a game is in progress, including a paused one, it first asks for confirmation, for example "Leave this game?" with Leave and Stay.
- The score of a game left this way does not go on the high-score table.
- On the title screen the button is hidden or disabled.

*These are my calls, and the developer accepted them.*

## Non-goals

- Changing Easy or Medium. Their behaviour must stay exactly as it is, and seeded games on those difficulties must play out identically. *This is my assumption. The developer didn't object.*
- Making Glitches faster than Spark on Hard.
- New mazes, scoring or lives rules.
- **Retuning Hard's numbers.** This is the developer's call. The Hard row of the tuning table and the 3 s opening Scatter stay as they are: speeds, release times and Overcharge length. All the added difficulty comes from the trapping. If the bot shows trapping alone falls short of "near impossible", the builder reports the measured result instead of tuning.
- **High scores kept per speed.** This is the developer's call. There is still one high score per difficulty, whatever the speed.

## Anti-goals (a failure even if it works)

- **Glitches knowing the future.** They see only Spark's current tile and heading, as today. They never read queued input and never assume which way Spark will turn. Considering every place Spark could go is allowed. Betting on one of them is not.
- **Glitches cheating physically.** No wall clipping, no reversing outside the existing reversal moments, and no extra speed.
- **Hard getting harder by speed alone.** The added difficulty must come from the trapping.
- **Stutter on phones.** If the extra thinking makes Hard drop frames on a phone, the feature has failed.
- **Randomness on Hard.** A given state must always produce the same Hard decisions.

## Constraints

- **The core stays pure.** It runs in fixed 1/60 s steps, takes its randomness from the seeded generator, and has no DOM access. Rendering only reads state.
- **The per-step budget stands.** Each simulation step must finish in under 2 ms on desktop, including all Hard thinking. The game must hold 60 fps on a mid-range phone. With up to 5 steps in one frame, the per-step cost matters there.
- **The overlay shows the AI's real plan.** It reads the targets and plan from the same step that steers the Glitches, and never recomputes them.
- **Saved data stays compatible.** The new speed setting is one more `localStorage` key, `spark.speed`, holding `"slow"`, `"normal"` or `"fast"`. The existing keys don't change.
- **The specs come first.** `docs/specs/game/glitch-ai.md` (the Hard section, the Must Not Do line about predicting turns, and the AI overlay section) and `docs/specs/game/game.md` (Settings and the Data Model) are updated to describe the new behaviour before code is written.

## How we'll know it worked

- Two scripted bots play seeded Hard games against today's Hard AI and the new one. *My call: the bot from the original tuning wasn't kept, so the builder writes them as a script outside the test suite.*
  - The greedy bot heads for the nearest bit, flees any Glitch within a few tiles, and takes an Overcharge cell when one is close.
  - The evasive bot avoids being cornered: at each decision it takes the exit that leaves Spark the largest safe area, and moves toward bits only when exits are equally safe.
  - Survival is Chase time until Spark first loses a life. Scatter and Overcharge don't count, because the team plan doesn't run during them.
  - Both bots play the same fixed seeds against the old AI and the new AI, so the baseline is measured fresh rather than taken from the earlier figure of about 27 s.
  - The new AI makes the evasive bot survive clearly and consistently less long, and the greedy bot survives no longer.
- On Easy and Medium, seeded games give byte-identical results before and after the change.
- The worst-case Hard step stays under 2 ms on desktop.
- The developer plays Hard with the overlay on and can see the safe area shrink and the cut-off spots close in.

## Left to the builder

- The algorithm that turns arrival times into a team plan, such as how cut-off candidates are found and how the team searches for the assignment that leaves the smallest safe area.
- How Glitches pick different directions when Overcharge starts.
- What "near a cube" means and how big the back-off margin is.
- The exact Speed multipliers around 60%, 80% and 100%.
- How the confirmation step looks.
- How the safe-area shading looks, within the existing neon style.
- How personalities break ties between equally good plans on Hard, as they do today.
