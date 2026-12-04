// lib/model.ts — Salma Al-Haddad (Lead Quantitative Valuation Scientist)
// Model: radar-4 (Winsorised Empirical Bayes Comps + LOO Cross-Validation)
// Pure TypeScript (Node 22.18+ erasable types), zero external dependencies, 100% deterministic.

import { buildFarmPlan } from './farm.ts';
import type { FarmPlan } from './farm.ts';

export interface RawProtocol {
  id?: string | number;
  name: string;
  slug: string;
  symbol?: string | null;
  category?: string | null;
  chains?: string[];
  chain?: string | null;
  tvl?: number | null;
  mcap?: number | null;
  change_7d?: number | null;
  change_1d?: number | null;
  listedAt?: number | null;
  url?: string | null;
  description?: string | null;
  parentProtocol?: string | null;
  gecko_id?: string | null;
  cmcId?: string | null;
  watchlist?: boolean;
}

export interface SnapshotInput {
  snapshot_date?: string;
  generated_at?: string;
  watchlist?: string[];
  protocols?: RawProtocol[];
}

export interface FactorBreakdown {
  tvl_usd: number;
  base_multiple: number;
  category_multiple: number;
  category_peer_count: number;
  share_quality: 'High' | 'Medium' | 'Fallback';
  size_weight: number;
  growth_factor: number;
  growth_7d_pct: number | null;
  maturity_factor: number;
  maturity_days: number;
  breadth_factor: number;
  chain_count: number;
  formula_check_usd: number;
}

export interface PeerComparable {
  name: string;
  slug: string;
  symbol: string;
  tvl_usd: number;
  mcap_usd: number;
  mcap_to_tvl: number;
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  scope: 'watchlist' | 'early_find';
  tvl_usd: number;
  implied_value_usd: number;
  confidence_score: number;
  factors: FactorBreakdown;
  comparables: PeerComparable[];
  farm_plan: FarmPlan;
  url: string;
  description: string;
}

export interface LiveTokenRow {
  slug: string;
  name: string;
  symbol: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  mcap_to_tvl: number;
  change_7d_pct: number | null;
}

export interface CategoryStat {
  category: string;
  peer_count: number;
  raw_median_multiple: number;
  shrunk_multiple: number;
  quality: 'High' | 'Medium' | 'Fallback';
}

export interface BacktestSummary {
  sample_size: number;
  median_abs_pct_error: number;
  within_2x_pct: number;
  global_median_multiple: number;
}

export interface RadarBoard {
  model_id: string;
  model_name: string;
  snapshot_date: string;
  summary: {
    total_ranked: number;
    watchlist_count: number;
    early_find_count: number;
    live_comps_count: number;
    excluded_derivatives_count: number;
    total_pretoken_tvl_usd: number;
    total_implied_value_usd: number;
    global_median_multiple: number;
  };
  backtest: BacktestSummary;
  categories: CategoryStat[];
  rows: RadarRow[];
  live_tokens: LiveTokenRow[];
  methodology: {
    formula: string;
    shrinkage_k: number;
    notes: string[];
  };
}

const EXCLUDED_CATEGORIES = new Set(['cex', 'chain', 'bridge-wrapped', 'liquid staking wrapper']);
const WRAPPED_NAME_PATTERN = /\b(wrapped|bridged|staked\s+(btc|eth|sol|usdc|usdt)|wbtc|weth|cbeth|steth|wsteth)\b/i;

function clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); }
function round4(v: number): number { return Math.round(v * 10_000) / 10_000; }

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function winsorise(values: number[], lo = 0.03, hi = 2.5): number[] {
  return values.map((v) => clamp(v, lo, hi));
}

function hasLiveToken(p: RawProtocol): boolean {
  const sym = (p.symbol ?? '').trim();
  const validSymbol = sym !== '' && sym !== '-' && sym.toLowerCase() !== 'none' && sym.toLowerCase() !== 'n/a';
  const hasMcap = typeof p.mcap === 'number' && Number.isFinite(p.mcap) && p.mcap > 0;
  const hasGecko = typeof p.gecko_id === 'string' && p.gecko_id.trim() !== '';
  return hasMcap || (validSymbol && hasGecko);
}

