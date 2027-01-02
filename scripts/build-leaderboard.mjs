// scripts/build-leaderboard.mjs
// SPDX-License-Identifier: MIT
// Deterministically aggregates validated runs/**/*.json into
// dist/leaderboard-v1.json and dist/SHA256SUMS using outlier-resistant medians.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSuitesRegistry, validateAllRuns } from './validate-runs.mjs';

function deepSort(value) {
  if (Array.isArray(value)) return value.map(deepSort);
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = deepSort(value[key]);
    return out;
  }
  return value;
}

function median(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return 0;
  const mid = Math.floor(clean.length / 2);
  const raw = clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  return Math.round(raw * 10000) / 10000;
}

function medianDefined(runs, field) {
  const vals = runs
    .map((x) => x.summary?.[field])
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  return vals.length > 0 ? median(vals) : undefined;
}

const POWER_METRICS = [
  ['median_wall_w', 'median_wall_w'],
  ['median_active_wall_w', 'active_wall_w'],
  ['median_wall_wh', 'wall_wh'],
  ['median_active_wall_wh', 'active_wall_wh'],
  ['median_cluster_wall_wh', 'cluster_wall_wh'],
  ['median_cluster_active_wall_w', 'cluster_active_wall_w'],
  ['median_joules_per_token', 'joules_per_token'],
];

export const REFERENCE_COST_PER_KWH_USD = 0.16;

