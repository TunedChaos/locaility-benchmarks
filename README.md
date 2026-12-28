# LocAIlity Community Benchmarks (`locaility-benchmarks`)

Append-only, fail-closed repository of deterministic benchmark runs for [LocAIlity](https://github.com/TunedChaos/locaility).

Contributors can run the deterministic LocAIlity benchmark suite on their own local hardware or cloud endpoints and submit scrubbed, numbers-only run files via pull request without merge conflicts. CI validates every run against strict anti-poisoning, PII, and arithmetic checks and publishes a deterministically compiled, SLSA-attested `leaderboard-v1.json` release.

## Repository Layout

- `schema/benchmark-run.v1.schema.json`: Strict numbers-only JSON Schema (`additionalProperties: false`, zero free-text prompts or model outputs).
- `schema/suites.json`: Allowlisted deterministic suite versions, `tasks_sha256` digests, and task IDs.
- `runs/<suite_version>/<kind>/<model-slug>/<date>-<bracket>-<short-hash>.json`: Append-only individual benchmark runs (`kind` is `local`, `cloud`, or `hybrid`).
- `scripts/validate-runs.mjs`: Zero-dependency fail-closed validator (schema, arithmetic bounds, PII/credential/anti-poisoning scan, and `A`-only external fork PR containment).
- `scripts/build-leaderboard.mjs`: Deterministic compiler that aggregates runs by `(suite_version, kind, model_id, quantization, hardware_bracket, posture)` using medians, min/max ranges, sample count `n`, and separate maintainer-verified vs community counts.
- `scripts/test-validator.mjs`: Positive and negative security test suite.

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

## Security & Provenance

See [SECURITY.md](SECURITY.md) for the fail-closed threat model and SLSA build-provenance verification commands.
