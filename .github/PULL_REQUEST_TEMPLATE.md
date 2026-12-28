## Benchmark Run Submission

- **Suite version:** (e.g. `ab-v0.11`)
- **Kind:** `local` / `cloud` / `hybrid`
- **Model ID & quantization:** (e.g. `qwen3.5-35b-a3b`, `Q4_K_M`)
- **Hardware bracket & backend:** (e.g. `gpu-24g`, `vulkan`)

### Security & Integrity Checklist

- [ ] PR only **adds** new run file(s) under `runs/<suite_version>/<kind>/<model-slug>/<run-id>.json`.
- [ ] Payload is numbers-only (zero prompts, zero model outputs, zero error logs, zero home paths/IPs/tokens).
- [ ] `"verified_maintainer"` is `false` (for community submissions).
- [ ] Local validation passed: `npm run validate && npm test && npm run build:check`.