export function compileLeaderboard(rootDir, versionOverride) {
  const suitesRegistry = loadSuitesRegistry(rootDir);
  const results = validateAllRuns(rootDir);
  const failed = results.filter((r) => r.errors.length > 0);
  if (failed.length > 0) {
    const lines = failed.flatMap((r) => [`FAIL ${r.rel}`, ...r.errors.map((e) => `  - ${e}`)]);
    throw new Error(`Validation failed before leaderboard build:\n${lines.join('\n')}`);
  }

  let latestDate = '2026-01-01';
  const groups = new Map();

  for (const r of results) {
    const run = r.parsed;
    if (run.measured_date > latestDate) latestDate = run.measured_date;
    const execMode = run.kind === 'cloud' ? '' : (run.execution_mode || 'gpu');
    const effFacet = run.facet || suitesRegistry[run.suite_version]?.facet || '';
    const keyParts = [
      run.suite_version,
      run.kind,
      run.model_id,
      run.quantization,
      run.hardware_bracket || 'cloud',
      run.posture,
      run.escalate_model_id || '',
    ];
    if (execMode && execMode !== 'gpu') keyParts.push(execMode);
    if (execMode === 'sharded') {
      if (Number.isInteger(run.shard_node_count)) keyParts.push(`nodes:${run.shard_node_count}`);
      if (typeof run.rpc_cache_warm === 'boolean') keyParts.push(`cache:${run.rpc_cache_warm ? 'warm' : 'cold'}`);
    }
    if (effFacet) keyParts.push(effFacet);
    const key = keyParts.join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(run);
  }

  const entries = [];
  for (const [groupKey, runs] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const rep = runs[0];
    const resolvedFacet = rep.facet || suitesRegistry[rep.suite_version]?.facet || null;
    const verifiedCount = runs.filter((x) => x.verified_maintainer).length;
    const communityCount = runs.length - verifiedCount;
    const passRates = runs.map((x) => {
      const tot = x.summary.routine_total + x.summary.hard_total;
      return tot > 0 ? Math.round(((x.summary.routine_passed + x.summary.hard_passed) / tot) * 10000) / 100 : 0;
    });
    const dates = runs.map((x) => x.measured_date).sort();

    const entry = {
      group_key: groupKey,
      suite_version: rep.suite_version,
      kind: rep.kind,
      model_id: rep.model_id,
      family: rep.family || null,
      ...(resolvedFacet ? { facet: resolvedFacet } : {}),
      provider: rep.provider || (rep.kind === 'local' ? 'local' : null),
      escalate_model_id: rep.escalate_model_id || null,
      quantization: rep.quantization,
      hardware_bracket: rep.hardware_bracket || 'cloud',
      execution_mode: rep.kind === 'cloud' ? null : (rep.execution_mode || 'gpu'),
      ...(Number.isInteger(rep.shard_node_count) ? { shard_node_count: rep.shard_node_count } : {}),
      ...(typeof rep.interconnect_mbps === 'number'
        ? { median_interconnect_mbps: median(runs.map((x) => x.interconnect_mbps)) }
        : {}),
      ...(rep.interconnect_kind ? { interconnect_kind: rep.interconnect_kind } : {}),
      ...(typeof rep.rpc_cache_warm === 'boolean' ? { rpc_cache_warm: rep.rpc_cache_warm } : {}),
      storage_tier: rep.storage_tier || null,
      runtime: rep.runtime || null,
      backend: rep.backend || (rep.kind === 'cloud' ? 'cloud' : null),
      posture: rep.posture,
      thinking_model: rep.thinking_model,
      sample_count: runs.length,
      verified_maintainer_runs: verifiedCount,
      community_runs: communityCount,
      latest_measured_date: dates[dates.length - 1],
      median_pass_pct: median(passRates),
      min_pass_pct: Math.min(...passRates),
      max_pass_pct: Math.max(...passRates),
      median_routine_passed: median(runs.map((x) => x.summary.routine_passed)),
      routine_total: rep.summary.routine_total,
      median_hard_passed: median(runs.map((x) => x.summary.hard_passed)),
      hard_total: rep.summary.hard_total,
      median_ttft_ms: median(runs.map((x) => x.summary.median_ttft_ms)),
      median_eff_tok_per_sec: median(runs.map((x) => x.summary.median_eff_tok_per_sec)),
      median_overall_tok_per_sec: median(runs.map((x) => x.summary.median_overall_tok_per_sec)),
      median_cost_usd: median(runs.map((x) => x.summary.total_cost_usd)),
    };
    for (const [outKey, srcKey] of POWER_METRICS) {
      const m = medianDefined(runs, srcKey);
      if (m !== undefined) entry[outKey] = m;
    }
    const refWh = entry.median_cluster_wall_wh ?? entry.median_active_wall_wh ?? entry.median_wall_wh;
    if (typeof refWh === 'number' && Number.isFinite(refWh) && refWh >= 0) {
      entry.est_electricity_cost_usd = Math.round((refWh / 1000) * REFERENCE_COST_PER_KWH_USD * 1e6) / 1e6;
    }
    entries.push(deepSort(entry));
  }

  const bundleVersion = versionOverride || latestDate.replace(/-/g, '.');
  const bundle = {
    schema_version: 1,
    bundle_version: bundleVersion,
    generated_from: 'TunedChaos/locaility-benchmarks',
    reference_cost_per_kwh_usd: REFERENCE_COST_PER_KWH_USD,
    run_count: results.length,
    group_count: entries.length,
    entries,
  };
  const jsonText = `${JSON.stringify(bundle, null, 2)}\n`;
  const sha256 = crypto.createHash('sha256').update(jsonText, 'utf8').digest('hex');
  const checksumsText = `${sha256}  leaderboard-v1.json\n`;
  return { bundle, jsonText, sha256, checksumsText };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const versionIdx = args.indexOf('--version');
  const versionOverride = versionIdx >= 0 ? args[versionIdx + 1] : undefined;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  const first = compileLeaderboard(root, versionOverride);
  if (checkOnly) {
    const second = compileLeaderboard(root, versionOverride);
    if (first.sha256 !== second.sha256) {
      console.error('Non-deterministic leaderboard output detected!');
      process.exit(1);
    }
    console.log(
      `Leaderboard check OK: ${first.bundle.run_count} runs, ${first.bundle.group_count} groups, ` +
      `sha256=${first.sha256.slice(0, 16)}...`,
    );
    process.exit(0);
  }

  const distDir = path.join(root, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'leaderboard-v1.json'), first.jsonText, 'utf8');
  fs.writeFileSync(path.join(distDir, 'SHA256SUMS'), first.checksumsText, 'utf8');
  console.log(
    `Built dist/leaderboard-v1.json (${first.bundle.run_count} runs, ` +
    `${first.bundle.group_count} groups, v${first.bundle.bundle_version})`,
  );
  console.log(`SHA256: ${first.sha256}`);
}
