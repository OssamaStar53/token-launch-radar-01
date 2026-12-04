// lib/farm.ts — Karim Benali (DeFi Strategist & Farm Architect)
// Deterministic, category- and chain-aware 6-step costed farm plan generator.

export interface FarmStep {
  step: number;
  title: string;
  action: string;
  chain: string;
  capital_usd: number;
  gas_usd: number;
  hold_days: number;
  risk_note: string;
}

export interface FarmPlan {
  recommended_chain: string;
  total_capital_usd: number;
  total_gas_usd: number;
  total_hold_days: number;
  estimated_cost_ratio_bps: number;
  risk_tier: 'Low' | 'Moderate' | 'Elevated';
  steps: FarmStep[];
  disclaimer: string;
}

export interface FarmInput {
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  implied_value_usd: number;
  maturity_days: number;
}

const CHAIN_GAS_USD: Record<string, number> = {
  Solana: 0.02, Base: 0.08, Arbitrum: 0.12, Optimism: 0.1, Polygon: 0.05,
  Avalanche: 0.15, BSC: 0.12, Sui: 0.03, Aptos: 0.03, Starknet: 0.12,
  zkSync: 0.15, Linea: 0.18, Scroll: 0.18, Blast: 0.14, Mantle: 0.06,
  Mode: 0.08, Sonic: 0.04, Berachain: 0.08, Hyperliquid: 0.05, Ethereum: 4.5, Bitcoin: 3.5,
};

function pickLowestGasChain(chains: string[]): { chain: string; gasPerTx: number } {
  if (!chains || chains.length === 0) return { chain: 'Ethereum', gasPerTx: CHAIN_GAS_USD.Ethereum };
  let bestChain = chains[0];
  let bestGas = CHAIN_GAS_USD[bestChain] ?? 0.5;
  for (let i = 1; i < chains.length; i++) {
    const c = chains[i];
    const g = CHAIN_GAS_USD[c] ?? 0.5;
    if (g < bestGas || (g === bestGas && c < bestChain)) { bestChain = c; bestGas = g; }
  }
  return { chain: bestChain, gasPerTx: bestGas };
}

function round2(n: number): number { return Math.round(n * 100) / 100; }

function suggestedTicketUsd(tvlUsd: number): number {
  if (tvlUsd >= 500_000_000) return 1000;
  if (tvlUsd >= 100_000_000) return 500;
  if (tvlUsd >= 25_000_000) return 300;
  return 150;
}

function categoryBlueprint(category: string): {
  coreAction: string; secondaryAction: string; retentionAction: string;
  riskTier: 'Low' | 'Moderate' | 'Elevated'; coreRisk: string;
} {
  const cat = category.toLowerCase();
  if (cat.includes('dex') || cat.includes('swap') || cat.includes('amm')) {
    return {
      coreAction: 'Execute 3 organic spot swaps across major liquid pairs and seed a tight-range LP position.',
      secondaryAction: 'Rebalance LP once after 7 days and route a small cross-pair swap during active volume hours.',
      retentionAction: 'Maintain active LP liquidity across at least 3 distinct calendar weeks to avoid Sybil filters.',
      riskTier: 'Moderate',
      coreRisk: 'Impermanent loss on volatile pairs and smart-contract pool risk.',
    };
  }
  if (cat.includes('lend') || cat.includes('cdp') || cat.includes('borrow')) {
    return {
      coreAction: 'Supply blue-chip collateral (USDC/ETH) into the primary money market.',
      secondaryAction: 'Borrow a conservative 25-35% LTV position and repay after 10 days to log full borrow lifecycle.',
      retentionAction: 'Keep net supplied balance above minimum dust threshold across 2 monthly snapshot windows.',
      riskTier: 'Moderate',
      coreRisk: 'Liquidation risk if collateral drops sharply; keep health factor > 2.0.',
    };
  }
  if (cat.includes('bridge') || cat.includes('cross chain')) {
    return {
      coreAction: 'Bridge native gas or stablecoins across two supported routes in distinct transactions.',
      secondaryAction: 'Complete a return bridge hop 5-7 days later using a different destination chain.',
      retentionAction: 'Maintain at least 4 total bridge transactions spread across 4 separate weeks.',
      riskTier: 'Elevated',
      coreRisk: 'Cross-chain messaging/bridge smart-contract risk and slippage during congestion.',
    };
  }
  if (cat.includes('restak') || cat.includes('staking') || cat.includes('yield')) {
    return {
      coreAction: 'Deposit liquid staking or stablecoin assets into the core vault or restaking pool.',
      secondaryAction: 'Delegate or opt into an active operator/strategy to accrue protocol points or loyalty multipliers.',
      retentionAction: 'Hold the receipt token in wallet (or whitelisted DeFi integration) for a full 30-day cycle.',
      riskTier: 'Moderate',
      coreRisk: 'Withdrawal queue delays, slashing risk (if restaking), and smart-contract risk.',
    };
  }
  if (cat.includes('deriv') || cat.includes('perp') || cat.includes('option')) {
    return {
      coreAction: 'Deposit margin collateral and open a low-leverage (1x-2x) delta-managed position.',
      secondaryAction: 'Generate steady maker/taker volume across 4-6 trades over two weeks without wash-trading patterns.',
      retentionAction: 'Keep modest margin collateral parked in the vault or LP pool between trading sessions.',
      riskTier: 'Elevated',
      coreRisk: 'Funding rate bleed, liquidation risk, and oracle/perpetual engine risk.',
    };
  }
  return {
    coreAction: 'Interact with the primary protocol vault or smart contract using a non-dust deposit.',
    secondaryAction: 'Perform a second distinct on-chain feature interaction (claim, compound, or governance/points check-in).',
    retentionAction: 'Keep an active on-chain footprint across at least 3 separate weeks before withdrawing.',
    riskTier: 'Moderate',
    coreRisk: 'Smart-contract vulnerability and unannounced eligibility criteria changes.',
  };
}

