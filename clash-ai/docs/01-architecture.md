# 01 — Technical Architecture (Sections A and C)

## A. System architecture

### A.1 Problem characterisation (this drives every choice below)

| Property | Value in our game | Consequence |
|---|---|---|
| Players | 2, zero-sum | Self-play is the natural training signal. No cooperative MARL needed. |
| Timing | Real-time, **simultaneous** moves | Classic alternating-move MCTS does not apply directly. |
| Information | **Imperfect**: opponent hand, cycle and resource are hidden | Needs memory and a belief state. Pure perfect-information search is unsound. |
| Dynamics | Deterministic given seed + actions (by design) | Exact replays, regression tests, and search through the real simulator are possible. |
| Horizon | ~180–240 s, about 360–480 decisions at 2 Hz | Long credit assignment. Sparse terminal reward. |
| Action space | `{no-op} ∪ {4 hand slots} × {placement cells}` with legality masks | Structured, factored, mostly no-op. Needs masking and an autoregressive head. |
| Observation | Variable-size set of entities + spatial layout + scalars | Set encoder (transformer) + spatial encoder (CNN). |

### A.2 Layered architecture

```
┌───────────────────────────────────────────────────────────────────────────┐
│  12 MONITORING & LOGGING  (W&B / TensorBoard, structured logs, dashboards) │
├───────────────────────────────────────────────────────────────────────────┤
│  11 BACKEND (FastAPI): inference API · model registry · eval-job API      │
│  10 ANDROID (Kotlin): own game app · on-device inference · telemetry      │
├───────────────────────────────────────────────────────────────────────────┤
│   8 TRAINING: PPO learner · rollout workers · league · curriculum · PBT   │
│   9 EVALUATION: benchmark suites · ratings (Elo/BT) · statistics · reports│
├───────────────────────────────────────────────────────────────────────────┤
│   5 RL: policy/value networks · action heads · losses                      │
│   6 PLANNING: candidate generation · determinised rollouts · search        │
│   7 OPPONENT MODELLING: cycle tracker · resource estimator · style model   │
├───────────────────────────────────────────────────────────────────────────┤
│   3 STATE REPRESENTATION: Observation, BeliefState, feature encoders      │
│   4 VISION: screenshot → PerceivedState (with confidence)                  │
├───────────────────────────────────────────────────────────────────────────┤
│   1 SIMULATION ENGINE: fixed-tick deterministic core · replays · renderer  │
│   2 GAME MECHANICS: data-driven card specs · combat · targeting · spells  │
└───────────────────────────────────────────────────────────────────────────┘
```

**Key interface rule:** layers 5–9 never touch raw simulator internals or raw
pixels. They see only `Observation` / `BeliefState` (layer 3). The simulator
(layer 1) and the vision system (layer 4) are interchangeable **sources** of
that state. This is what makes perception research and Android integration
possible later without rewriting the agent.

### A.3 Data flow

**Training (all in the cloud):**

```
 configs/*.yaml ──► Engine (N parallel copies, CPU workers)
                      │  observe(p) → Observation (+ privileged state for critic)
                      ▼
               Policy (actor, observable info only) ──► Action ──► Engine.step
                      │
       trajectories ──┴──► Learner (GPU): PPO update ──► checkpoint
                                                          │
                     League manager ◄── ratings ◄── Evaluator (held-out pools)
                     (chooses opponents, freezes snapshots)
```

**Deployment (Android, own game):**

```
 Own game engine on device ──► Observation ──► ONNX/ExecuTorch policy ──► Action ──► engine API
        (direct state access; no screen scraping needed for our own game)
```

**Perception research (offline, recorded footage):**

```
 recorded frame ──► Vision pipeline ──► PerceivedState{value, confidence, status}
                                              │
                                              ├──► accuracy metrics vs. hand labels
                                              └──► (sim-rendered frames: exact labels for free)
```

### A.4 Module responsibilities and contracts

