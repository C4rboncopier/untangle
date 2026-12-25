# Cable physics

Code: `src/cables/`. No rendering or interface imports are allowed there (lint enforces it).

## Model

A cable is a line of particles joined by distance constraints, lying on a table seen from above.
Particles 0 and n-1 sit on the ports. If an end has a direction, the next particle is held
`STUB` px along it, so the cable leaves the port straight.

Time advances in fixed substeps of 1/480 s. A drawn frame runs as many as fit (8 at 60 Hz, 3 or 4
at 144 Hz), so there is no interpolation and no added delay between pointer and cable. A frame
simulates at most 50 ms; anything beyond is dropped.

Each substep, in this order:

1. **Predict** free particles from their velocity. Move held particles along their path for the frame.
2. **Repeat `iterations` times:**
   1. _Reach limit._ No particle may be further from a held point than the cable between is long.
   2. _Bends._ The middle particle moves toward the line between its neighbors, and they move the
      other way. Soft always, firm when tighter than `minRadius`.
   3. _Lengths._ Alternating sweep direction, so shapes don't lean.
3. **Friction**, as a position change. A particle that moved less than friction allows goes back
   exactly. This is what makes a cable truly stop.

The order matters. Running the reach limit last concentrated its correction in one segment, and
pushing only the outer two particles of a bend stretched the cable. Both were measured (below).

## Behavior on top of the solver

| Behavior                                | How                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| Never tethers a node                    | Rest lengths grow with the distance to cover (`fitLength`)                              |
| Takes slack back                        | Surplus is removed at up to `TAKE_IN_RATE` of the length per second                     |
| Carried cables tidy themselves          | While an end travels, particles ease toward a fresh lay (`TIDY_DISTANCE`)               |
| Towed cables sweep, handled cables grip | `loose` lowers friction and raises stiffness while an end moves                         |
| Always settles                          | Friction ramps up 0.2 s after the last outside movement                                 |
| Clips hold a cable                      | The nearest particle is held at the clip. Holds keep their order along the cable.       |
| Tied cables run straight                | A `taut` hold has no spare length up to the next one (1 px spare bows 9 px in 200)      |
| Reset and re-laying                     | `tidy()` eases to a fresh lay over 0.4 s, taking length in or paying it out             |
| A flick lands where you let go          | Release first follows the hand to its last position, then limits every particle's speed |
| Moves whole                             | If both ends and all holds move by the same amount, `carry()` shifts the cable          |
| Sleeps                                  | After 0.05 s with no movement. Particles are respaced evenly, then nothing runs.        |
| Recovers from bad numbers               | Rebuilt from the last resting shape, with one console warning                           |

Everything about feel is in `tuning.ts`. Constants at the top of `cable.ts` control the behaviors
in this table.

## Measurements (2026-12-25, i7-14700)

Stretch of the worst segment while the far end swings in a circle:

| Version                                               | 900 px/s | 2,700 px/s |
| ----------------------------------------------------- | -------- | ---------- |
| First version                                         | 52%      | 91%        |
| Slack taken in gradually                              | 44%      | 73%        |
| Bend moves all three particles                        | 7%       | 11%        |
| Length change spread over substeps, reach limit first | 3%       | 14%        |

A saved shape keeps at most 24 points and comes back within about 0.5 px (measured on a cable pulled
150 px aside). With 16 points it was 1 to 2 px.

Shape after the same gesture at 30, 60, 120, 144 and 240 Hz differs by less than 1 px.

Distance between where a cable was let go and where it came to rest, for a pull of about 170 px that
took one frame: 203 px at first, 17 px now. The same pull over half a second: 12 px, before and after.

Simulation time per frame from `pnpm bench`, all cables moving: 100 cables take 1.39 ms median and
1.50 ms p95, 500 cables 7.1 and 7.6 ms. 500 cables at rest take 0.001 ms.