export function buildFarmPlan(input: FarmInput): FarmPlan {
  const { chain, gasPerTx } = pickLowestGasChain(input.chains);
  const ticket = suggestedTicketUsd(input.tvl_usd);
  const bp = categoryBlueprint(input.category);

  const steps: FarmStep[] = [
    { step: 1, title: 'Wallet & Network Setup', action: `Prepare a clean, aged wallet on ${chain} funded with gas and $${ticket} in liquid assets (USDC/ETH).`, chain, capital_usd: ticket, gas_usd: round2(gasPerTx * 1.5), hold_days: 1, risk_note: 'Verify official domain and contract addresses before signing any approval.' },
    { step: 2, title: 'Primary Protocol Interaction', action: `${bp.coreAction} (Protocol: ${input.name}).`, chain, capital_usd: ticket, gas_usd: round2(gasPerTx * 3), hold_days: 7, risk_note: bp.coreRisk },
    { step: 3, title: 'Secondary Feature Depth', action: bp.secondaryAction, chain, capital_usd: 0, gas_usd: round2(gasPerTx * 2.5), hold_days: 10, risk_note: 'Avoid repetitive identical-size transactions that trigger anti-Sybil heuristics.' },
    { step: 4, title: 'Multi-Week Consistency', action: bp.retentionAction, chain, capital_usd: 0, gas_usd: round2(gasPerTx * 2), hold_days: 14, risk_note: 'Snapshots often weight time-weighted balance rather than single-day spikes.' },
    { step: 5, title: 'Governance & Social Verification', action: 'Verify points/XP dashboard, revoke excess ERC-20 allowances, and record tx hashes for tax/audit tracking.', chain, capital_usd: 0, gas_usd: round2(gasPerTx * 1), hold_days: 2, risk_note: 'Never sign blind off-chain Permit2 messages from unofficial links.' },
    { step: 6, title: 'Costed Economics & Exit Review', action: `Net estimated gas ($${round2(gasPerTx * 12)}) and 34-day capital lock ($${ticket}) against $${Math.round(input.implied_value_usd).toLocaleString('en-US')} implied valuation; exit or roll position if TVL drops >35%.`, chain, capital_usd: 0, gas_usd: round2(gasPerTx * 2), hold_days: 1, risk_note: 'A token launch is never guaranteed; capital placed in third-party protocols can be lost entirely.' },
  ];

  const totalGas = round2(steps.reduce((acc, s) => acc + s.gas_usd, 0));
  const totalHoldDays = steps.reduce((acc, s) => acc + s.hold_days, 0);
  const costRatioBps = ticket > 0 ? Math.round((totalGas / ticket) * 10_000) : 0;

  return {
    recommended_chain: chain,
    total_capital_usd: ticket,
    total_gas_usd: totalGas,
    total_hold_days: totalHoldDays,
    estimated_cost_ratio_bps: costRatioBps,
    risk_tier: bp.riskTier,
    steps,
    disclaimer: 'Implied values are model estimates derived solely from the input snapshot, not launch predictions or financial advice.',
  };
}
