# Attributions, Data Sources & Legal Disclaimers

`TunedChaos/locaility-benchmarks` is maintained by Tuned Chaos LLC and community contributors under a dual-license split (CC0 1.0 Universal for `runs/**/*.json`, `schema/**/*.json`, and compiled `dist/leaderboard-v1.json`; MIT License for validation, test, and compilation scripts under `scripts/`; see [LICENSE](LICENSE)).

## Benchmark Methodology & Contributor Attributions

- **LocAIlity Deterministic Benchmark Suites (`TunedChaos/locaility`):** Run records under `runs/` measure pass rates, token throughput (`pp_tok_s`, `tg_tok_s`), time-to-first-token (`ttft_ms`), and optional physical wall-power energy (`W`, `Wh`, `J/tok`) across versioned task suites (`schema/suites.json`).
- **Community & Maintainer Contributors:** All scrubbed, numbers-only benchmark submissions are contributed voluntarily under CC0 1.0 Universal with hardware details anonymized to coarse brackets (`gpu-24g`, `gpu-8g`, `unified-32g`, `cpu-only`, etc.) and zero prompt/output text or personal utility tariffs.

## Trademarks & Non-Affiliation

All third-party model names, hardware classes, inference runtimes (such as `llama.cpp`, `mlx-lm`, and `vLLM`), and cloud provider identifiers appearing in benchmark run filenames or `leaderboard-v1.json` are trademarks of their respective owners. Their appearance in empirical benchmark results is strictly nominative and factual and implies no affiliation, sponsorship, or endorsement.

## Disclaimer of Warranty & Limitation of Liability

All benchmark measurements, energy estimates, reference electricity calculations (`$0.16/kWh` USD baseline), and leaderboard rankings are provided "AS IS" for informational comparison only, without warranty of any kind. Real-world throughput, accuracy, power draw, and cloud API costs vary by workload, quantization, driver version, ambient thermal conditions, and provider pricing changes. Neither Tuned Chaos LLC nor contributors host or redistribute third-party model weights, and neither shall be liable for any purchasing, deployment, API spend, or licensing decisions made in reliance on this dataset.