| # | Module (`src/clash_ai/...`) | Responsibility | Main contract |
|---|---|---|---|
| 1 | `sim/` | Fixed-tick deterministic engine, entity store, arena geometry, replay log, state hashing, renderer | `Engine(config, seed)`, `engine.step(actions) -> list[Event]`, `engine.state_hash()` |
| 2 | `mechanics/` | Card specs (YAML), combat, targeting, movement, spells, buildings, resource, deck cycle, victory rules | Pure functions over engine state. No I/O. |
| 3 | `state/` | `Observation` (per-player, legal info only), `PrivilegedState` (critic only), `BeliefState`, tensor encoders | `encode(obs) -> dict[str, Tensor]` |
| 4 | `vision/` | Detection, classification, OCR, tracking, health/resource estimation, calibration | `perceive(frame) -> PerceivedState` |
| 5 | `rl/` | Networks, action distributions with masks, PPO loss, auxiliary losses | `Policy.act(obs, mask, h) -> (action, logp, value, h')` |
| 6 | `planning/` | Candidate actions from the policy, determinised rollouts, search-at-inference | `plan(belief, policy, budget_ms) -> Action` |
| 7 | `opponent/` | Exact cycle tracking, resource estimate, card-prediction model, style embedding | `update(event)`, `belief()` |
| 8 | `training/` | Vectorised rollouts, learner, league, curriculum, checkpoints | CLI: `python -m clash_ai.training.train --config ...` |
| 9 | `evaluation/` | Fixed benchmark suites, rating systems, statistical tests, HTML/MD reports | CLI: `python -m clash_ai.evaluation.run --suite ...` |
| 10 | `android/` (Kotlin, separate Gradle project) | Own-game app, on-device inference, latency telemetry | Loads exported `policy.onnx` |
| 11 | `backend/` | FastAPI: `/act`, `/models`, `/eval-jobs`, `/replays` | OpenAPI schema |
| 12 | `monitoring/` | Structured logging, metric definitions, W&B integration | `log_metrics(dict, step)` |

### A.5 State representation

**Observation (actor input, legal information only):**

- **Entity set** (≤ 64 entities, padded and masked). Per entity: owner, card-type
  embedding id, x, y, hp fraction, absolute hp (log-scaled), is_air,
  is_building, target-type flags, attack cooldown fraction, time-alive,
  current-target relative vector.
- **Spatial grid** (default 18 × 32 cells). Entity embeddings are scattered
  onto their cells (an AlphaStar-style "scatter connection"), plus static
  channels for river, bridges, own legal placement mask and tower footprints.
- **Scalars:** own resource (exact), time remaining, phase (normal/2×/overtime),
  all six tower hp fractions, own hand (4 card ids + costs + next card), crowns.
- **Opponent history:** the last K opponent card plays (card id, position, time).

**PrivilegedState (critic only, training only):** opponent hand, opponent
resource, full opponent deck order. This is the *asymmetric actor-critic*
technique. Value estimates get far less noisy while the policy stays
legal-information-only, so nothing leaks into deployment.

**BeliefState (derived, used by planner and as extra actor features):**

- Opponent cycle: our engine uses the genre's queue mechanic (the played card
  goes to the back of the queue), so once all 8 opponent cards have been seen
  their hand is **exactly** deducible. Before that it is a distribution over
  unseen cards.
- Opponent resource: with known regeneration rules and every opponent play
  observed, this is **exactly computable** in the simulator. Under perception
  noise it becomes an interval with a confidence value. This is our running
  example of "uncertainty-aware state": exact when inputs are certain,
  calibrated intervals when they aren't.

### A.6 Action representation

```
step 1: action_type ∈ {NOOP, SLOT_0, SLOT_1, SLOT_2, SLOT_3}
        masked by affordability and cooldowns
step 2: placement ∈ grid cells (18 × 32)
        conditioned on the chosen card; masked by placement legality
        (own half, extended pocket after a side tower falls, spells anywhere)
```

The agent is queried every `decision_interval` ticks (default 0.5 s of game
time). NOOP is a real action, and choosing *when* to play matters as much as
*what* to play. Placement is produced by a small deconvolution head over the
spatial feature map, which gives a per-cell logit map. This is more
sample-efficient than flattening 576 cells into an unstructured softmax.

