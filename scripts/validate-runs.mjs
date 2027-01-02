// scripts/validate-runs.mjs
// SPDX-License-Identifier: MIT
// Fail-closed schema, arithmetic, anti-poisoning, PII, and A-only external fork
// validator for runs/<suite>/<kind>/<model>/<run-id>.json in TunedChaos/locaility-benchmarks.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RUN_ID_RE = /^[a-z0-9][a-z0-9._-]{5,80}$/;
const SUITE_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+([.-][a-z0-9]+)*$/;
const MODEL_ID_RE = /^[a-z0-9][a-z0-9._:/-]{1,96}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const FACET_RE = /^[a-z0-9][a-z0-9_-]{0,47}(\/[a-z0-9][a-z0-9_-]{0,47}){0,3}$/;
const QUANT_RE = /^(cloud|[A-Za-z0-9][A-Za-z0-9._-]{1,23})$/;
const TASK_ID_RE = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const FORK_RUN_PATH_RE = /^runs\/[a-z0-9][a-z0-9._-]{2,31}\/(local|cloud|hybrid)\/[a-z0-9][a-z0-9._-]{1,63}\/[a-z0-9][a-z0-9._-]{5,80}\.json$/;
const MAX_STRING_BYTES = 512;
const MAX_FILE_BYTES = 256 * 1024;

const TOKEN_PREFIXES = [
  'sk-', 'ghp_', 'gho_', 'github_pat_', 'aiza', 'hf_', 'akia',
  'xoxb-', 'xoxp-', 'xoxa-', 'xoxr-', 'xoxs-', 'glpat-',
];

const TOP_KEYS = new Set([
  'schema_version', 'run_id', 'suite_version', 'tasks_sha256', 'measured_date',
  'locaility_version', 'kind', 'model_id', 'family', 'facet', 'quantization', 'provider',
  'escalate_provider', 'escalate_model_id', 'posture', 'reasoning_effort',
  'max_tokens', 'max_rounds', 'thinking_model', 'hardware_bracket', 'backend',
  'runtime', 'execution_mode', 'shard_node_count', 'interconnect_mbps',
  'interconnect_kind', 'split_ratios', 'rpc_cache_warm',
  'storage_tier', 'storage_read_mb_s',
  'gpu_layers_offloaded', 'cpu_moe_layers', 'verified_maintainer', 'summary', 'tasks',
]);
const SUMMARY_KEYS = new Set([
  'routine_passed', 'routine_total', 'hard_passed', 'hard_total',
  'first_pass_passed', 'escalated_count', 'median_ttft_ms',
  'median_ttft_visible_ms', 'median_eff_tok_per_sec', 'median_overall_tok_per_sec',
  'total_wall_ms', 'tokens_in', 'tokens_out_total', 'tokens_visible',
  'tokens_thinking', 'total_cost_usd',
  'idle_wall_w', 'median_wall_w', 'active_wall_w', 'peak_wall_w',
  'wall_wh', 'active_wall_wh', 'cluster_wall_wh', 'cluster_active_wall_w',
  'joules_per_token',
]);
const TASK_KEYS = new Set([
  'id', 'tier', 'passed', 'passed_first_pass', 'escalated', 'rounds',
  'ttft_ms', 'wall_ms', 'tokens_out', 'tokens_thinking', 'cost_usd',
  'mean_wall_w', 'active_wall_w', 'wall_joules',
]);
const FORBIDDEN_KEYS = new Set([
  'extra_body', 'notes', 'prompt', 'prompts', 'response', 'responses',
  'output', 'text', 'error', 'stderr', 'stdout', 'hostname', 'username',
  'cost_per_kwh', 'electricity_cost_usd', 'currency', 'ups_serial', 'serial',
  'shard_nodes', 'nodes', 'node_names', 'node_urls', 'rpc_endpoints', 'endpoints',
  'node_energy', 'nodes_energy', 'interface_name', 'mac_address',
]);
const KINDS = new Set(['local', 'cloud', 'hybrid']);
const PROVIDERS = new Set([
  'local', 'anthropic', 'openai', 'gemini', 'openrouter', 'deepseek', 'mistral',
  'xai', 'cohere', 'groq', 'together', 'fireworks', 'bedrock', 'vertex', 'azure', 'perplexity',
]);
const POSTURES = new Set(['off', 'eco', 'balanced', 'quality']);
const EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'local', 'default']);
const BRACKETS = new Set([
  'gpu-48g+', 'gpu-24g', 'gpu-16g', 'gpu-12g', 'gpu-8g',
  'gpu-ram-hybrid', 'gpu-sharded',
  'unified-64g+', 'unified-32g', 'unified-16g', 'cpu-only',
  'nvme-offload', 'cloud',
]);
const BACKENDS = new Set(['vulkan', 'cuda', 'metal', 'rocm', 'sycl', 'cpu', 'cloud']);
const RUNTIMES = new Set([
  'llamacpp', 'ik_llamacpp', 'bitnet', 'ktransformers', 'airllm',
  'vllm', 'sglang', 'ollama', 'mlx', 'cloud',
]);
const EXECUTION_MODES = new Set(['gpu', 'hybrid', 'cpu', 'nvme', 'sharded']);
const INTERCONNECT_KINDS = new Set(['ethernet', 'wifi', 'overlay', 'thunderbolt', 'rdma', 'unknown']);
const STORAGE_TIERS = new Set(['nvme', 'sata_ssd', 'hdd', 'ram', 'unknown']);

