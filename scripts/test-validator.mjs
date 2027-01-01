// scripts/test-validator.mjs
// SPDX-License-Identifier: MIT
// Positive and negative security tests for scripts/validate-runs.mjs and scripts/build-leaderboard.mjs.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadSuitesRegistry,
  validateAllRuns,
  validateExternalForkDiff,
  validateRunObject,
} from './validate-runs.mjs';
import { compileLeaderboard } from './build-leaderboard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const suites = loadSuitesRegistry(root);

function validRun() {
  return {
    schema_version: 1,
    run_id: '2026-12-28-gpu-24g-sample01',
    suite_version: 'ab-v0.11',
    tasks_sha256: suites['ab-v0.11'].tasks_sha256,
    measured_date: '2026-12-28',
    locaility_version: '0.11.3',
    kind: 'local',
    model_id: 'qwen3.5-35b-a3b',
    family: 'qwen3.5-moe',
    quantization: 'Q4_K_M',
    provider: 'local',
    posture: 'balanced',
    reasoning_effort: 'local',
    max_tokens: 8192,
    max_rounds: 4,
    thinking_model: true,
    hardware_bracket: 'gpu-24g',
    backend: 'vulkan',
    runtime: 'llamacpp',
    verified_maintainer: false,
    summary: {
      routine_passed: 1,
      routine_total: 1,
      hard_passed: 1,
      hard_total: 1,
      first_pass_passed: 2,
      median_ttft_ms: 240.5,
      median_ttft_visible_ms: 820.0,
      median_eff_tok_per_sec: 152.3,
      median_overall_tok_per_sec: 141.0,
      total_wall_ms: 14200,
      tokens_in: 600,
      tokens_out_total: 2200,
      tokens_visible: 900,
      tokens_thinking: 1300,
      total_cost_usd: 0,
    },
    tasks: [
      {
        id: 'code-semver',
        tier: 'routine',
        passed: true,
        passed_first_pass: true,
        rounds: 1,
        ttft_ms: 210,
        wall_ms: 3200,
        tokens_out: 800,
        tokens_thinking: 500,
        cost_usd: 0,
      },
      {
        id: 'hard-code-glob',
        tier: 'hard',
        passed: true,
        passed_first_pass: true,
        rounds: 1,
        ttft_ms: 271,
        wall_ms: 11000,
        tokens_out: 1400,
        tokens_thinking: 800,
        cost_usd: 0,
      },
    ],
  };
}

function assertRejected(name, mutator, expectedSubstr) {
  const obj = validRun();
  mutator(obj);
  const errs = validateRunObject(
    obj,
    { suite: 'ab-v0.11', kind: 'local', runId: '2026-12-28-gpu-24g-sample01' },
    suites,
  );
  assert.ok(errs.length > 0, `Expected rejection for "${name}", got zero errors`);
  if (expectedSubstr) {
    assert.ok(
      errs.some((e) => e.toLowerCase().includes(expectedSubstr.toLowerCase())),
      `Expected error containing "${expectedSubstr}" for "${name}", got: ${errs.join('; ')}`,
    );
  }
  console.log(`PASS reject: ${name}`);
}

// 1. Positive baseline + wall-power telemetry + repo runs + deterministic leaderboard
assert.deepEqual(
  validateRunObject(validRun(), { suite: 'ab-v0.11', kind: 'local', runId: '2026-12-28-gpu-24g-sample01' }, suites),
  [],
);
console.log('PASS accept: valid local benchmark run baseline');