function isExcludedDerivative(p: RawProtocol): boolean {
  const cat = (p.category ?? '').trim().toLowerCase();
  if (EXCLUDED_CATEGORIES.has(cat)) return true;
  if (WRAPPED_NAME_PATTERN.test(p.name)) return true;
  return false;
}

function computeSizeWeight(tvlUsd: number): number {
  if (tvlUsd <= 0) return 0.55;
  const logTvl = Math.log10(Math.max(10_000, tvlUsd));
  const raw = 0.55 + ((logTvl - 4) / (9.398 - 4)) * 0.45;
  return round4(clamp(raw, 0.55, 1.0));
}

function computeGrowthFactor(change7d: number | null | undefined): number {
  if (typeof change7d !== 'number' || !Number.isFinite(change7d)) return 0.97;
  const clampedPct = clamp(change7d, -50, 100);
  return round4(clamp(1 + (clampedPct / 100) * 0.45, 0.78, 1.35));
}

function computeMaturityFactor(listedAtSec: number | null | undefined, snapshotEpochSec: number): { days: number; factor: number } {
  let days = 365;
  if (typeof listedAtSec === 'number' && Number.isFinite(listedAtSec) && listedAtSec > 0) {
    days = Math.max(1, Math.round((snapshotEpochSec - listedAtSec) / 86_400));
  }
  let factor: number;
  if (days <= 365) factor = 0.7 + 0.3 * Math.sqrt(days / 365);
  else if (days <= 1095) factor = 1.0 - 0.12 * ((days - 365) / 730);
  else factor = Math.max(0.6, 0.88 - 0.08 * ((days - 1095) / 365));
  return { days, factor: round4(factor) };
}

function computeBreadthFactor(chainCount: number): number {
  const extra = Math.max(0, Math.min(8, chainCount - 1));
  return round4(1 + extra * 0.025);
}

export function parseSnapshot(rawText: string): { snapshotDate: string; watchlist: Set<string>; protocols: RawProtocol[] } {
  const parsed = JSON.parse(rawText) as SnapshotInput | RawProtocol[];
  if (Array.isArray(parsed)) {
    return { snapshotDate: '2026-12-04', watchlist: new Set<string>(), protocols: parsed };
  }
  const protocols = Array.isArray(parsed.protocols) ? parsed.protocols : [];
  const watchlist = new Set<string>(Array.isArray(parsed.watchlist) ? parsed.watchlist.map((s) => s.toLowerCase()) : []);
  for (const p of protocols) {
    if (p.watchlist && p.slug) watchlist.add(p.slug.toLowerCase());
  }
  const snapshotDate = (parsed.snapshot_date ?? parsed.generated_at ?? '2026-12-04').slice(0, 10);
  return { snapshotDate, watchlist, protocols };
}

