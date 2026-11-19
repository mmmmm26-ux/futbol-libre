# 03 — Roadmap, Benchmarks and Compute Costs (Sections D and E)

## D. Milestones

Durations assume **part-time work driven from an iPhone**, with Claude Code on
the web doing implementation and test runs. They are estimates. Each milestone
ends with: green tests in CI, a short results report in `reports/`, and a
tagged GitHub release.

| # | Milestone | Deliverables | Exit criteria (measurable) | Est. time |
|---|---|---|---|---|
| **M0** | Foundation | Repo layout, `pyproject.toml`, Dockerfile, CI (lint + tests), docs | CI green on every push. Docker image builds. | 1 week |
| **M1** | Playable simulator v0 | Deterministic engine, 8 original cards, towers, resource, deck cycle, movement, targeting, spells, victory and overtime, renderer (PNG/GIF), Gymnasium + PettingZoo envs, random & scripted bots | ≥ 95 % line coverage on `mechanics/`. Determinism test (same seed + actions → same hash) passes over 1 000 fuzzed matches. Throughput measured and reported. | 2–4 weeks |
| **M2** | Baselines + evaluation harness | Scripted bots (rusher, defender, cycler, greedy), SB3 MaskablePPO baseline, curriculum stage 1 (defence scenarios), evaluation CLI with Wilson CIs and Elo/Bradley-Terry | MaskablePPO beats random at ≥ 95 % and at least one scripted bot at > 50 % (CI excludes 50 %), across 3 seeds | 2–3 weeks |
| **M3** | Main agent architecture | Custom PPO, entity-transformer + CNN + LSTM, AR action head, privileged critic, aux heads, ONNX export | Reproduces the M2 SB3 result (sanity check). Beats the M2 baseline head-to-head with significance. Ablation table for ≥ 4 components. | 3–5 weeks |
| **M4** | Self-play league | Snapshot pool, PFSP, 1–2 exploiters, model registry, rating dashboard, curriculum stages 2–3 | Monotone (within CI) improvement vs. a **frozen held-out pool** across league generations. No forgetting regression > 5 pp vs. earlier snapshots. | 3–5 weeks |
| **M5** | Mechanics expansion + performance | ~24–32 original cards, air/ground, buildings, varied spells, deck builder, projectiles, collision. Profiler-guided speed-up (Numba or Rust/PyO3 core if needed). | ≥ 3× throughput vs. M1 (if needed). Generalisation: win rate on **unseen decks** reported with CI. | 4–6 weeks |
| **M6** | Opponent modelling + planning | Belief state, cycle and resource estimators, opponent-style embedding, determinised-rollout search, macro-intent (HRL) ablation, temporal-transformer ablation | Each component kept **only if** it improves held-out Elo at equal compute (or equal wall-clock for search) | 4–6 weeks |
| **M7** | Perception research track | Synthetic-frame dataset from our renderer, detector + hand classifier + OCR + tracker, private real-footage evaluation set | Reported mAP, hand accuracy, resource MAE, confidence calibration (ECE) on held-out footage | 4–6 weeks |
| **M8** | Android app (own game) | Kotlin app running the engine (Kotlin port of the core, or an embedded build), on-device ONNX policy, latency telemetry, CI-built APK | p95 decision latency measured on device. Agent vs. scripted bot on-device matches the cloud results within CI. | 4–6 weeks |
| **M9** | Backend + MLOps hardening | FastAPI inference/registry, continuous evaluation job, replay browser | Reproducible "train → evaluate → register → deploy" loop runnable from the phone | 2–3 weeks |

**Total: roughly 7–12 months part-time.** M0–M4 (about 3 months) is the
scientific core. If the M4 agent can't reliably beat strong scripted bots on
held-out decks, we fix that before expanding scope.

### D.1 Curriculum stages

| Stage | Scenario | Purpose |
|---|---|---|
| C1 | Defend: scripted enemy pushes one lane; agent has a fixed hand | Learn counter-placement |
| C2 | Attack: passive enemy; agent must take a tower within 60 s | Learn lane pressure and spell value |
| C3 | Full match vs. weak scripted bots | Combine primitives |
| C4 | Full match vs. strong scripted bots and random decks | Robustness |
| C5 | League self-play (mixed with scripted opponents at ~10–20 %) | Open-ended improvement without forgetting basics |

Promotion between stages is automatic: win rate ≥ threshold over the last N
evaluation games, with a CI.

## Benchmarks and statistical protocol (project brief §10)

