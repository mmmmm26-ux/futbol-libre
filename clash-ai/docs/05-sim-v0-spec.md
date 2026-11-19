# 05 — First Playable Simulation: Design Spec (Section H)

Engine version: `0.1.0`. All values below are **`provenance: design`**: they
are our original game's parameters, not claims about any commercial game. They
are deliberately simple and will be rebalanced using automated balance tests.

## H.1 Design principles

1. **Deterministic.** Fixed tick, seeded `numpy.random.Generator`, no
   wall-clock, no hash-order iteration (entities are processed in id order).
   A replay is `(config_hash, seed, action_log)`. `state_hash()` is checked in
   regression tests.
2. **Data-driven.** Cards, towers and rules live in YAML under `configs/`,
   validated with pydantic. Code holds behaviour, configs hold numbers.
3. **Symmetric and simultaneous.** Both players' actions in a tick are
   validated against the same start-of-tick state. Damage is computed from a
   snapshot and applied all at once, so neither player gets an order advantage.
4. **Pure core, thin wrappers.** `Engine` knows nothing about RL. Gymnasium,
   PettingZoo, rendering and bots are adapters.
5. **Observable by construction.** `Engine.observe(player)` returns only that
   player's legal information. `Engine.privileged(player)` is separate and
   is used only by the critic and the evaluators.

## H.2 Time model

| Parameter | Value |
|---|---|
| Tick length | 0.1 s (10 Hz) |
| Agent decision interval | every 5 ticks (0.5 s). Actions are applied at the next tick boundary. |
| Regulation | 180 s (1 800 ticks) |
| Double-resource phase | final 60 s of regulation, and overtime |
| Overtime | 60 s (600 ticks), sudden death |
| Max match length | 2 400 ticks = 480 decisions per player |

## H.3 Arena geometry

- Continuous coordinates in tile units: width 18, height 32. Player 0 defends
  the bottom (y = 0); player 1's geometry is the mirror (y → 32 − y).
- River: y ∈ [15, 17). Ground units may cross only on the two bridges,
  x ∈ [2, 5) and x ∈ [13, 16).
- Towers (player 0; mirrored for player 1):

| Tower | Centre | Radius | HP | Damage | Hit interval | Range | Notes |
|---|---|---|---|---|---|---|---|
| Left side tower | (3.5, 5.5) | 1.5 | 2 500 | 90 | 0.8 s | 7.0 | |
| Right side tower | (14.5, 5.5) | 1.5 | 2 500 | 90 | 0.8 s | 7.0 | |
| Core tower | (9.0, 2.5) | 2.0 | 4 000 | 100 | 1.0 s | 7.0 | Inactive until damaged or a side tower falls |

- **Legal placement** (units and buildings): own half (y < 15), outside tower
  footprints. After an enemy side tower falls, the "pocket" on that lane opens:
  the enemy half up to y < 21 on that lane's side of the arena (x < 9 or
  x ≥ 9). Spells may target anywhere.
- The action grid for agents is 18 × 32 cells. A unit is placed at the cell centre.

## H.4 Resource ("energy")

- Start 5, cap 10, +1 every 3.0 s (×2 in the double phase).
- Stored as an **integer** count of regen ticks, so arithmetic is exact:
  1 energy = 30 ticks, cap = 300, normal +1 per tick, double +2 per tick.
- Energy at the cap is "leaked", and the leak is counted as a metric.

## H.5 Deck and cycle

- Deck: 8 distinct cards, shuffled with the match seed. Hand = first 4, queue = last 4.
- Playing hand slot *i*: that card goes to the **back** of the queue, and the
  front of the queue fills slot *i*. The opponent can observe played cards, which
  makes the cycle exactly trackable once all 8 have been seen. This is a deliberate
  testbed for opponent modelling.

## H.6 Entity behaviour

**Lifecycle:** placed → deploying (1.0 s; untargetable: no; acting: no) →
active → dead / expired.

**Targeting** (evaluated each tick, entities in id order):

1. If the current target is alive and within `sight + 1`: keep it (target lock).
2. Otherwise, pick the nearest valid enemy within `sight` (5.5 tiles),
   according to `targets ∈ {ground, air_ground, buildings}`. Towers count as buildings.
3. Otherwise, move toward the nearest alive enemy building in the unit's
   lane-half. If none is left, move toward the core.

**Movement:**

- Ground units follow waypoints: if the destination is on the other side of the
  river, go to the nearest bridge entry (bridge centre x, y = 14.9), cross to
  y = 17.1, then head straight for the target.
- Air units fly straight.
- v0 has **no unit–unit collision**. This is flagged `approximation`, and
  soft-circle separation arrives in M5.

**Attacks:** when the target is within `range + target_radius`, stop moving.
The first hit lands after `first_hit` (0.5 s); after that, one hit every
`hit_interval`. In v0, hits are instant on landing; projectile travel time
arrives in M5. Splash damages all valid enemies within `splash_radius` of the
target.

**Spells:** resolve after `delay`. They damage all enemies in `radius`. Damage
to towers is multiplied by `tower_damage_mult`.

**Buildings:** lose `max_hp / lifetime` HP per second (decay).

## H.7 Starter card set (original)

