# 00 — Scope, Compliance and Honest Constraints

Read this first. It sets the boundaries every later design decision follows.

## 1. What this project is

A research project that builds a **self-learning agent for real-time, two-lane,
card-deployment strategy games** (the genre Clash Royale belongs to), developed
and validated inside **our own original simulator**, with:

- a perception research track that analyses **recorded** gameplay footage, and
- an Android app that runs **our own game** with the agent playing in it.

## 2. What this project is not

| Not in scope | Why |
|---|---|
| A bot that plays the official Clash Royale client | Supercell's Terms of Service prohibit bots, automation and unauthorised third-party software that interacts with their games. No authorised testing environment for the official game is publicly offered. Re-check the current ToS yourself; if Supercell ever grants written permission, this decision can be revisited. |
| Memory reading, packet inspection, client modification, anti-cheat evasion | Prohibited by the ToS and by the project brief. |
| Using Android Accessibility / ADB `input tap` to drive a third-party game | Technically possible, but it is automation of a game that forbids it. Google Play also restricts AccessibilityService to genuine accessibility use. |
| A clone of Clash Royale | The simulator uses the genre's *mechanics* (lanes, towers, a regenerating resource, card cycle), but **original card names, stats, art and arena layout**. Supercell's card data and assets are not copied into the engine. This is also better science: we don't have verified official parameters, so a clone would only *pretend* to be accurate. |

## 3. Consequences you should know up front

1. **Sim-to-real gap.** An agent trained in an original simulator will **not**
   play the official game well without further work, because card stats,
   timings and interactions differ. The perception track can measure how well we
   *understand* real footage. Neither track can produce a validated
   real-game player under these constraints. We will not claim otherwise.
2. **"Highest possible level"** is defined and measured **inside our
   simulator**: win rate and Elo against a diverse, held-out opponent
   population, generalisation to unseen decks, and robustness. See
   `03-roadmap-and-costs.md` for the benchmarks.
3. **Real-game footage** (your own screen recordings) can be used privately
   for perception research. Do **not** commit game screenshots, sprites or
   datasets to a public repository. Keep them in private storage (e.g. a
   private Hugging Face dataset or Google Drive).
4. **Naming.** "Clash" is part of Supercell trademarks. That is fine for a
   private repo. If you ever publish, rename the project (e.g. "LaneMind").

## 4. Parameter provenance (verified vs. approximate vs. unknown)

Every numeric game parameter in `configs/` carries a `provenance` tag:

| Tag | Meaning |
|---|---|
| `design` | Our own original design value. "True" by definition, because it *is* our game. |
| `measured` | Measured from our own simulator or our own recorded footage, with method and sample size noted. |
| `approximation` | Chosen to approximate a genre behaviour; known to be imprecise. |
| `unknown` | Placeholder that must not be relied on. Tests fail if an `unknown` parameter is used in an evaluation config. |

The perception system uses the same idea at runtime. Every perceived field is
`observed`, `inferred` or `stale`, with a confidence value.
