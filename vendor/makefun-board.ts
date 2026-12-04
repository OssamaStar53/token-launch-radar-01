// vendor/makefun-board.ts — Tariq Al-Mansouri (Principal Systems Architect)
// Kit-compatible dossier builder for make.fun token-radar-01.

import type { RadarBoard } from '../lib/model.ts';

export interface DossierInput {
  board: RadarBoard;
  screenshots: string[];
  dashboardPath: string;
  boardPath: string;
  maxTextBytes?: number;
}

export interface DossierOutput {
  schema: string;
  bounty: string;
  model_id: string;
  model_name: string;
  snapshot_date: string;
  dashboard: string;
  board: string;
  screenshots: string[];
  summary: RadarBoard['summary'];
  backtest: RadarBoard['backtest'];
  top_rows: Array<{
    rank: number;
    slug: string;
    name: string;
    category: string;
    scope: string;
    tvl_usd: number;
    implied_value_usd: number;
    confidence_score: number;
    recommended_chain: string;
    total_gas_usd: number;
    total_capital_usd: number;
    total_hold_days: number;
  }>;
  methodology: RadarBoard['methodology'];
}

export function buildDossier(input: DossierInput): DossierOutput {
  const maxBytes = input.maxTextBytes ?? 65_536;
  const makePayload = (topN: number): DossierOutput => ({
    schema: 'makefun.token-radar.dossier.v1',
    bounty: 'token-radar-01',
    model_id: input.board.model_id,
    model_name: input.board.model_name,
    snapshot_date: input.board.snapshot_date,
    dashboard: input.dashboardPath,
    board: input.boardPath,
    screenshots: input.screenshots,
    summary: input.board.summary,
    backtest: input.board.backtest,
    top_rows: input.board.rows.slice(0, topN).map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      scope: r.scope,
      tvl_usd: r.tvl_usd,
      implied_value_usd: r.implied_value_usd,
      confidence_score: r.confidence_score,
      recommended_chain: r.farm_plan.recommended_chain,
      total_gas_usd: r.farm_plan.total_gas_usd,
      total_capital_usd: r.farm_plan.total_capital_usd,
      total_hold_days: r.farm_plan.total_hold_days,
    })),
    methodology: input.board.methodology,
  });

  let topN = Math.min(50, input.board.rows.length);
  let payload = makePayload(topN);
  while (topN > 5 && Buffer.byteLength(JSON.stringify(payload, null, 2), 'utf8') > maxBytes) {
    topN = Math.max(5, Math.floor(topN * 0.75));
    payload = makePayload(topN);
  }
  return payload;
}