const BAD_STRING_RULES = [
  [/[\u0000-\u001f\u007f]/, 'ASCII control character'],
  [/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/, 'bidi or zero-width spoof char'],
  [/[\u2013\u2014]/, 'em-dash or en-dash'],
  [/https?:\/\//i, 'URL not permitted'],
  [/\$\(|`|\||;|&&/, 'shell metacharacter'],
  [/\/home\/|\/users\/|[a-z]:\\users\\/i, 'personal home path'],
  [/ignore\s+previous|ignore\s+all|\bsystem:|\bassistant:|<\||\|>|<\/system|tool_call|exec\(/i, 'prompt-injection marker'],
];

const isAsciiAlnum = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
const isTokenTailChar = (ch) => isAsciiAlnum(ch) || ch === '_' || ch === '-';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const isNum = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;

function containsTokenPrefix(lower) {
  for (const prefix of TOKEN_PREFIXES) {
    let idx = 0;
    while (idx <= lower.length) {
      const pos = lower.indexOf(prefix, idx);
      if (pos === -1) break;
      const boundaryOk = pos === 0 || !isAsciiAlnum(lower[pos - 1]);
      const tail = lower.slice(pos + prefix.length, pos + prefix.length + 4);
      if (boundaryOk && tail.length === 4 && [...tail].every(isTokenTailChar)) return true;
      idx = pos + prefix.length;
    }
  }
  return false;
}

function isPrivateIpv4Token(cand) {
  const parts = cand.split('.');
  if (parts.length !== 4) return false;
  const oct = [];
  for (const p of parts) {
    if (p.length === 0 || p.length > 3 || !/^\d+$/.test(p)) return false;
    const v = Number(p);
    if (v > 255) return false;
    oct.push(v);
  }
  return (
    oct[0] === 10 ||
    (oct[0] === 192 && oct[1] === 168) ||
    (oct[0] === 172 && oct[1] >= 16 && oct[1] <= 31) ||
    oct[0] === 127 ||
    (oct[0] === 169 && oct[1] === 254)
  );
}

function containsPrivateIpv6(lower) {
  for (const tok of lower.split(/[^0-9a-f:]+/)) {
    if (
      tok.startsWith('fe80:') ||
      tok === '::1' ||
      (tok.length >= 5 && (tok.startsWith('fc') || tok.startsWith('fd')) && tok[4] === ':')
    ) return true;
  }
  return false;
}

function scanRecursive(val, where, errs) {
  if (typeof val === 'string') {
    if (Buffer.byteLength(val, 'utf8') > MAX_STRING_BYTES) {
      errs.push(`${where}: string exceeds ${MAX_STRING_BYTES}-byte limit`);
    }
    for (const [re, reason] of BAD_STRING_RULES) {
      if (re.test(val)) errs.push(`${where}: ${reason}`);
    }
    const lower = val.toLowerCase();
    if (containsTokenPrefix(lower)) errs.push(`${where}: credential or API token`);
    if ((lower.match(/[0-9.]+/g) || []).some(isPrivateIpv4Token)) errs.push(`${where}: private IPv4 address`);
    if (containsPrivateIpv6(lower)) errs.push(`${where}: private IPv6 address`);
    return;
  }
  if (Array.isArray(val)) {
    val.forEach((item, idx) => scanRecursive(item, `${where}[${idx}]`, errs));
    return;
  }
  if (isObj(val)) {
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(k.toLowerCase())) {
        errs.push(`${where}.${k}: forbidden free-text or unsafe field "${k}"`);
      }
      scanRecursive(k, `${where}.${k} (key)`, errs);
      scanRecursive(v, `${where}.${k}`, errs);
    }
  }
}

export function loadSuitesRegistry(rootDir) {
  const file = path.join(rootDir, 'schema', 'suites.json');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  return parsed.suites || {};
}

export function validateRunObject(obj, expected, suitesRegistry) {
  const errs = [];
  const label = expected?.runId || 'run';
  if (!isObj(obj)) return [`${label}: root must be a JSON object`];
  for (const k of Object.keys(obj)) {
    if (!TOP_KEYS.has(k)) errs.push(`unknown top-level key "${k}"`);
  }
  scanRecursive(obj, label, errs);

  if (obj.schema_version !== 1) errs.push('schema_version must be 1');
  if (typeof obj.run_id !== 'string' || !RUN_ID_RE.test(obj.run_id) || obj.run_id.includes('..')) {
    errs.push('run_id: invalid slug');
  } else if (expected?.runId && obj.run_id !== expected.runId) {
    errs.push(`run_id "${obj.run_id}" != filename "${expected.runId}"`);
  }

  if (typeof obj.suite_version !== 'string' || !SUITE_RE.test(obj.suite_version) || obj.suite_version.includes('..')) {
    errs.push('suite_version: invalid slug');
  } else if (expected?.suite && obj.suite_version !== expected.suite) {
    errs.push(`suite_version "${obj.suite_version}" != directory "${expected.suite}"`);
  }
  const suiteSpec = suitesRegistry && typeof obj.suite_version === 'string'
    ? suitesRegistry[obj.suite_version]
    : null;
  if (suitesRegistry && !suiteSpec) {
    errs.push(`suite_version "${obj.suite_version}" is not in schema/suites.json`);
  }
  if (typeof obj.tasks_sha256 !== 'string' || !SHA256_RE.test(obj.tasks_sha256)) {
    errs.push('tasks_sha256: 64-char lowercase hex sha256 required');
  } else if (suiteSpec && obj.tasks_sha256 !== suiteSpec.tasks_sha256) {
    errs.push(`tasks_sha256 does not match published suite "${obj.suite_version}"`);
  }

  if (typeof obj.measured_date !== 'string' || !DATE_RE.test(obj.measured_date)) errs.push('measured_date: YYYY-MM-DD required');
  if (typeof obj.locaility_version !== 'string' || !VERSION_RE.test(obj.locaility_version)) errs.push('locaility_version: valid semver required');
  if (typeof obj.kind !== 'string' || !KINDS.has(obj.kind)) errs.push('kind: must be local, cloud, or hybrid');
  else if (expected?.kind && obj.kind !== expected.kind) errs.push(`kind "${obj.kind}" != directory "${expected.kind}"`);

  if (typeof obj.model_id !== 'string' || !MODEL_ID_RE.test(obj.model_id) || obj.model_id.includes('..')) {
    errs.push('model_id: invalid identifier');
  }
  if ('family' in obj && (typeof obj.family !== 'string' || !SLUG_RE.test(obj.family) || obj.family.includes('..'))) {
    errs.push('family: invalid slug');
  }
  if ('facet' in obj) {
    if (typeof obj.facet !== 'string' || !FACET_RE.test(obj.facet) || obj.facet.includes('..')) {
      errs.push('facet: invalid hierarchical facet path');
    } else if (suiteSpec?.facet && obj.facet !== suiteSpec.facet && !obj.facet.startsWith(`${suiteSpec.facet}/`)) {
      errs.push(`facet "${obj.facet}" does not match suite facet "${suiteSpec.facet}"`);
    }
  }
  if (typeof obj.quantization !== 'string' || !QUANT_RE.test(obj.quantization) || obj.quantization.includes('..')) {
    errs.push('quantization: invalid token');
  }
  if ('provider' in obj && (typeof obj.provider !== 'string' || !PROVIDERS.has(obj.provider))) {
    errs.push('provider: not allowlisted');
  }
  if ('escalate_provider' in obj && (typeof obj.escalate_provider !== 'string' || !PROVIDERS.has(obj.escalate_provider) || obj.escalate_provider === 'local')) {
    errs.push('escalate_provider: allowlisted cloud provider required');
  }
  if ('escalate_model_id' in obj && (typeof obj.escalate_model_id !== 'string' || !MODEL_ID_RE.test(obj.escalate_model_id) || obj.escalate_model_id.includes('..'))) {
    errs.push('escalate_model_id: invalid identifier');
  }
  if (typeof obj.posture !== 'string' || !POSTURES.has(obj.posture)) errs.push('posture: invalid');
  if ('reasoning_effort' in obj && (typeof obj.reasoning_effort !== 'string' || !EFFORTS.has(obj.reasoning_effort))) errs.push('reasoning_effort: invalid');
  if ('max_tokens' in obj && !isInt(obj.max_tokens, 64, 131072)) errs.push('max_tokens: int 64..131072 required');
  if ('max_rounds' in obj && !isInt(obj.max_rounds, 1, 10)) errs.push('max_rounds: int 1..10 required');
  if (typeof obj.thinking_model !== 'boolean') errs.push('thinking_model: boolean required');
  if ('hardware_bracket' in obj && (typeof obj.hardware_bracket !== 'string' || !BRACKETS.has(obj.hardware_bracket))) errs.push('hardware_bracket: not allowlisted');
  if ('backend' in obj && (typeof obj.backend !== 'string' || !BACKENDS.has(obj.backend))) errs.push('backend: not allowlisted');
  if ('runtime' in obj && (typeof obj.runtime !== 'string' || !RUNTIMES.has(obj.runtime))) errs.push('runtime: not allowlisted');
  if ('execution_mode' in obj) {
    if (obj.kind === 'cloud') errs.push('execution_mode: forbidden on cloud runs');
    else if (typeof obj.execution_mode !== 'string' || !EXECUTION_MODES.has(obj.execution_mode)) errs.push('execution_mode: not allowlisted');
  }
  if (obj.hardware_bracket === 'gpu-sharded' && 'execution_mode' in obj && obj.execution_mode !== 'sharded') {
    errs.push('hardware_bracket "gpu-sharded" requires execution_mode "sharded"');
  }
  if ('shard_node_count' in obj) {
    if (obj.kind === 'cloud') errs.push('shard_node_count: forbidden on cloud runs');
    else if (!isInt(obj.shard_node_count, 2, 64)) errs.push('shard_node_count: int 2..64 required');
    else if ('execution_mode' in obj && obj.execution_mode !== 'sharded') {
      errs.push('shard_node_count: requires execution_mode "sharded"');
    }
  }
  if ('interconnect_mbps' in obj) {
    if (obj.kind === 'cloud') errs.push('interconnect_mbps: forbidden on cloud runs');
    else if (!isNum(obj.interconnect_mbps, 1, 800000)) errs.push('interconnect_mbps: number 1..800000 required');
  }
  if ('interconnect_kind' in obj) {
    if (obj.kind === 'cloud') errs.push('interconnect_kind: forbidden on cloud runs');
    else if (typeof obj.interconnect_kind !== 'string' || !INTERCONNECT_KINDS.has(obj.interconnect_kind)) {
      errs.push('interconnect_kind: not allowlisted');
    }
  }
  if ('split_ratios' in obj) {
    if (obj.kind === 'cloud') {
      errs.push('split_ratios: forbidden on cloud runs');
    } else if (!Array.isArray(obj.split_ratios) || obj.split_ratios.length < 2 || obj.split_ratios.length > 64) {
      errs.push('split_ratios: array of 2..64 numbers required');
    } else {
      if ('execution_mode' in obj && obj.execution_mode !== 'sharded') {
        errs.push('split_ratios: requires execution_mode "sharded"');
      }
      if (isInt(obj.shard_node_count, 2, 64) && obj.split_ratios.length !== obj.shard_node_count) {
        errs.push(`split_ratios: length (${obj.split_ratios.length}) != shard_node_count (${obj.shard_node_count})`);
      }
      let ratioSum = 0;
      let allNumsOk = true;
      obj.split_ratios.forEach((r, idx) => {
        if (typeof r !== 'number' || !Number.isFinite(r) || r <= 0 || r > 1) {
          errs.push(`split_ratios[${idx}]: number in (0, 1] required`);
          allNumsOk = false;
        } else {
          ratioSum += r;
        }
      });
      if (allNumsOk && Math.abs(ratioSum - 1.0) > 0.01) {
        errs.push(`split_ratios: sum (${ratioSum.toFixed(4)}) must equal 1.0 (+/-0.01)`);
      }
    }
  }
  if ('rpc_cache_warm' in obj) {
    if (obj.kind === 'cloud') errs.push('rpc_cache_warm: forbidden on cloud runs');
    else if (typeof obj.rpc_cache_warm !== 'boolean') errs.push('rpc_cache_warm: boolean required');
    else if ('execution_mode' in obj && obj.execution_mode !== 'sharded') {
      errs.push('rpc_cache_warm: requires execution_mode "sharded"');
    }
  }
  if ('storage_tier' in obj) {
    if (obj.kind === 'cloud') errs.push('storage_tier: forbidden on cloud runs');
    else if (typeof obj.storage_tier !== 'string' || !STORAGE_TIERS.has(obj.storage_tier)) errs.push('storage_tier: not allowlisted');
  }
  if ('storage_read_mb_s' in obj) {
    if (obj.kind === 'cloud') errs.push('storage_read_mb_s: forbidden on cloud runs');
    else if (!isNum(obj.storage_read_mb_s, 0, 100000)) errs.push('storage_read_mb_s: number 0..100000 required');
  }
  if ('gpu_layers_offloaded' in obj) {
    if (obj.kind === 'cloud') errs.push('gpu_layers_offloaded: forbidden on cloud runs');
    else if (!isInt(obj.gpu_layers_offloaded, 0, 512)) errs.push('gpu_layers_offloaded: int 0..512 required');
  }
  if ('cpu_moe_layers' in obj) {
    if (obj.kind === 'cloud') errs.push('cpu_moe_layers: forbidden on cloud runs');
    else if (!isInt(obj.cpu_moe_layers, 0, 512)) errs.push('cpu_moe_layers: int 0..512 required');
  }
  if (typeof obj.verified_maintainer !== 'boolean') errs.push('verified_maintainer: boolean required');

  // Summary checks
  if (!isObj(obj.summary)) {
    errs.push('summary: object required');
  } else {
    const s = obj.summary;
    for (const k of Object.keys(s)) {
      if (!SUMMARY_KEYS.has(k)) errs.push(`summary.${k}: unknown key`);
    }
    if (!isInt(s.routine_passed, 0, 500)) errs.push('summary.routine_passed: int required');
    if (!isInt(s.routine_total, 0, 500)) errs.push('summary.routine_total: int required');
    if (!isInt(s.hard_passed, 0, 500)) errs.push('summary.hard_passed: int required');
    if (!isInt(s.hard_total, 0, 500)) errs.push('summary.hard_total: int required');
    if (!isInt(s.first_pass_passed, 0, 500)) errs.push('summary.first_pass_passed: int required');
    if ('escalated_count' in s && !isInt(s.escalated_count, 0, 500)) errs.push('summary.escalated_count: int required');
    if (isInt(s.routine_passed, 0, 500) && isInt(s.routine_total, 0, 500) && s.routine_passed > s.routine_total) {
      errs.push('summary: routine_passed > routine_total');
    }
    if (isInt(s.hard_passed, 0, 500) && isInt(s.hard_total, 0, 500) && s.hard_passed > s.hard_total) {
      errs.push('summary: hard_passed > hard_total');
    }
    if (isInt(s.first_pass_passed, 0, 500) && isInt(s.routine_passed, 0, 500) && isInt(s.hard_passed, 0, 500)) {
      if (s.first_pass_passed > s.routine_passed + s.hard_passed) {
        errs.push('summary: first_pass_passed > routine_passed + hard_passed');
      }
    }
    if (!isNum(s.median_ttft_ms, 0, 600000)) errs.push('summary.median_ttft_ms: number 0..600000 required');
    if (!isNum(s.median_ttft_visible_ms, 0, 600000)) errs.push('summary.median_ttft_visible_ms: number 0..600000 required');
    if (!isNum(s.median_eff_tok_per_sec, 0, 100000)) errs.push('summary.median_eff_tok_per_sec: number 0..100000 required');
    if (!isNum(s.median_overall_tok_per_sec, 0, 100000)) errs.push('summary.median_overall_tok_per_sec: number 0..100000 required');
    if (!isInt(s.total_wall_ms, 0, 86400000)) errs.push('summary.total_wall_ms: int required');
    if (!isInt(s.tokens_in, 0, 100000000)) errs.push('summary.tokens_in: int required');
    if (!isInt(s.tokens_out_total, 0, 100000000)) errs.push('summary.tokens_out_total: int required');
    if (!isInt(s.tokens_visible, 0, 100000000)) errs.push('summary.tokens_visible: int required');
    if (!isInt(s.tokens_thinking, 0, 100000000)) errs.push('summary.tokens_thinking: int required');
    if (isInt(s.tokens_visible, 0, 100000000) && isInt(s.tokens_thinking, 0, 100000000) && isInt(s.tokens_out_total, 0, 100000000)) {
      if (s.tokens_visible + s.tokens_thinking > s.tokens_out_total + 1) {
        errs.push('summary: tokens_visible + tokens_thinking > tokens_out_total');
      }
    }
    if (!isNum(s.total_cost_usd, 0, 500)) errs.push('summary.total_cost_usd: number 0..500 required');
    if (obj.kind === 'local' && s.total_cost_usd !== 0) errs.push('summary.total_cost_usd: must be 0 for local runs');
    for (const f of ['idle_wall_w', 'median_wall_w', 'active_wall_w']) {
      if (f in s && !isNum(s[f], 0, 10000)) errs.push(`summary.${f}: number 0..10000 required`);
    }
    if ('peak_wall_w' in s && !isNum(s.peak_wall_w, 0, 15000)) {
      errs.push('summary.peak_wall_w: number 0..15000 required');
    }
    for (const f of ['wall_wh', 'active_wall_wh', 'joules_per_token']) {
      if (f in s && !isNum(s[f], 0, 100000)) errs.push(`summary.${f}: number 0..100000 required`);
    }
    if ('cluster_wall_wh' in s) {
      if (obj.kind === 'cloud') errs.push('summary.cluster_wall_wh: forbidden on cloud runs');
      else if (!isNum(s.cluster_wall_wh, 0, 500000)) errs.push('summary.cluster_wall_wh: number 0..500000 required');
      else if (isNum(s.wall_wh, 0, 100000) && s.cluster_wall_wh + 0.01 < s.wall_wh) {
        errs.push('summary: cluster_wall_wh cannot be less than single-node wall_wh (-0.01 Wh tolerance)');
      }
    }
    if ('cluster_active_wall_w' in s) {
      if (obj.kind === 'cloud') errs.push('summary.cluster_active_wall_w: forbidden on cloud runs');
      else if (!isNum(s.cluster_active_wall_w, 0, 100000)) errs.push('summary.cluster_active_wall_w: number 0..100000 required');
    }
    if (
      isNum(s.active_wall_w, 0, 10000) &&
      isNum(s.peak_wall_w, 0, 15000) &&
      s.active_wall_w > s.peak_wall_w + 0.5
    ) {
      errs.push('summary: active_wall_w exceeds peak_wall_w (+0.5 W tolerance)');
    }
    if (
      isNum(s.active_wall_wh, 0, 100000) &&
      isNum(s.wall_wh, 0, 100000) &&
      s.active_wall_wh > s.wall_wh + 0.01
    ) {
      errs.push('summary: active_wall_wh exceeds wall_wh (+0.01 Wh tolerance)');
    }
  }

  // Tasks checks
  if (!Array.isArray(obj.tasks) || obj.tasks.length === 0 || obj.tasks.length > 200) {
    errs.push('tasks: non-empty array (1..200) required');
  } else {
    const allowedRoutine = suiteSpec ? new Set(suiteSpec.routine_ids) : null;
    const allowedHard = suiteSpec ? new Set(suiteSpec.hard_ids) : null;
    const seenIds = new Set();
    let rPassed = 0, rTotal = 0, hPassed = 0, hTotal = 0;
    obj.tasks.forEach((t, idx) => {
      const tw = `tasks[${idx}]`;
      if (!isObj(t)) { errs.push(`${tw}: object required`); return; }
      for (const k of Object.keys(t)) {
        if (!TASK_KEYS.has(k)) errs.push(`${tw}.${k}: unknown key`);
      }
      if (typeof t.id !== 'string' || !TASK_ID_RE.test(t.id)) errs.push(`${tw}.id: invalid task id`);
      else if (seenIds.has(t.id)) errs.push(`${tw}.id: duplicate task "${t.id}"`);
      else seenIds.add(t.id);
      if (t.tier !== 'routine' && t.tier !== 'hard') errs.push(`${tw}.tier: routine or hard required`);
      if (allowedRoutine && t.tier === 'routine' && !allowedRoutine.has(t.id)) errs.push(`${tw}.id: "${t.id}" not in suite routine_ids`);
      if (allowedHard && t.tier === 'hard' && !allowedHard.has(t.id)) errs.push(`${tw}.id: "${t.id}" not in suite hard_ids`);
      if (typeof t.passed !== 'boolean') errs.push(`${tw}.passed: boolean required`);
      if (typeof t.passed_first_pass !== 'boolean') errs.push(`${tw}.passed_first_pass: boolean required`);
      if (t.passed_first_pass && !t.passed) errs.push(`${tw}: passed_first_pass cannot be true when passed is false`);
      if ('escalated' in t && typeof t.escalated !== 'boolean') errs.push(`${tw}.escalated: boolean required`);
      if (!isInt(t.rounds, 1, 10)) errs.push(`${tw}.rounds: int 1..10 required`);
      if (!isNum(t.ttft_ms, 0, 600000)) errs.push(`${tw}.ttft_ms: number required`);
      if (!isInt(t.wall_ms, 0, 3600000)) errs.push(`${tw}.wall_ms: int required`);
      if (!isInt(t.tokens_out, 0, 10000000)) errs.push(`${tw}.tokens_out: int required`);
      if (!isInt(t.tokens_thinking, 0, 10000000)) errs.push(`${tw}.tokens_thinking: int required`);
      if (!isNum(t.cost_usd, 0, 100)) errs.push(`${tw}.cost_usd: number required`);
      for (const f of ['mean_wall_w', 'active_wall_w']) {
        if (f in t && !isNum(t[f], 0, 10000)) errs.push(`${tw}.${f}: number 0..10000 required`);
      }
      if ('wall_joules' in t && !isNum(t.wall_joules, 0, 36000000)) {
        errs.push(`${tw}.wall_joules: number 0..36000000 required`);
      }
      if (t.tier === 'routine') { rTotal++; if (t.passed) rPassed++; }
      if (t.tier === 'hard') { hTotal++; if (t.passed) hPassed++; }
    });
    if (isObj(obj.summary)) {
      if (obj.summary.routine_total !== rTotal || obj.summary.routine_passed !== rPassed) {
        errs.push(`summary routine counts (${obj.summary.routine_passed}/${obj.summary.routine_total}) != tasks (${rPassed}/${rTotal})`);
      }
      if (obj.summary.hard_total !== hTotal || obj.summary.hard_passed !== hPassed) {
        errs.push(`summary hard counts (${obj.summary.hard_passed}/${obj.summary.hard_total}) != tasks (${hPassed}/${hTotal})`);
      }
    }
  }
  return errs;
}

export function validateAllRuns(rootDir) {
  const suites = loadSuitesRegistry(rootDir);
  const runsDir = path.join(rootDir, 'runs');
  const results = [];
  const seenRunIds = new Map();
  if (!fs.existsSync(runsDir)) return results;

  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) {
        results.push({ rel: path.relative(rootDir, full), parsed: null, errors: ['symlinks are forbidden under runs/'] });
        continue;
      }
      if (ent.isDirectory()) { walk(full); continue; }
      if (!ent.name.endsWith('.json')) continue;
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      const parts = rel.split('/');
      const errors = [];
      let parsed = null;
      if (parts.length !== 5 || !FORK_RUN_PATH_RE.test(rel)) {
        errors.push(`path "${rel}" must match runs/<suite>/<kind>/<model-slug>/<run-id>.json`);
      }
      const stat = fs.statSync(full);
      if (stat.size > MAX_FILE_BYTES) errors.push(`file size ${stat.size} exceeds ${MAX_FILE_BYTES} bytes`);
      try {
        const raw = fs.readFileSync(full, 'utf8');
        if (/[\u2013\u2014]/.test(raw)) errors.push('raw file contains em-dash or en-dash');
        parsed = JSON.parse(raw);
        const expected = parts.length === 5
          ? { suite: parts[1], kind: parts[2], modelSlug: parts[3], runId: parts[4].slice(0, -5) }
          : {};
        errors.push(...validateRunObject(parsed, expected, suites));
      } catch (err) {
        errors.push(`parse error: ${err.message}`);
      }
      if (parsed && typeof parsed.run_id === 'string') {
        if (seenRunIds.has(parsed.run_id)) {
          errors.push(`duplicate run_id "${parsed.run_id}" already defined in ${seenRunIds.get(parsed.run_id)}`);
        } else {
          seenRunIds.set(parsed.run_id, rel);
        }
      }
      results.push({ rel, parsed, errors });
    }
  }
  walk(runsDir);
  return results;
}

export function validateExternalForkDiff(diffNameStatusText, isRegularNonSymlinkFn, readJsonFn) {
  const errs = [];
  const lines = String(diffNameStatusText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return ['Empty diff in external pull request.'];
  for (const line of lines) {
    const parts = line.split('\t');
    const status = parts[0] || '';
    const relPath = parts[1] || '';
    if (status !== 'A' || parts.length !== 2) {
      errs.push(`External fork PRs are add-only (A); rejected status "${status}" on "${relPath}"`);
      continue;
    }
    if (!FORK_RUN_PATH_RE.test(relPath) || relPath.includes('..')) {
      errs.push(`External fork PRs may only add runs/<suite>/<kind>/<model>/<run-id>.json (rejected: ${relPath})`);
      continue;
    }
    if (!isRegularNonSymlinkFn(relPath)) {
      errs.push(`External fork PR target "${relPath}" must be a regular non-symlink file`);
      continue;
    }
    if (readJsonFn) {
      try {
        const obj = readJsonFn(relPath);
        if (obj && obj.verified_maintainer === true) {
          errs.push(`External fork PR "${relPath}" must set verified_maintainer to false`);
        }
      } catch (err) {
        errs.push(`External fork PR "${relPath}" failed JSON read: ${err.message}`);
      }
    }
  }
  return errs;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (process.argv.includes('--check-fork-diff')) {
    const diffText = fs.readFileSync(0, 'utf8');
    const errs = validateExternalForkDiff(
      diffText,
      (rel) => {
        try {
          const st = fs.lstatSync(path.join(root, rel));
          return st.isFile() && !st.isSymbolicLink();
        } catch {
          return false;
        }
      },
      (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')),
    );
    if (errs.length > 0) {
      for (const e of errs) console.error(e);
      process.exit(1);
    }
    console.log('External fork PR add-only containment check OK.');
    process.exit(0);
  }
  const results = validateAllRuns(root);
  let failures = 0;
  for (const r of results) {
    if (r.errors.length === 0) { console.log(`OK   ${r.rel}`); continue; }
    failures += 1;
    console.error(`FAIL ${r.rel}`);
    for (const err of r.errors) console.error(`  - ${err}`);
  }
  console.log(`\n${results.length - failures}/${results.length} benchmark runs valid.`);
  process.exit(failures === 0 ? 0 : 1);
}