### A.7 Strategic intelligence: how each requirement is covered

| Requirement | Mechanism | Explicit (coded) or learned |
|---|---|---|
| Current battlefield state | Observation encoder | Explicit features → learned representation |
| Available cards | Hand in Observation | Explicit |
| Estimated opponent resource | `opponent.ResourceEstimator` (+ aux head) | Explicit, with a learned aux check |
| Previously played opponent cards | Observation history + cycle tracker | Explicit |
| Possible opponent cycle | `opponent.CycleTracker` → distribution | Explicit (exact once deck revealed) |
| Tower health | Scalars | Explicit |
| Threat levels | Interpretable "time-to-impact × DPS" features + value head | Hybrid |
| Offensive opportunities / defensive priorities | Policy + value, optional search | Learned |
| Historical opponent behaviour | LSTM memory + opponent-style embedding | Learned |
| "Why is this action good?" | Search-based comparison of the top-k candidate values, aux win-probability head, attention attribution | Approximate. We report it as an **estimate**, never as ground-truth reasoning. |

### A.8 Computer vision (research track, offline footage)

Pipeline per frame:

1. **Calibration:** detect the arena region, then a homography to normalised
   arena coordinates. Handles different resolutions, aspect ratios and
   letterboxing. iPhone recordings and Android screens differ.
2. **Fixed-ROI readers:** hand cards (image classifier over 4 + 1 slots),
   resource bar (colour segmentation + digit OCR), timer and tower hp (OCR).
3. **Battlefield detector:** units, buildings and spell effects. Candidates:
   YOLOX (Apache-2.0), RT-DETR (Apache-2.0 implementations), torchvision
   detectors (BSD). **Licence note:** Ultralytics YOLO is AGPL-3.0, which is a
   problem if the Android app is ever distributed. Benchmark it but prefer a
   permissive option for shipping.
4. **Team assignment and health:** health-bar colour and fill segmentation.
5. **Tracking:** ByteTrack-style association, which gives temporal smoothing
   and identity persistence.
6. **Output:** `PerceivedState`. Every field holds
   `{value, confidence, status ∈ {observed, inferred, stale}}`.

Data strategy:

- **(a) Synthetic frames from our own renderer** come with perfect labels. They
  are used to build and test the whole pipeline before any real data exists.
- **(b) Your own iPhone screen recordings**, privately hand-labelled (CVAT or
  Label Studio in the browser), for real-footage accuracy measurement.

Metrics: mAP@0.5 per class, hand-card accuracy, resource MAE, tracking IDF1,
calibration (ECE) of confidence values.

### A.9 Android execution (own game)

| Concern | Approach |
|---|---|
| Screen capture | Not needed for our own game, because the engine exposes state directly. For perception experiments on our own app, use `MediaProjection` (user consents each session). |
| State observation | Engine → `Observation`, identical to training. |
| Action execution | Direct engine API call. An optional "touch-realistic" mode in our own app injects simulated drag latency, to test robustness. |
| Coordinate mapping | Normalised arena coordinates (0–1) ↔ screen pixels via a per-device calibrated affine/homography transform, unit-tested on several aspect ratios. |
| Latency | Policy of ~1–3 M parameters through ONNX Runtime Mobile / ExecuTorch / LiteRT, expected at a few ms on a mid-range phone CPU (to be **measured**, not assumed). In training, the agent sees randomised action delay (0–300 ms), so it is robust to it. |
| Error detection | State consistency checks (resource in [0, cap], hand consistent with cycle), watchdog timer, inference timeout → NOOP fallback, crash-safe telemetry. |
| Recovery | Stateless policy restart from the last observation. The LSTM state is reset with a "warm-up" flag the policy was trained with. |

## C. Recommended agent and why it beats simpler options

### C.1 The recommendation