export function buildRadar(rawText: string): RadarBoard {
  const { snapshotDate, watchlist, protocols } = parseSnapshot(rawText);
  const snapshotEpochSec = Math.floor(Date.parse(`${snapshotDate}T00:00:00Z`) / 1000) || 1796342400;
  const SHRINKAGE_K = 4;

  const liveTokens: LiveTokenRow[] = [];
  const candidates: RawProtocol[] = [];
  let excludedCount = 0;

  for (const p of protocols) {
    const tvl = typeof p.tvl === 'number' && Number.isFinite(p.tvl) ? p.tvl : 0;
    const category = (p.category ?? 'Other').trim() || 'Other';
    const chains = Array.isArray(p.chains) && p.chains.length > 0
      ? [...new Set(p.chains.filter(Boolean))].sort()
      : p.chain ? [p.chain] : ['Ethereum'];

    if (hasLiveToken(p)) {
      const mcap = typeof p.mcap === 'number' && Number.isFinite(p.mcap) ? p.mcap : 0;
      if (tvl >= 5_000_000 && mcap > 0) {
        liveTokens.push({
          slug: p.slug, name: p.name, symbol: (p.symbol ?? '').trim() || p.slug.toUpperCase(),
          category, chains, tvl_usd: Math.round(tvl), mcap_usd: Math.round(mcap),
          mcap_to_tvl: round4(mcap / tvl),
          change_7d_pct: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? Math.round(p.change_7d * 100) / 100 : null,
        });
      }
      continue;
    }

    const isWatch = watchlist.has(p.slug.toLowerCase()) || Boolean(p.watchlist);
    if (!isWatch && isExcludedDerivative(p)) { excludedCount++; continue; }
    if (!isWatch && tvl < 500_000) { excludedCount++; continue; }
    candidates.push({ ...p, category, chains, tvl });
  }

  liveTokens.sort((a, b) => b.mcap_usd - a.mcap_usd || a.slug.localeCompare(b.slug));

  const globalRatios = winsorise(liveTokens.map((t) => t.mcap_to_tvl));
  const globalMedian = round4(globalRatios.length > 0 ? clamp(median(globalRatios), 0.1, 0.85) : 0.22);

  const byCategory = new Map<string, LiveTokenRow[]>();
  for (const t of liveTokens) {
    const arr = byCategory.get(t.category) ?? [];
    arr.push(t);
    byCategory.set(t.category, arr);
  }

  const categoryStatsMap = new Map<string, CategoryStat>();
  for (const [category, peers] of byCategory.entries()) {
    const ratios = winsorise(peers.map((p) => p.mcap_to_tvl));
    const rawMed = round4(median(ratios));
    const n = peers.length;
    const shrunk = round4((n * rawMed + SHRINKAGE_K * globalMedian) / (n + SHRINKAGE_K));
    const quality: 'High' | 'Medium' | 'Fallback' = n >= 5 ? 'High' : n >= 2 ? 'Medium' : 'Fallback';
    categoryStatsMap.set(category, { category, peer_count: n, raw_median_multiple: rawMed, shrunk_multiple: shrunk, quality });
  }

  const absPctErrors: number[] = [];
  let within2x = 0;
  for (const target of liveTokens) {
    const peersInCat = (byCategory.get(target.category) ?? []).filter((p) => p.slug !== target.slug);
    const otherGlobal = liveTokens.filter((p) => p.slug !== target.slug);
    const looGlobal = otherGlobal.length > 0 ? clamp(median(winsorise(otherGlobal.map((p) => p.mcap_to_tvl))), 0.1, 0.85) : globalMedian;
    const n = peersInCat.length;
    const catMed = n > 0 ? median(winsorise(peersInCat.map((p) => p.mcap_to_tvl))) : looGlobal;
    const mult = (n * catMed + SHRINKAGE_K * looGlobal) / (n + SHRINKAGE_K);
    const pred = target.tvl_usd * mult * computeSizeWeight(target.tvl_usd) * computeGrowthFactor(target.change_7d_pct) * computeBreadthFactor(target.chains.length);
    absPctErrors.push(Math.abs(pred - target.mcap_usd) / target.mcap_usd);
    const ratio = pred / target.mcap_usd;
    if (ratio >= 0.5 && ratio <= 2.0) within2x++;
  }

  const backtest: BacktestSummary = {
    sample_size: liveTokens.length,
    median_abs_pct_error: absPctErrors.length > 0 ? Math.round(median(absPctErrors) * 1000) / 10 : 0,
    within_2x_pct: liveTokens.length > 0 ? Math.round((within2x / liveTokens.length) * 1000) / 10 : 0,
    global_median_multiple: globalMedian,
  };

  const scoredRows: RadarRow[] = candidates.map((p) => {
    const tvl = Math.max(0, Math.round(p.tvl ?? 0));
    const category = p.category ?? 'Other';
    const chains = p.chains ?? ['Ethereum'];
    const catStat = categoryStatsMap.get(category);
    const categoryMultiple = catStat ? catStat.shrunk_multiple : globalMedian;
    const peerCount = catStat ? catStat.peer_count : 0;
    const shareQuality = catStat ? catStat.quality : 'Fallback';
    const sizeW = computeSizeWeight(tvl);
    const growthF = computeGrowthFactor(p.change_7d);
    const { days: maturityDays, factor: maturityF } = computeMaturityFactor(p.listedAt, snapshotEpochSec);
    const breadthF = computeBreadthFactor(chains.length);
    const implied = Math.round(tvl * categoryMultiple * sizeW * growthF * maturityF * breadthF);

    const peerPts = Math.min(40, peerCount * 8);
    const tvlPts = tvl >= 100_000_000 ? 30 : tvl >= 25_000_000 ? 22 : tvl >= 5_000_000 ? 15 : 8;
    const dataPts = (typeof p.change_7d === 'number' ? 15 : 5) + (typeof p.listedAt === 'number' ? 15 : 5);
    const confidence = Math.min(100, peerPts + tvlPts + dataPts);

    const peers = (byCategory.get(category) ?? [])
      .slice()
      .sort((a, b) => Math.abs(a.tvl_usd - tvl) - Math.abs(b.tvl_usd - tvl) || a.slug.localeCompare(b.slug))
      .slice(0, 4)
      .map((peer) => ({ name: peer.name, slug: peer.slug, symbol: peer.symbol, tvl_usd: peer.tvl_usd, mcap_usd: peer.mcap_usd, mcap_to_tvl: peer.mcap_to_tvl }));

    const scope: 'watchlist' | 'early_find' =
      watchlist.has(p.slug.toLowerCase()) || Boolean(p.watchlist) || tvl >= 50_000_000 ? 'watchlist' : 'early_find';

    return {
      rank: 0, slug: p.slug, name: p.name, category, chains, scope, tvl_usd: tvl, implied_value_usd: implied, confidence_score: confidence,
      factors: {
        tvl_usd: tvl, base_multiple: globalMedian, category_multiple: categoryMultiple, category_peer_count: peerCount, share_quality: shareQuality,
        size_weight: sizeW, growth_factor: growthF,
        growth_7d_pct: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? Math.round(p.change_7d * 100) / 100 : null,
        maturity_factor: maturityF, maturity_days: maturityDays, breadth_factor: breadthF, chain_count: chains.length, formula_check_usd: implied,
      },
      comparables: peers,
      farm_plan: buildFarmPlan({ name: p.name, category, chains, tvl_usd: tvl, implied_value_usd: implied, maturity_days: maturityDays }),
      url: p.url ?? '', description: p.description ?? '',
    };
  });

  scoredRows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  scoredRows.forEach((row, idx) => { row.rank = idx + 1; });

  const categories = [...categoryStatsMap.values()].sort((a, b) => b.peer_count - a.peer_count || a.category.localeCompare(b.category));
  const watchlistCount = scoredRows.filter((r) => r.scope === 'watchlist').length;

  return {
    model_id: 'radar-4-eb',
    model_name: 'Rasad Quant radar-4 (Winsorised Empirical Bayes Comps)',
    snapshot_date: snapshotDate,
    summary: {
      total_ranked: scoredRows.length,
      watchlist_count: watchlistCount,
      early_find_count: scoredRows.length - watchlistCount,
      live_comps_count: liveTokens.length,
      excluded_derivatives_count: excludedCount,
      total_pretoken_tvl_usd: scoredRows.reduce((s, r) => s + r.tvl_usd, 0),
      total_implied_value_usd: scoredRows.reduce((s, r) => s + r.implied_value_usd, 0),
      global_median_multiple: globalMedian,
    },
    backtest,
    categories,
    rows: scoredRows,
    live_tokens: liveTokens,
    methodology: {
      formula: 'implied_usd = round(TVL × category_multiple × size_weight × growth_factor × maturity_factor × breadth_factor)',
      shrinkage_k: SHRINKAGE_K,
      notes: [
        'All multiples are calibrated directly from live-token protocols inside the same snapshot (no hardcoded category tables).',
        'Category multiples are winsorised to [0.03, 2.50] and shrunk via Empirical Bayes n/(n+4) toward the global market median.',
        'No protocol name is special-cased anywhere; every pre-token protocol passes through the exact same scoring function.',
        'Implied values are quantitative estimates, never a prediction that a token will launch and never financial advice.',
      ],
    },
  };
}

export function boardIssue(board: RadarBoard): string | null {
  if (!Array.isArray(board.rows) || board.rows.length === 0) return 'Board produced zero ranked rows.';
  for (let i = 0; i < board.rows.length; i++) {
    const r = board.rows[i];
    if (!Number.isFinite(r.implied_value_usd) || r.implied_value_usd < 0) return `Invalid implied_value_usd on ${r.slug}`;
    if (i > 0 && r.implied_value_usd > board.rows[i - 1].implied_value_usd) return `Board is not deterministically sorted at rank ${r.rank}`;
    if (!r.farm_plan || r.farm_plan.steps.length < 6) return `Incomplete farm plan on ${r.slug}`;
  }
  return null;
}

export function dataScript(board: RadarBoard): string {
  return `window.RADAR_DATA = ${JSON.stringify(board)};\n`;
}