| id | Name | Cost | Kind | HP | Damage | Hit interval | Range | Speed (tiles/s) | Targets | Count | Extra |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `warden` | Warden | 4 | ground unit | 1 500 | 170 | 1.2 s | 1.0 | 1.0 | ground | 1 | — |
| `skirmishers` | Skirmishers | 3 | ground unit | 320 | 90 | 1.0 s | 0.8 | 1.4 | ground | 3 | spawned in a small triangle |
| `longbows` | Longbows | 3 | ground unit | 260 | 85 | 1.1 s | 5.0 | 1.0 | air_ground | 2 | — |
| `juggernaut` | Juggernaut | 5 | ground unit | 2 800 | 210 | 1.5 s | 1.0 | 0.75 | buildings | 1 | — |
| `drake` | Drake | 4 | air unit | 900 | 110 | 1.4 s | 3.0 | 1.2 | air_ground | 1 | splash r = 1.0 |
| `spike_turret` | Spike Turret | 4 | building | 1 100 | 120 | 0.9 s | 6.0 | — | ground | 1 | lifetime 30 s |
| `flare` | Flare | 4 | spell | — | 520 | — | — | — | air_ground | — | radius 2.5, delay 1.0 s, tower ×0.35 |
| `spark` | Spark | 2 | spell | — | 200 | — | — | — | air_ground | — | radius 2.0, delay 0.3 s, tower ×0.35 |

Intended counter structure (to be verified by balance tests, not assumed):
Longbows and Drake answer air. Spike Turret pulls the Juggernaut. Flare and
Spark punish Skirmishers and Longbows. The Warden tanks for ranged support.

## H.8 Victory

- A side tower destroyed = 1 crown. The core destroyed = 3 crowns → immediate win.
- At the end of regulation: more crowns wins. If tied → overtime.
- Overtime: the first crown wins. At its end, lower total tower HP fraction loses.
  An exact tie is a draw.

## H.9 Per-tick update order (fixed)

1. Validate and apply queued actions (both players against the start-of-tick
   state; spend energy; spawn entities as *deploying*; cycle the deck)
2. Energy regeneration
3. Advance deploy timers, spell timers, building decay
4. Targeting (id order)
5. Movement
6. Attack resolution → damage events computed from a snapshot
7. Spell resolution → damage events
8. Apply all damage simultaneously; remove the dead; award crowns; activate the core
9. Check victory / phase transitions; increment the tick

## H.10 Public API (v0)

```python
from clash_ai.sim import Engine, load_config
from clash_ai.sim.types import Action, PlayerId

cfg = load_config("configs/game/v0.yaml")
eng = Engine(cfg, seed=123, decks=(deck_a, deck_b))
while not eng.done:
    events = eng.step({0: Action(slot=2, x=3.5, y=12.5), 1: None})  # None = no-op
obs = eng.observe(PlayerId(0))      # legal info only
priv = eng.privileged(PlayerId(0))  # training critic / evaluators only
eng.result  # MatchResult(winner, crowns, ticks, reason)
eng.state_hash()  # deterministic digest for regression tests
```

Adapters:

- `clash_ai.envs.ArenaEnv`: Gymnasium, single agent, with the opponent policy
  embedded. For SB3 in M2 the action is **flattened** to
  `Discrete(1 + 4 × K)` over a coarse placement grid with a full legality mask
  (`action_masks()`), because MultiDiscrete masks can't express
  card-dependent placement. M3 replaces this with the autoregressive head.
- `clash_ai.envs.ArenaParallelEnv`: PettingZoo `ParallelEnv` for self-play.
- `clash_ai.sim.render`: PIL top-down frames → GIF/MP4, viewable on the phone.

## H.11 Baseline bots in v0

`IdleBot`, `RandomLegalBot`, `RusherBot` (plays the cheapest unit at a bridge
when energy ≥ threshold), `DefenderBot` (when enemy ground units cross the
river, places the highest-value affordable counter in front of the threatened
tower; otherwise cycles cheap cards behind the core at full energy).

## H.12 Test plan (pytest)

| Area | Tests |
|---|---|
| Energy | Exact regen schedule, double phase, cap and leak counting, unaffordable plays rejected |
| Deck | Cycle order exact over 100 plays; hand never contains duplicates |
| Placement | Legal/illegal cells, tower footprints, pocket opening after a tower falls, spells anywhere |
| Movement | Ground units use bridges; air flies straight; arrival time within tolerance |
| Targeting | Nearest valid target, `buildings`-only behaviour, target lock, air/ground restrictions |
| Combat | First-hit delay, hit interval, splash, simultaneous kills (both die) |
| Spells | Delay, radius, tower multiplier |
| Towers | Core activation rules, crowns, immediate 3-crown win |
| Victory | Regulation win, overtime sudden death, tiebreak, draw |
| Determinism | Same seed + action log → identical `state_hash` per tick over 1 000 fuzzed matches |
| Invariants (fuzz) | HP ∈ [0, max], energy ∈ [0, cap], positions inside the arena, no NaNs, cycle conservation |
| Symmetry | Mirrored scenario → mirrored outcome (catches side bias) |
| Performance | Benchmark script reports ticks/s and decisions/s/core. Not a pass/fail test, but recorded in reports. |

## H.13 Explicitly out of scope for v0 (honest list)

Unit collision, projectile travel, knockback/stun/slow, spawn-on-death,
death damage, card levels, emotes, 2v2, special arenas. Each one enters with
tests and an `engine_version` bump.
