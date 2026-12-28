# Security Policy

## Reporting a Vulnerability

Please report suspected security vulnerabilities, schema-bypass vectors, or supply-chain issues **privately** using GitHub Private Vulnerability Reporting:

- https://github.com/TunedChaos/locaility-benchmarks/security/advisories/new

Please do not open public issues or pull requests containing live exploit payloads or unredacted credentials.

## Threat Model & Fail-Closed Guarantees

`TunedChaos/locaility-benchmarks` stores strictly numbers-only, non-executable JSON benchmark runs submitted by maintainers and the community for [LocAIlity](https://github.com/TunedChaos/locaility):

1. **Zero free-text prompts, completions, or error logs:** Raw prompts, model responses, `error` messages, `notes`, and `extra_body` are forbidden by schema and rejected fail-closed.
2. **Allowlisted suites & task IDs:** Every submission must pin a published `suite_version`, its exact `tasks_sha256` digest, and allowlisted task IDs from `schema/suites.json`, with arithmetic consistency enforced (`passed <= total`, `tokens_visible + tokens_thinking <= tokens_out_total`, finite non-negative bounds).
3. **Anti-spoofing & PII/credential rejection:** Strings exceeding 512 bytes, control characters, Unicode bidi/zero-width spoof characters, em/en-dashes, URLs, shell metacharacters, home paths, private/loopback/link-local IP addresses, API tokens, and prompt-injection markers fail closed.
4. **Add-only (`A`-only) external fork containment:** External pull requests require maintainer approval before GitHub Actions run, must pass `CODEOWNERS` human review, must set `"verified_maintainer": false`, and fail CI if any existing file is modified, deleted, or renamed, or if any symlink or file outside `runs/<suite>/<kind>/<model>/<run>.json` is touched.
5. **Outlier-resistant aggregation & immutable SLSA releases:** Community runs are aggregated with medians and explicit sample counts (`n`) alongside `verified_maintainer_runs`. Workflow actions are pinned to 40-character commit SHAs, and releases are immutable and signed with GitHub OIDC SLSA v1 build-provenance attestations.

## Verifying a Downloaded Leaderboard Bundle

```sh
sha256sum -c SHA256SUMS

gh attestation verify leaderboard-v1.json \
  --repo TunedChaos/locaility-benchmarks \
  --signer-workflow TunedChaos/locaility-benchmarks/.github/workflows/publish-leaderboard.yml \
  --source-ref refs/heads/main \
  --deny-self-hosted-runners
```