| Metric | Definition |
|---|---|
| Win rate vs. baselines | Per opponent, both sides (sides swapped), Wilson 95 % CI |
| Win rate vs. **held-out** opponents | Frozen pool never used in training (separate scripted styles + past snapshots of other seeds) |
| Rating | Bradley-Terry / Elo fitted over all evaluation games, bootstrap CI |
| Tower damage | Mean damage dealt and taken per match |
| Resource efficiency | Resource-weighted value trades: opponent resource destroyed ÷ own resource spent; resource leaked at cap |
| Defensive success rate | % of opponent pushes (defined by a damage threshold) neutralised without tower loss |
| Strategic consistency | Variance of the win rate across seeds; behavioural entropy |
| Generalisation | Win rate with unseen decks (held-out card combinations) |
| Decision latency | p50/p95 inference ms (server CPU, phone CPU) |
| Training stability | Learning-curve IQM across ≥ 3 (target 5) seeds with stratified bootstrap CIs (Agarwal et al. 2021, `rliable`) |

Sample-size rule of thumb: for a ±3 pp 95 % CI near 50 % win rate, about
**1 000 games per comparison**. Small matches are cheap (~seconds), so this is
affordable. Comparisons between versions use **paired seeds**. Every report
states the number of games, number of seeds, engine version and checkpoint
hashes.

## E. Compute requirements and costs

### E.1 What dominates cost

The model is small (1–3 M parameters), so **CPU simulation throughput**
dominates, not GPU. Planning numbers, to be **replaced with measurements** in M1:

- Python engine target: ≥ 1 000 agent decisions/s per CPU core
  (= 5 000 ticks/s at 5 ticks per decision, 10 Hz tick). If we miss this, M5 adds a
  Numba or Rust core.
- Sample budgets (assumed from comparable published work; uncertain by ±1 order
  of magnitude):
  - M2 baseline: 10–50 M decisions
  - M3 per run: 50–200 M
  - M4 league: 0.5–2 B in total

At 1 000 decisions/s/core, a 32-vCPU machine produces about 30 k decisions/s,
i.e. 100 M decisions in about 1 hour.

### E.2 Indicative prices (late 2026)

Prices change often, so verify them on provider pages. The ranges reflect
spot/community vs. on-demand pricing.

| Resource | Typical use | Indicative price |
|---|---|---|
| Claude Code on the web (this environment) | Implementation, tests, small training smoke-runs | Your existing plan |
| GitHub Codespaces | Interactive editing / quick runs | Free monthly quota for personal accounts, then pay-as-you-go |
| GitHub Actions | CI tests, APK builds | Free for public repos; private repos have a free monthly minute quota |
| Google Colab (free / Pro) | GPU notebooks, CV training | Free (limited, sessions get preempted) / ~US$10–12 per month |
| Kaggle Notebooks | Free GPU hours with a weekly quota | Free |
| CPU spot VM, 32 vCPU (GCP/AWS/Hetzner etc.) | Self-play rollouts | ~US$0.30–1.20 / hour |
| GPU cloud (RunPod, Lambda, Vast.ai), L4/A10/RTX-4090 class | Learner + rollouts on one box | ~US$0.30–1.20 / hour |
| Weights & Biases | Experiment tracking | Free personal tier |
| Hugging Face Hub | Model + private dataset storage | Free tier sufficient early |

### E.3 Budget per phase (estimates)

| Phase | Compute | Estimated cost |
|---|---|---|
| M0–M1 | Cloud dev container + CI | **US$0** |
| M2 | ~10–30 CPU-hours (Colab/Kaggle/spot) | **US$0–20** |
| M3 (with ablations, 3 seeds each) | ~100–300 box-hours | **US$40–250** |
| M4 league | ~200–800 box-hours | **US$100–600** |
| M5–M6 | ~300–1 000 box-hours | **US$150–900** |
| M7 CV | ~20–60 GPU-hours (Colab/Kaggle) | **US$0–60** |
| M8 Android | CI + cloud device testing | **US$0–30** |
| **Total, rough** | | **≈ US$300–1 900** over the project |

Cost controls: spot instances with checkpoint-every-N-minutes resume,
automatic shutdown at the end of a job, a smoke-test on a tiny budget before
every large run, and a hard spending alert on every cloud account.

For calibration: published superhuman RTS agents (e.g. AlphaStar) used
compute several orders of magnitude beyond this budget. Our game is far
simpler: no fog of war in the arena, about 400 decisions per match, and a small
action space. A strong agent **in our simulator** is plausible at this
budget. Matching that scale is neither necessary nor affordable.
