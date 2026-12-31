<!-- AGENTS.md -->
# LocAIlity Benchmarks Agent & Contributor Rules

This repository (`TunedChaos/locaility-benchmarks`) maintains the append-only community benchmark run registry (`runs/<suite>/<kind>/<model>/<run-id>.json`), numbers-only JSON Schema (`schema/benchmark-run.v1.schema.json`), fail-closed PII/anti-poisoning validator, and deterministic median-aggregated leaderboard compiler (`dist/leaderboard-v1.json` + `dist/SHA256SUMS`).

## Strict Invariants

1. **Zero Python Policy:** Do not add or execute any Python files (`*.py`), Python shebangs (`#!...python`), or Python dependencies in this repository. All validation, testing, and compilation scripts are pure Node.js ES modules (`scripts/*.mjs`) and JSON Schema.
2. **Append-Only & Numbers-Only Security:**
   - Benchmark runs are numbers-only structured records; never include raw prompts, model outputs, API keys, hostnames, private IP addresses, usernames, or file paths.
   - Keep the validator fail-closed against prompt-injection strings, PII, and out-of-bounds metrics.
3. **Code & Prose Hygiene:**
   - Start every code file (`scripts/*.mjs`) with a comment containing its relative path from the repository root.
   - Keep code files concise (well under 750 lines) with return-early guard clauses and zero duplicated helpers.
   - Never use em-dashes or en-dashes in comments, prose, or docs; use colons, semicolons, parentheses, or ASCII hyphens.
4. **Local Verification (After Major Changes & Before PRs):** Run `llm-use run --errors-only -- sh -c "npm run validate && npm test && npm run build:check"` (or `npm run validate && npm test && npm run build:check` if LocAIlity is not installed) after each major schema, validator, or compiler change and on the final code tree before `git push` or opening/updating a pull request. Wrapping with `llm-use run` cleanly drains and unloads idle local-host models so system resources are free for test runs.