**Masked, autoregressive, recurrent PPO with an entity-transformer + spatial-CNN
encoder, an asymmetric (privileged) critic and auxiliary opponent-prediction
heads, trained by self-play in a small league with curriculum. Search at
inference is added only if it wins a controlled ablation.**

```
 entities (≤64×F) ──► Transformer encoder (2–3 layers, d=128, 4 heads) ──┐
                         │ scatter to grid                               │ pooled
 spatial (C×18×32) ──► + ──► ResNet-CNN (3–4 blocks) ─────────────────────┤
 scalars + hand + history ──► MLP ────────────────────────────────────────┤
                                                                          ▼
                                                        LSTM core (256–512)
                             ┌───────────────┬────────────────┬───────────┴───────┐
                    action_type head   placement head      value head        aux heads
                    (5 logits, masked) (deconv → 18×32,    (actor features   (opp. next card,
                                        card-conditioned,   + PRIVILEGED      opp. resource,
                                        masked)             state; train only) win probability)
```

Size: about 1–3 M parameters. Small enough for phone inference and cheap
training. Large enough for the problem, as judged by comparable published game
agents. This is to be verified by scaling ablations in M3.

### C.2 Why each component is there (and the simpler thing it beats)

Each row is a **hypothesis tested by ablation** in M3/M6, not an article of
faith.

| Component | Simpler alternative | Why we expect the component to win | Ablation |
|---|---|---|---|
| PPO | DQN / Rainbow | Native handling of structured, masked, autoregressive discrete actions. Stable under the non-stationarity of self-play. Proven in large games (OpenAI Five). | MaskablePPO vs. QR-DQN on M2 tasks |
| Action masking | Penalising illegal actions | Removes wasted exploration. Masking is consistently better in large discrete spaces (Huang & Ontañón 2020). | Mask vs. penalty |
| Autoregressive card → placement | Flat 5 × 576 softmax | Placement conditioned on card. Fewer parameters, better credit assignment. | AR vs. flat |
| Entity transformer | Image-only CNN | Variable entity count, permutation-invariant, exact attributes (hp, cooldown) rather than pixels. | Transformer vs. CNN-only |
| Spatial CNN + scatter | Entity-only | Geometry (lanes, river, ranges) is spatial. The placement head needs a spatial map. | With vs. without |
| LSTM | Frame-stacking | Hidden info (opponent cycle, past plays) spans the whole match, not 4 frames. | LSTM vs. stack-4 |
| Asymmetric critic | Same-input critic | Lower-variance advantages in imperfect-information games, with no deployment leakage. | Privileged vs. not |
| Aux opponent heads | None | Cheap representation learning for opponent modelling. Explicit, measurable belief quality. | With vs. without |
| League self-play | Naive latest-vs-latest | Naive self-play cycles and forgets ("rock-paper-scissors" collapse). A league against past snapshots plus exploiters fixes this (AlphaStar). | League vs. naive, judged on held-out pool |
| Curriculum | Full game from step 0 | Sparse reward over ~400 decisions is very hard from scratch. Staged scenarios bootstrap defence/attack primitives. | Curriculum vs. none, equal compute |
| Search at inference (optional) | Pure policy | Can fix tactical blunders; costs latency. Kept only if it wins at **equal wall-clock**. | Policy vs. policy + rollouts |

### C.3 Explicitly deferred (and why)

- **Hierarchical RL (options/macro-intents):** adds complexity with uncertain
  gains at this horizon. It is tested in M6 as a "macro-intent" auxiliary head,
  and only promoted if it wins.
- **Model-based RL (Dreamer, MuZero):** we already **have** an exact, fast
  simulator, so learning a world model buys little in-sim. It would matter for
  the real game, where no simulator exists, but that is out of scope
  (see 00-compliance).
- **Population-Based Training:** valuable but expensive. It is used in M4+ only
  for a few key hyperparameters (learning rate, entropy coefficient,
  shaping-anneal rate), when the budget allows.
- **Cooperative MARL algorithms (MAPPO, QMIX):** the game is 1v1 zero-sum.
  "Multi-agent" here means self-play and population training, not cooperation.