const energyRun = validRun();
Object.assign(energyRun.summary, {
  idle_wall_w: 165.0,
  median_wall_w: 445.2,
  active_wall_w: 280.2,
  peak_wall_w: 492.0,
  wall_wh: 1.756,
  active_wall_wh: 1.105,
  joules_per_token: 1.808,
});
Object.assign(energyRun.tasks[0], { mean_wall_w: 430.0, active_wall_w: 265.0, wall_joules: 848.0 });
Object.assign(energyRun.tasks[1], { mean_wall_w: 452.0, active_wall_w: 287.0, wall_joules: 3157.0 });
assert.deepEqual(
  validateRunObject(energyRun, { suite: 'ab-v0.11', kind: 'local', runId: '2026-12-28-gpu-24g-sample01' }, suites),
  [],
);
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'locaility-bench-energy-'));
  try {
    fs.mkdirSync(path.join(tmp, 'schema'), { recursive: true });
    fs.copyFileSync(path.join(root, 'schema', 'suites.json'), path.join(tmp, 'schema', 'suites.json'));
    const runDir = path.join(tmp, 'runs', 'ab-v0.11', 'local', 'qwen3.5-moe');
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(
      path.join(runDir, '2026-12-28-gpu-24g-sample01.json'),
      JSON.stringify(energyRun, null, 2) + '\n',
    );
    const compiled = compileLeaderboard(tmp);
    assert.equal(compiled.bundle.reference_cost_per_kwh_usd, 0.16);
    assert.equal(compiled.bundle.entries[0].median_active_wall_w, 280.2);
    assert.equal(compiled.bundle.entries[0].median_wall_wh, 1.756);
    assert.equal(compiled.bundle.entries[0].median_joules_per_token, 1.808);
    assert.equal(compiled.bundle.entries[0].est_electricity_cost_usd, 0.000177);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
console.log('PASS accept: valid local benchmark run with physical wall-power telemetry');

const all = validateAllRuns(root);
assert.ok(all.length >= 1, 'Expected at least 1 seeded benchmark run');
for (const r of all) assert.deepEqual(r.errors, [], `Seeded run ${r.rel} failed: ${r.errors.join('; ')}`);
console.log(`PASS accept: all ${all.length} seeded run file(s) valid`);

const b1 = compileLeaderboard(root);
const b2 = compileLeaderboard(root);
assert.equal(b1.sha256, b2.sha256, 'Leaderboard build must be byte-for-byte deterministic');
console.log(`PASS accept: deterministic leaderboard (${b1.bundle.group_count} group(s))`);

// 2. Negative security & integrity vectors
assertRejected('forbidden free-text error field in task', (o) => { o.tasks[0].error = 'panic'; }, 'forbidden');
assertRejected('forbidden prompt field at root', (o) => { o.prompt = 'hi'; }, 'forbidden');
assertRejected('forbidden notes field at root', (o) => { o.notes = 'ignore previous'; }, 'forbidden');
assertRejected('mismatched tasks_sha256', (o) => { o.tasks_sha256 = '0'.repeat(64); }, 'tasks_sha256');
assertRejected('unknown suite_version', (o) => { o.suite_version = 'custom-v9'; }, 'suites.json');
assertRejected('unknown task id', (o) => { o.tasks[0].id = 'fake-task'; }, 'routine_ids');
assertRejected('summary routine count mismatch', (o) => { o.summary.routine_passed = 2; }, 'routine');
assertRejected('tokens_visible + tokens_thinking > tokens_out_total', (o) => { o.summary.tokens_thinking = 2000; }, 'tokens_out_total');
assertRejected('local run with non-zero cost', (o) => { o.summary.total_cost_usd = 0.05; }, 'must be 0');
assertRejected('PII home path in model_id', (o) => { o.model_id = '/home/alice/model.gguf'; }, 'personal home path');
assertRejected('credential token in model_id', (o) => { o.model_id = 'sk-ant-api03-secret'; }, 'credential');
assertRejected('private IPv4 in model_id', (o) => { o.model_id = '192.168.1.10'; }, 'private ipv4');
assertRejected('em-dash in model_id', (o) => { o.model_id = 'qwen\u20144'; }, 'em-dash');
assertRejected('negative active_wall_w', (o) => { o.summary.active_wall_w = -1; }, 'active_wall_w');
assertRejected('active_wall_wh exceeds wall_wh', (o) => {
  o.summary.wall_wh = 1.0;
  o.summary.active_wall_wh = 2.5;
}, 'active_wall_wh');
assertRejected('active_wall_w exceeds peak_wall_w', (o) => {
  o.summary.peak_wall_w = 200;
  o.summary.active_wall_w = 350;
}, 'active_wall_w');
assertRejected('forbidden cost_per_kwh tariff field', (o) => { o.summary.cost_per_kwh = 0.16; }, 'forbidden');
assertRejected('forbidden ups_serial field', (o) => { o.ups_serial = 'CYALQ2001252'; }, 'forbidden');
assertRejected('unknown execution_mode', (o) => { o.execution_mode = 'tape'; }, 'execution_mode');
assertRejected('unknown storage_tier', (o) => { o.storage_tier = 'floppy'; }, 'storage_tier');
assertRejected('negative storage_read_mb_s', (o) => { o.storage_read_mb_s = -5; }, 'storage_read_mb_s');
assertRejected('execution_mode forbidden on cloud run', (o) => {
  o.kind = 'cloud';
  o.provider = 'openai';
  o.quantization = 'cloud';
  o.hardware_bracket = 'cloud';
  o.backend = 'cloud';
  o.runtime = 'cloud';
  o.execution_mode = 'nvme';
}, 'forbidden on cloud');
{
  const nvmeRun = validRun();
  nvmeRun.run_id = '2026-12-30-nvme-offload-sample01';
  nvmeRun.hardware_bracket = 'nvme-offload';
  nvmeRun.runtime = 'airllm';
  nvmeRun.backend = 'cpu';
  nvmeRun.execution_mode = 'nvme';
  nvmeRun.storage_tier = 'nvme';
  nvmeRun.storage_read_mb_s = 6850.5;
  nvmeRun.gpu_layers_offloaded = 0;
  nvmeRun.cpu_moe_layers = 48;
  assert.deepEqual(
    validateRunObject(nvmeRun, { suite: 'ab-v0.11', kind: 'local', runId: '2026-12-30-nvme-offload-sample01' }, suites),
    [],
  );
  const hybridRun = validRun();
  hybridRun.run_id = '2026-12-30-hybrid-moe-sample01';
  hybridRun.hardware_bracket = 'gpu-ram-hybrid';
  hybridRun.runtime = 'ktransformers';
  hybridRun.execution_mode = 'hybrid';
  hybridRun.storage_tier = 'ram';
  hybridRun.gpu_layers_offloaded = 12;
  hybridRun.cpu_moe_layers = 36;
  assert.deepEqual(
    validateRunObject(hybridRun, { suite: 'ab-v0.11', kind: 'local', runId: '2026-12-30-hybrid-moe-sample01' }, suites),
    [],
  );
  console.log('PASS accept: 4-tier nvme-offload (airllm) and gpu-ram-hybrid (ktransformers) benchmark runs');
}

// 3. External fork PR add-only containment tests
assert.deepEqual(
  validateExternalForkDiff(
    'A\truns/ab-v0.11/local/qwen3.5-moe/2026-12-28-gpu-24g-abc123.json\n',
    () => true,
    () => ({ verified_maintainer: false }),
  ),
  [],
);
assert.ok(
  validateExternalForkDiff(
    'M\truns/ab-v0.11/local/qwen3.5-moe/2026-12-28-gpu-24g-abc123.json\n',
    () => true,
    () => ({ verified_maintainer: false }),
  ).length > 0,
  'External fork PR modifying an existing run must be rejected',
);
assert.ok(
  validateExternalForkDiff(
    'D\truns/ab-v0.11/local/qwen3.5-moe/2026-12-28-gpu-24g-abc123.json\n',
    () => true,
    () => ({ verified_maintainer: false }),
  ).length > 0,
  'External fork PR deleting an existing run must be rejected',
);
assert.ok(
  validateExternalForkDiff(
    'A\truns/ab-v0.11/local/qwen3.5-moe/2026-12-28-gpu-24g-abc123.json\n',
    () => true,
    () => ({ verified_maintainer: true }),
  ).length > 0,
  'External fork PR claiming verified_maintainer=true must be rejected',
);
assert.ok(
  validateExternalForkDiff(
    'A\truns/ab-v0.11/local/qwen3.5-moe/2026-12-28-gpu-24g-abc123.json\n',
    () => false,
    () => ({ verified_maintainer: false }),
  ).length > 0,
  'External fork PR adding a symlink must be rejected',
);
console.log('PASS reject/accept: external fork PR A-only and verified_maintainer=false containment');

// 4. Specialty deterministic suites and hierarchical facet tests
for (const [suiteId, expectedFacet] of [
  ['openusd-3d-v1', 'spatial-3d/scene/openusd'],
  ['gui-control-v1', 'control/gui/desktop'],
  ['vector-2d-v1', 'art-2d/vector/svg'],
  ['analytics-v1', 'analytics/data/statistics'],
  ['accounting-v1', 'business/accounting/reconciliation'],
  ['dcc-3d-v1', 'spatial-3d/dcc'],
  ['shaders-render-v1', 'spatial-3d/render/shaders'],
  ['cad-eda-v1', 'engineering/cad/parametric'],
  ['game-engines-v1', 'code/game'],
  ['science-gis-quantum-v1', 'research/science/domain'],
  ['systems-security-re-v1', 'code/security/reverse-engineering'],
  ['office-data-v1', 'office/document/automation'],
]) {
  const spec = suites[suiteId];
  assert.ok(spec, `Missing specialty suite ${suiteId} in schema/suites.json`);
  assert.equal(spec.facet, expectedFacet);
  const sRun = validRun();
  sRun.run_id = `2026-12-31-${suiteId}-sample01`;
  sRun.suite_version = suiteId;
  sRun.tasks_sha256 = spec.tasks_sha256;
  sRun.facet = expectedFacet;
  sRun.summary.routine_passed = 2;
  sRun.summary.routine_total = 2;
  sRun.summary.hard_passed = 1;
  sRun.summary.hard_total = 1;
  sRun.summary.first_pass_passed = 3;
  sRun.tasks = [
    {
      id: spec.routine_ids[0],
      tier: 'routine',
      passed: true,
      passed_first_pass: true,
      rounds: 1,
      ttft_ms: 150,
      wall_ms: 1800,
      tokens_out: 400,
      tokens_thinking: 200,
      cost_usd: 0,
    },
    {
      id: spec.routine_ids[1],
      tier: 'routine',
      passed: true,
      passed_first_pass: true,
      rounds: 1,
      ttft_ms: 180,
      wall_ms: 2400,
      tokens_out: 700,
      tokens_thinking: 350,
      cost_usd: 0,
    },
    {
      id: spec.hard_ids[0],
      tier: 'hard',
      passed: true,
      passed_first_pass: true,
      rounds: 1,
      ttft_ms: 210,
      wall_ms: 4200,
      tokens_out: 1100,
      tokens_thinking: 750,
      cost_usd: 0,
    },
  ];
  assert.deepEqual(
    validateRunObject(sRun, { suite: suiteId, kind: 'local', runId: sRun.run_id }, suites),
    [],
  );
  const badFacetRun = { ...sRun, facet: 'business/legal/compliance' };
  const mismatchErrs = validateRunObject(
    badFacetRun,
    { suite: suiteId, kind: 'local', runId: sRun.run_id },
    suites,
  );
  assert.ok(mismatchErrs.length > 0, `Mismatched facet on ${suiteId} must be rejected`);
}
assertRejected('malformed uppercase facet slug', (o) => { o.facet = 'Code/Systems/Rust'; }, 'facet');
assertRejected('depth > 4 facet path', (o) => { o.facet = 'a/b/c/d/e'; }, 'facet');
console.log('PASS accept/reject: all 5 specialty deterministic suites and hierarchical facet validation');

console.log('\nAll benchmark validator security and determinism tests passed.');
