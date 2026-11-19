# 02 — Comparison of Learning Approaches (Section B)

Scores are **prior expectations** from the literature and from the problem
properties in `01-architecture.md §A.1`. They are not measured results.
Measured results replace these as milestones are completed (M2, M3, M6
benchmark reports).

Legend: ●●● strong fit · ●● workable · ● poor fit.

## B.1 Core RL algorithms

| Approach | Fit | Strengths here | Weaknesses here | Decision |
|---|---|---|---|---|
| **PPO** (on-policy actor-critic) | ●●● | Stable. Handles masked, factored, autoregressive actions and recurrent policies naturally. Robust to self-play non-stationarity. Proven at scale (OpenAI Five, many RTS-micro results). | Sample-inefficient: needs a fast simulator (we build one). | **Primary algorithm** |
| IMPALA / APPO (V-trace) | ●●● | Scales to many asynchronous actors with off-policy correction. | More moving parts. Its benefit appears mainly beyond ~64 actors. | **Upgrade path** if throughput limits PPO in M4+ |
| DQN family (Rainbow, QR-DQN) | ●● | Sample-efficient via replay. | Awkward with autoregressive actions. Replay of stale self-play data is harmful. Value overestimation with large masked spaces. | Baseline only (M2) |
| SAC (discrete) | ● | Entropy-regularised. | Weak empirical record in large discrete, masked spaces. | Not used |
| Behaviour cloning from scripted bots | ●● | Very cheap warm start. Gives a sanity check that the network can represent good play. | Capped at teacher level. Distribution shift. | **Warm-start option** in M3, then fine-tune with PPO |
| Evolution strategies / neuroevolution | ● | Embarrassingly parallel. | Poor sample efficiency for ~1 M-parameter policies with long horizons. | Not used |

## B.2 Planning / search

| Approach | Fit | Notes | Decision |
|---|---|---|---|
| AlphaZero-style MCTS | ● | Assumes alternating moves and perfect information. Our game is simultaneous and imperfect-information. Naive application is unsound. | Not used as-is |
| Information-set MCTS / determinised rollouts | ●● | Sample opponent hands from the belief state, roll out with the policy, pick the best of k candidates. Feasible because our engine is deterministic and fast. | **M6 ablation** (search-at-inference) |
| MuZero (learned model + MCTS) | ● | Designed for when no simulator exists. We have an exact one. Very compute-heavy. | Not used |
| Policy-guided one-step lookahead | ●● | Cheap tactical check: "does this placement get immediately punished?" | Possible fallback in M6 |

## B.3 Multi-agent / population methods

| Approach | Fit | Notes | Decision |
|---|---|---|---|
| Naive self-play (latest vs. latest) | ●● | Simple. Prone to strategy cycling and forgetting. | Baseline in M4 |
| Fictitious self-play / snapshot pools | ●●● | Train against a sample of past selves. Stabilises. | **Used** |
| Prioritised fictitious self-play (PFSP) + exploiters (AlphaStar-lite) | ●●● | Focuses on opponents the agent struggles against. Exploiter agents expose weaknesses. | **Used in M4** (main agent + 1–2 exploiters) |
| PSRO / Nash-averaged populations | ●● | Theoretically sound for zero-sum. Heavier. | Evaluation tool (Nash averaging of the league), not the training loop |
| Population-Based Training | ●● | Online hyperparameter adaptation. | M4+, small population (4–8), budget permitting |

## B.4 Representation / memory

| Approach | Fit | Notes | Decision |
|---|---|---|---|
| CNN over rendered/grid image | ●● | Good for spatial layout. Loses exact attributes unless encoded as channels. | **Spatial branch** |
| Entity transformer | ●●● | Variable-size sets, attribute-exact, relational reasoning (who targets whom). | **Entity branch** |
| LSTM / GRU core | ●●● | Cheap, robust memory for hidden-information tracking. | **Core** |
| Transformer over time (GTrXL etc.) | ●● | Better long-range memory, but less stable and costlier. | M6 ablation vs. LSTM |
| Frame stacking | ● | Can't remember the opponent's cards from 60 s ago. | Baseline only |

## B.5 Training-signal design

| Technique | Decision |
|---|---|
| Sparse terminal reward (win/loss/draw, crown margin) | **Ground truth.** All final evaluation is on this. |
| Potential-based shaping (tower-hp differential) | **Used early.** Potential-based shaping provably preserves the optimal policy (Ng, Harada & Russell 1999). Coefficient annealed to 0. |
| Non-potential shaping (e.g. "reward for playing cards") | **Avoided.** Classic source of reward hacking. |
| Curriculum (scenario stages) | **Used**, see roadmap M2–M4 |
| Auxiliary supervised tasks (opponent cards, resource, win prob.) | **Used.** Cheap, measurable. |

## B.6 Framework choice

| Option | Verdict |
|---|---|
| **Stable-Baselines3 + sb3-contrib** (`MaskablePPO`, `RecurrentPPO`) | **M2 baselines.** Fast, reliable, well tested. Cannot combine masking + recurrence + autoregressive heads + leagues in one model without heavy patching. |
| **Custom single-file PPO in PyTorch (CleanRL style)** | **Main agent from M3.** Full control over masking, autoregressive heads, privileged critic, aux losses and league sampling. Readable and testable. We validate it by reproducing an SB3 result on the same task before trusting it. |
| RLlib | Not chosen. Heavy, frequent API changes, hard to debug from a phone. |
| PettingZoo | **Used** as the two-player API (`ParallelEnv`). Gymnasium single-agent wrapper (opponent embedded) for SB3. |
| EnvPool / custom vectorisation | Only if profiling shows env stepping is the bottleneck. |

## B.7 Reward-hacking and simulator-exploit defences

1. Evaluate only on the sparse outcome. Shaped rewards are a training aid, never a metric.
2. Engine invariants are asserted in debug mode and fuzz-tested. Examples:
   hp ≤ max, resource ∈ [0, cap], no entity outside the arena, no damage
   without an attacker, conservation of the card cycle.
3. "Exploit detectors" on evaluation replays flag statistically weird
   behaviour: units idle for >N s, matches won with near-zero spending,
   repeated identical placements with >95 % win rate. Each flag is reviewed
   by watching rendered replays.
4. Mechanics changes bump `engine_version`. Old checkpoints are re-evaluated,
   never silently compared across versions.
5. Balance tests: in mirror matches between scripted bots, no single card or
   placement should dominate. A dominating card is usually a mechanics bug,
   and the agent *will* find it.
