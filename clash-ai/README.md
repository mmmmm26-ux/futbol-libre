# Clash AI: Self-Learning Agent for Lane-Based Card Strategy Games

Research project: a deep-RL agent that learns real-time, two-lane,
card-deployment strategy through self-play in **our own original, deterministic
simulator**, with a perception research track and an Android app for our own game.

> **Status:** planning complete (architecture, approach comparison, roadmap,
> simulator spec). **No engine code yet.** Next: Task 1 (`docs/06-task-01.md`).
> No performance claims are made until measured; see the benchmarks in
> `docs/03-roadmap-and-costs.md`.

## Documents

| Doc | Contents |
|---|---|
| [00 — Scope & compliance](docs/00-compliance-and-scope.md) | What we will and won't build; ToS; sim-to-real gap; parameter provenance |
| [01 — Architecture](docs/01-architecture.md) | (A) system architecture, (C) recommended agent and why |
| [02 — RL approaches](docs/02-rl-approaches.md) | (B) algorithm, search, population and representation comparison |
| [03 — Roadmap & costs](docs/03-roadmap-and-costs.md) | (D) milestones, curriculum, benchmarks, (E) compute and cost estimates |
| [04 — iPhone workflow](docs/04-iphone-workflow.md) | (G) tools usable from an iPhone, daily loop, limitations |
| [05 — Simulator v0 spec](docs/05-sim-v0-spec.md) | (H) first playable simulation design |
| [06 — Task 1](docs/06-task-01.md) | (I) first practical task with exact instructions |

## (F) Repository structure (target; created incrementally, milestone by milestone)

```
clash-ai/
├── README.md
├── pyproject.toml                 # single Python package, extras: [dev], [rl], [vision], [backend]
├── Dockerfile                     # CPU image; Dockerfile.gpu added in M3
├── configs/
│   ├── game/                      # engine rules + card specs (YAML, provenance-tagged)
│   ├── decks/                     # named decks; held-out decks in decks/heldout/
│   ├── training/                  # PPO / league / curriculum configs
│   └── eval/                      # benchmark suite definitions
├── src/clash_ai/
│   ├── sim/                       # 1  engine, arena, types, replay, renderer
│   ├── mechanics/                 # 2  energy, deck, combat, spells, buildings, victory
│   ├── state/                     # 3  Observation, PrivilegedState, BeliefState, encoders
│   ├── vision/                    # 4  calibration, detector, OCR, tracking, PerceivedState
│   ├── rl/                        # 5  networks, distributions, PPO, aux losses
│   ├── planning/                  # 6  candidates, determinised rollouts, search
│   ├── opponent/                  # 7  cycle tracker, resource estimator, style model
│   ├── training/                  # 8  rollout workers, learner, league, curriculum, checkpoints
│   ├── evaluation/                # 9  suites, ratings, stats, reports
│   ├── backend/                   # 11 FastAPI app: /act, /models, /eval-jobs, /replays
│   ├── monitoring/                # 12 logging, metrics, W&B integration
│   ├── envs/                      # Gymnasium + PettingZoo adapters
│   └── agents/                    # scripted bots, policy wrappers
├── android/                       # 10 Kotlin/Gradle app (own game + on-device inference)
├── notebooks/                     # Colab/Kaggle launchers (thin: clone → run CLI)
├── scripts/                       # run_match, bench_engine, export_onnx, ...
├── tests/                         # mirrors src/ layout; determinism + fuzz + symmetry
├── reports/                       # milestone reports with real outputs, replay GIFs
└── docs/
```

Large artifacts (checkpoints, datasets, real-game footage) are **never** stored
in git. They go to Hugging Face Hub / W&B artifacts, as private repos.
