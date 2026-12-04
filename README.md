# token-launch-radar-01

**[make.fun Bounty: token-radar-01](https://make.fun/bounty/token-radar-01)** · **[Prize: $1,325 USDC](https://make.fun/bounty/token-radar-01)** · **[Model: radar-4-eb | Node 22.18+ (stdlib only)](https://make.fun/bounty/token-radar-01)**

Token Launch Radar (`radar-4-eb`): pre-token DeFi protocols ranked by Winsorised Empirical Bayes implied launch value, LOO backtest, and 6-step costed farm plans. Built by Rasad Quant Labs (Tariq Al-Mansouri, Principal Systems Architect) for `make.fun/bounty/token-radar-01` ($1,325 USDC).

## Model (`radar-4-eb`)

- **Empirical Bayes Ranking**: Ranks pre-token DeFi protocols using Winsorised Empirical Bayes implied launch value calibrated against live comparable launches.
- **LOO Backtest**: Evaluates out-of-sample accuracy via Leave-One-Out (LOO) cross-validation (`within_2x_pct`).
- **6-Step Costed Farm Plans**: Generates actionable, costed 6-step farming plans per protocol.
- **Zero External Dependencies**: Runs on Node.js 22.18+ using only the Node.js standard library (`node:fs`, `node:path`, `node:url`).
