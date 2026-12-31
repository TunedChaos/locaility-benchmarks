# Copilot Security & Review Instructions (`locaility-benchmarks`)

When reviewing pull requests or generating CodeQL Copilot Autofix patches in `TunedChaos/locaility-benchmarks`, enforce every invariant below:

1. **Numbers-only fail-closed schema:**
   - Never allow raw prompts, model outputs, free-text `error` strings, `notes`, or `extra_body` anywhere in `runs/**/*.json`, `schema/benchmark-run.v1.schema.json`, or `dist/leaderboard-v1.json`.
   - Every task `id`, `suite_version`, `tasks_sha256`, `kind`, `provider`, `posture`, `hardware_bracket`, `backend`, and `runtime` must match an explicit allowlist.
2. **Add-only external fork containment:**
   - External fork PRs may only **add** (`A`) regular, non-symlink JSON files under `runs/<suite_version>/<kind>/<model-slug>/<run-id>.json`, and must have `"verified_maintainer": false`.
3. **Zero dependencies, zero Python, zero secrets:**
   - Keep `scripts/*.mjs` strictly zero-dependency Node.js 20+ ES modules.
   - Never introduce `.py` files, Python shebangs, API keys, hostnames, home paths, or private IPs.
4. **GitHub Actions supply-chain rules:**
   - Pin every `uses:` reference in `.github/workflows/*.yml` to a full 40-character commit SHA with a trailing version comment.
   - Never interpolate untrusted `${{ github.event... }}` fields directly inside `run:` shell blocks; pass values through `env:` variables.
   - Never use `--clobber` on GitHub Releases; releases are immutable and SLSA-attested.
5. **Prose & local verification hygiene:**
   - Never use em-dashes or en-dashes in JSON, comments, or documentation.
   - Run `llm-use run --errors-only -- sh -c "npm run validate && npm test && npm run build:check"` (or directly when LocAIlity is not installed) after each major schema/validator/compiler change and on the final tree before `git push` or opening/updating a pull request.
