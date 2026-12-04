// main.ts — Tariq Al-Mansouri (Principal Systems Architect)
// Deterministic entrypoint for make.fun/bounty/token-radar-01 (Node 22.18+, stdlib only).
// Usage: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/sample-snapshot.json

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (withEquals) return withEquals.slice(name.length + 3);
  return fallback;
}

function resolveSnapshotPath(inputArg: string): string {
  if (!existsSync(inputArg)) {
    throw new Error(`Input path not found: ${inputArg}`);
  }
  const st = statSync(inputArg);
  if (st.isDirectory()) {
    const candidate = join(inputArg, 'snapshot.json');
    if (existsSync(candidate)) return candidate;
    throw new Error(`No snapshot.json found inside directory: ${inputArg}`);
  }
  return inputArg;
}

function copyDirFlat(srcDir: string, dstDir: string): string[] {
  mkdirSync(dstDir, { recursive: true });
  if (!existsSync(srcDir)) return [];
  const entries = readdirSync(srcDir).sort();
  const copied: string[] = [];
  for (const name of entries) {
    const srcPath = join(srcDir, name);
    if (!statSync(srcPath).isFile()) continue;
    copyFileSync(srcPath, join(dstDir, name));
    copied.push(name);
  }
  return copied;
}

function copyValidatedScreenshots(srcDir: string, dstDir: string): string[] {
  mkdirSync(dstDir, { recursive: true });
  if (!existsSync(srcDir)) return [];
  const files = readdirSync(srcDir)
    .filter((f) => IMAGE_NAME.test(f) && /\.(png|jpg|jpeg|webp)$/i.test(f))
    .sort()
    .slice(0, SCREENSHOT_CAPS.max);

  const valid: string[] = [];
  for (const name of files) {
    const srcPath = join(srcDir, name);
    const st = statSync(srcPath);
    if (!st.isFile() || st.size === 0 || st.size > SCREENSHOT_CAPS.max_bytes) continue;
    copyFileSync(srcPath, join(dstDir, name));
    valid.push(`screenshots/${name}`);
  }
  return valid;
}

function main(): void {
  const inputArg = arg('input', '/input/snapshot.json');
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || arg('output', '/output');
  const snapshotPath = resolveSnapshotPath(inputArg);

  const rawText = readFileSync(snapshotPath, 'utf8');
  const board = buildRadar(rawText);
  const issue = boardIssue(board);
  if (issue) {
    throw new Error(`Board validation failed: ${issue}`);
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify(board, null, 2)}\n`, 'utf8');
  writeFileSync(join(outDir, 'data.js'), dataScript(board), 'utf8');

  copyDirFlat(join(here, 'dashboard'), join(outDir, 'dashboard'));
  const screenshots = copyValidatedScreenshots(
    join(here, 'screenshots'),
    join(outDir, 'screenshots')
  );

  const dossier = buildDossier({
    board,
    screenshots,
    dashboardPath: 'dashboard/index.html',
    boardPath: 'board.json',
    maxTextBytes: TEXT_MAX_BYTES,
  });
  const dossierJson = `${JSON.stringify(dossier, null, 2)}\n`;
  if (Buffer.byteLength(dossierJson, 'utf8') > TEXT_MAX_BYTES) {
    throw new Error(`dossier.json exceeds ${TEXT_MAX_BYTES} bytes cap`);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossierJson, 'utf8');

  console.log(
    `[token-radar] Ranked ${board.summary.total_ranked} pre-token protocols ` +
      `(${board.summary.watchlist_count} watchlist, ${board.summary.early_find_count} early finds) ` +
      `using ${board.summary.live_comps_count} live comps -> ${outDir}`
  );
}

main();
