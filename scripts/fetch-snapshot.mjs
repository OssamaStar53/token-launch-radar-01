// scripts/fetch-snapshot.mjs — Tariq Al-Mansouri (Principal Systems Architect)
// Zero-dependency fetcher to build a fresh DefiLlama snapshot locally (no API key required).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const outArgIndex = process.argv.indexOf('--out');
const outPath = outArgIndex >= 0 && process.argv[outArgIndex + 1] ? process.argv[outArgIndex + 1] : 'input/live-snapshot.json';

async function run() {
  const res = await fetch('https://api.llama.fi/protocols', { headers: { 'user-agent': 'rasad-quant-token-radar/1.0' } });
  if (!res.ok) throw new Error(`DefiLlama API returned HTTP ${res.status}`);
  const protocols = await res.json();
  const snapshot = {
    snapshot_date: new Date().toISOString().slice(0, 10),
    source: 'https://api.llama.fi/protocols',
    protocols: protocols.map((p) => ({
      name: p.name, slug: p.slug, symbol: p.symbol ?? null, category: p.category ?? 'Other',
      chains: Array.isArray(p.chains) ? p.chains : p.chain ? [p.chain] : [],
      tvl: typeof p.tvl === 'number' ? p.tvl : 0, mcap: typeof p.mcap === 'number' ? p.mcap : null,
      change_7d: typeof p.change_7d === 'number' ? p.change_7d : null,
      listedAt: typeof p.listedAt === 'number' ? p.listedAt : null,
      gecko_id: p.gecko_id ?? null, url: p.url ?? '', description: p.description ?? '',
    })),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  console.log(`Saved ${snapshot.protocols.length} protocols to ${outPath}`);
}

run().catch((err) => { console.error(err); process.exit(1); });
