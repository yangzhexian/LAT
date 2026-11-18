"""Run the beta.10 comparison through LAT, using an isolated server per installed model."""

import argparse
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_translator.catalog import MODEL_CATALOG
from local_translator.config import Settings
from local_translator.engine import TranslationEngine
from local_translator.quality import protect_text


def samples():
    markdown = (ROOT / "tests/fixtures/prompt-leak-source.md").read_text(encoding="utf-8")
    math = (ROOT / "docs/acceptance/latex-sample.txt").read_text(encoding="utf-8")
    return {
        "markdown": ("English", "Chinese", markdown.strip(), {}),
        "formula": ("English", "Chinese", math.strip(), {}),
        "methods": ("Chinese", "English",
                    "我们没有假设噪声在各天线之间独立。只有在给定信道矩阵之后，两个残差项才不相关；不相关本身并不能推出独立。"
                    "表 2 报告的是 400 条轨迹的中位数，而阴影区域覆盖第 10 至第 90 百分位数。", {}),
        "selection": ("English", "Chinese", "The estimate is biased low, even though the sensor is unbiased.", {}),
        "glossary": ("Chinese", "English",
                     "本文将步长定义为接受更新后实际移动的距离。步长减半并不意味着残差也减半。"
                     "若试探步未获接受，则继续使用上一轮的曲率校正。",
                     {"glossary": {"步长": "step length", "曲率校正": "curvature correction"}}),
        "cross-paragraph": ("Chinese", "English",
                            "称接受校正前的估计为初估计，称随后用于下一轮迭代的估计为工作估计。为便于比较，两个估计共用同一个随机种子。\n\n"
                            "在第一组实验中，后者的方差略低。这个差异仅在剔除未收敛的轨迹后才出现，因此不能据此声称校正对所有轨迹均有帮助。\n\n"
                            "在第二组实验中，我们保留了这些轨迹。此时，工作估计和初估计的方差之差落在数值误差范围内。", {}),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=MODEL_CATALOG, required=True)
    parser.add_argument("--data-root", type=Path, required=True, help="Existing LAT data directory with verified weights and runtime")
    parser.add_argument("--output", type=Path, required=True, help="New JSONL result file")
    parser.add_argument("--long-only", action="store_true", help="Translate the installed semver README as a separate long-document check")
    args = parser.parse_args()
    cases = samples()
    if args.long_only:
        text = (ROOT / "node_modules/semver/README.md").read_text(encoding="utf-8").strip()
        if len(text) < 16_000:
            raise ValueError("Long-text fixture must be at least 16,000 characters")
        cases = {"long-markdown": ("English", "Chinese", text, {})}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    settings = Settings(runtime_root=str(args.data_root.resolve()), model_name=args.model,
                        log_file=str(args.output.with_suffix(".server.log").resolve()))
    engine = TranslationEngine(settings)
    failed = False
    with args.output.open("x", encoding="utf-8") as output:
        try:
            engine.manager.ensure_server()
            for name, (source, target, text, extra) in cases.items():
                record = dict(case=name, model=args.model, source=source, target=target, text=text, **extra)
                started = time.perf_counter()
                attempts = 0
                try:
                    for event in engine.translate_stream(dict(text=text, source_language=source, target_language=target,
                                                              require_ready=True, **extra)):
                        if event["type"] == "attempt":
                            attempts += 1
                        elif event["type"] == "segment_complete" and "first_valid_s" not in record:
                            record["first_valid_s"] = round(time.perf_counter() - started, 3)
                        elif event["type"] == "complete":
                            record.update(translation=event["translation"], chunks=event["total_chunks"],
                                          issues=event["quality_issues"])
                    if not record.get("translation"):
                        raise RuntimeError("Translation ended without a completed result")
                    if args.long_only:
                        translation = record["translation"]
                        literals = protect_text(text).tokens.values()
                        record["protected_spans"] = len(literals)
                        record["mismatched_literals"] = [
                            literal for literal in sorted(set(literals))
                            if text.count(literal) != translation.count(literal)
                        ]
                        record["unexpected_markers"] = [
                            marker for marker in ("⟦KEEP_", "__LAT_FORMULA_")
                            if translation.count(marker) > text.count(marker)
                        ]
                        if record["mismatched_literals"] or record["unexpected_markers"]:
                            raise RuntimeError("Long translation did not preserve protected literals")
                except Exception as exc:
                    record["error"] = str(exc)
                    failed = True
                record.update(seconds=round(time.perf_counter() - started, 3), attempts=attempts)
                output.write(json.dumps(record, ensure_ascii=False) + "\n")
                output.flush()
                print(name, record.get("error", "complete"), record["seconds"], flush=True)
        finally:
            engine.manager.shutdown()
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
