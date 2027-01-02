# LocAIlity Community Benchmarks (`locaility-benchmarks`)

Append-only, fail-closed repository of deterministic benchmark runs for [LocAIlity](https://github.com/TunedChaos/locaility).

Contributors can run the deterministic LocAIlity benchmark suite on their own local hardware or cloud endpoints and submit scrubbed, numbers-only run files via pull request without merge conflicts. CI validates every run against strict anti-poisoning, PII, and arithmetic checks and publishes a deterministically compiled, SLSA-attested `leaderboard-v1.json` release.

## Repository Layout

- `schema/benchmark-run.v1.schema.json`: Strict numbers-only JSON Schema (`additionalProperties: false`, zero free-text prompts or model outputs, optional canonical hierarchical `facet` path, Mode B `sharded` execution metadata including `gpu-sharded`, `sglang`, `shard_node_count`, `interconnect_mbps`, `interconnect_kind`, `split_ratios`, `rpc_cache_warm`, and total `cluster_wall_wh` / `cluster_active_wall_w` across nodes, plus physical wall-power telemetry in `W`, `Wh`, and `J/tok` with personal utility tariffs, node hostnames, endpoints, and UPS serials forbidden).
- `schema/suites.json`: Allowlisted deterministic suite versions (`ab-v0.10`, `ab-v0.11`, `openusd-3d-v1`, `gui-control-v1`, `vector-2d-v1`, `analytics-v1`, and `accounting-v1`), `tasks_sha256` digests, default `facet` mappings, and task IDs.
- `runs/<suite_version>/<kind>/<model-slug>/<date>-<bracket>-<short-hash>.json`: Append-only individual benchmark runs (`kind` is `local`, `cloud`, or `hybrid`).
- `scripts/validate-runs.mjs`: Zero-dependency fail-closed validator (schema, arithmetic bounds, PII/credential/anti-poisoning scan, and `A`-only external fork PR containment).
- `scripts/build-leaderboard.mjs`: Deterministic compiler that aggregates runs by `(suite_version, kind, model_id, quantization, hardware_bracket, posture)` (plus execution mode, sharded node count/cache state, and canonical specialty `facet`) using medians, min/max ranges, sample count `n`, and separate maintainer-verified vs community counts.
- `scripts/test-validator.mjs`: Positive and negative security test suite.

## Reference Electricity Pricing (`$0.16/kWh` USD)

To protect contributor privacy across regions, individual benchmark run submissions (`runs/**/*.json`) store only physical wall-power measurements (`idle_wall_w`, `median_wall_w`, `active_wall_w`, `peak_wall_w`, `wall_wh`, `active_wall_wh`, and `joules_per_token`) and reject personal utility tariffs (`cost_per_kwh`, `electricity_cost_usd`, `currency`) and UPS serial numbers (`ups_serial`, `serial`).

When compiling `dist/leaderboard-v1.json`, `scripts/build-leaderboard.mjs` records `"reference_cost_per_kwh_usd": 0.16` (matching LocAIlity's `$0.16/kWh` USD setup and benchmark reference default) and derives `"est_electricity_cost_usd"` for every hardware group with measured wall energy (`((median_active_wall_wh ?? median_wall_wh) / 1000) * 0.16`, rounded to 6 decimal places) so local hardware brackets can be compared on a uniform electricity baseline.

## Submitting a Benchmark Run

1. Run the deterministic suite via `locaility` (or `node scripts/bench-cloud.mjs`).
2. Use `locaility bench submit <REPORT_JSON> --dry-run` to inspect the scrubbed, numbers-only payload (no raw model text, no error strings, no home paths, no hostnames, no private IPs, and coarse anonymous `hardware_bracket` only).
3. Submit a pull request adding a single new JSON file under `runs/<suite_version>/<kind>/<model-slug>/` with `"verified_maintainer": false`.

## Local Validation

```sh
npm run validate
npm test
npm run build:check
```

## Published Reports, Charts & Releases

- **Compiled SLSA-attested leaderboard (`leaderboard-v1.json` + `SHA256SUMS`):** [GitHub Releases](https://github.com/TunedChaos/locaility-benchmarks/releases/latest) (`dist/leaderboard-v1.json` currently compiles **44 validated runs**: all 39 `ab-v0.11` profile-tuned runs across local `gpu-24g`, LAN worker `gpu-8g`, cloud, and Hybrid arms plus the 5 `ab-v0.10` `4K` baseline seed runs).
- **Full `v0.11` 39-run report, buyer's guide & retina charts:** [`docs/benchmarks/cloud-comparison-v0.11.md`](https://github.com/TunedChaos/locaility/blob/main/docs/benchmarks/cloud-comparison-v0.11.md)
- **GitHub Wiki summary & local throughput results:** [Model Finder and Benchmarks](https://github.com/TunedChaos/locaility/wiki/Model-Finder-and-Benchmarks)
- **Archived `v0.10` `4K` flat-cap baseline:** [`docs/benchmarks/cloud-comparison-v0.10.md`](https://github.com/TunedChaos/locaility/blob/main/docs/benchmarks/cloud-comparison-v0.10.md)

## Security, Provenance & Attributions

See [SECURITY.md](SECURITY.md) for the fail-closed threat model and SLSA build-provenance verification commands, and [ATTRIBUTIONS.md](ATTRIBUTIONS.md) for contributor attributions, trademark disclosures, and liability disclaimers.
