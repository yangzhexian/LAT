from __future__ import annotations

from dataclasses import dataclass


MODEL_ID = "hy-mt2-7b:q6_k"
MODEL_FILENAME = "HY-MT2-7B-Q6_K.gguf"
MODEL_SIZE = 6_164_482_720
MODEL_SHA256 = "88ef0aba59952a4cfe4be36cb5baf797dbb370bc60e9dcbd7297036021e52831"
INDEX_TRANSLATE_ID = "index-translate-9b:q4_k_m"
INDEX_NATIVELONG_ID = "index-nativelong-9b-v1.1:q4_k_m"


@dataclass(frozen=True)
class DownloadAsset:
    name: str
    url: str
    sha256: str
    size: int | None = None


@dataclass(frozen=True)
class ModelVariant:
    """A directly deployable, checksum-verified GGUF variant."""

    id: str
    parameter_size: str
    quantization: str
    filename: str
    size: int
    sha256: str
    recommended_vram_gib: float
    quality_rank: int | None
    repo: str
    family: str = "Hy-MT2"
    revision: str = "main"
    use_case: str = ""
    modelscope_revision: str | None = None
    version: str = ""

    @property
    def label(self) -> str:
        model = f"{self.family} {self.version}" if self.version else self.family
        return f"{model} {self.parameter_size} ({self.quantization})"

    @property
    def assets(self) -> tuple[DownloadAsset, ...]:
        hf_path = f"{self.repo}/resolve/{self.revision}/{self.filename}?download=true"
        primary = f"https://hf-mirror.com/{hf_path}"
        if self.modelscope_revision:
            primary = f"https://modelscope.cn/models/{self.repo}/resolve/{self.modelscope_revision}/{self.filename}"
        return tuple(DownloadAsset(self.filename, url, self.sha256, self.size)
                     for url in (primary, f"https://huggingface.co/{hf_path}"))


MODEL_VARIANTS: tuple[ModelVariant, ...] = (
    ModelVariant(
        "hy-mt2-1.8b:q4_k_m",
        "1.8B",
        "Q4_K_M",
        "Hy-MT2-1.8B-Q4_K_M.gguf",
        1_133_080_448,
        "dc5f44fcf1fa496ee7ad725982c0c8c553a4de00259b53af84c4b89fb0c06699",
        4.0,
        70,
        "tencent/Hy-MT2-1.8B-GGUF",
    ),
    ModelVariant(
        "hy-mt2-1.8b:q6_k",
        "1.8B",
        "Q6_K",
        "Hy-MT2-1.8B-Q6_K.gguf",
        1_474_785_120,
        "d98fe604dec1f28f58f80d7d560f7177e584d3b8e5835862687660e5ff97cb40",
        4.0,
        74,
        "tencent/Hy-MT2-1.8B-GGUF",
    ),
    ModelVariant(
        "hy-mt2-1.8b:q8_0",
        "1.8B",
        "Q8_0",
        "Hy-MT2-1.8B-Q8_0.gguf",
        1_908_528_192,
        "5c3fe0b1408a5ceb0143184ef247b11b579c525f4b02b060e6c851bb76fef1a4",
        5.0,
        78,
        "tencent/Hy-MT2-1.8B-GGUF",
    ),
    ModelVariant(
        "hy-mt2-1.8b:2bit",
        "1.8B",
        "2-bit",
        "Hy-MT2-1.8B-2Bit.gguf",
        600_534_880,
        "dcc33bbae9b28d923c8c76a64f6157840841d26f8774f3dfd770d5fabeeb1cd7",
        2.0,
        55,
        "tencent/Hy-MT2-1.8B-2Bit-GGUF",
    ),
    ModelVariant(
        "hy-mt2-1.8b:1.25bit",
        "1.8B",
        "1.25-bit",
        "Hy-MT2-1.8B-1.25Bit.gguf",
        461_860_800,
        "cc497fe8f033b52b3b8b00a7669e9661435432f9d4cd43f7ed24400c01507a93",
        2.0,
        45,
        "tencent/Hy-MT2-1.8B-1.25Bit-GGUF",
    ),
    ModelVariant(
        "hy-mt2-7b:q4_k_m",
        "7B",
        "Q4_K_M",
        "Hy-MT2-7B-Q4_K_M.gguf",
        4_624_648_896,
        "9f96256500f3fc1ab4d64336b58f52a949a95ad7516b0c229476eef782f9f77b",
        8.0,
        88,
        "tencent/Hy-MT2-7B-GGUF",
    ),
    ModelVariant(
        "hy-mt2-7b:q6_k",
        "7B",
        "Q6_K",
        "HY-MT2-7B-Q6_K.gguf",
        MODEL_SIZE,
        MODEL_SHA256,
        10.0,
        94,
        "tencent/Hy-MT2-7B-GGUF",
    ),
    ModelVariant(
        "hy-mt2-7b:q8_0",
        "7B",
        "Q8_0",
        "HY-MT2-7B-Q8_0.gguf",
        7_981_928_896,
        "58b3ad55dd6f6fa08c695cddc34fb5f8f708a844f78ae10508071914b0ed67c0",
        13.0,
        100,
        "tencent/Hy-MT2-7B-GGUF",
    ),
    ModelVariant(
        id=INDEX_TRANSLATE_ID,
        parameter_size="9B",
        quantization="Q4_K_M",
        filename="Index-Translate-9B.Q4_K_M.gguf",
        size=5_780_090_304,
        sha256="9cc6758b0007f4cbf42ea3400768cbff91ae74ef8d640e467158348426d33713",
        recommended_vram_gib=10.0,
        quality_rank=None,
        repo="IndexTeam/Index-Translate-9B-GGUF",
        family="Index-Translate",
        revision="645939fbab839a656f1bc39975a872bc8ad749f8",
        use_case="通用文本、术语与格式约束",
        modelscope_revision="e86ec8b733c331ee393e3cd6b5fa732f8ae0b087",
    ),
    ModelVariant(
        id=INDEX_NATIVELONG_ID,
        version="v1.1",
        parameter_size="9B",
        quantization="Q4_K_M",
        filename="Index-Nailong-9B.Q4_K_M.gguf",
        size=5_629_108_800,
        sha256="8ae7b1b66f52a854a3bfb65fff30ffc6bbda6db071b3c4d98972c2a3e61525f7",
        recommended_vram_gib=10.0,
        quality_rank=None,
        repo="IndexTeam/Index-Nailong-9B-GGUF",
        family="Index-NativeLong",
        revision="6a495efa273b70f41ac94ce649b1bdb2465dc520",
        use_case="论文、章节与长文翻译",
        modelscope_revision="6587c532378a6c441a70e3080e1ded17a0cfb1ec",
    ),
)

MODEL_CATALOG = {variant.id: variant for variant in MODEL_VARIANTS}


def model_display_name(model: str) -> str:
    variant = MODEL_CATALOG.get(model)
    return variant.label if variant else model


def get_model_variant(model_id: str | None = None) -> ModelVariant:
    return MODEL_CATALOG.get(model_id or MODEL_ID, MODEL_CATALOG[MODEL_ID])


def model_options() -> list[dict[str, object]]:
    return [
        {
            "id": variant.id,
            "label": variant.label,
            "family": variant.family,
            "use_case": variant.use_case,
            "parameter_size": variant.parameter_size,
            "quantization": variant.quantization,
            "filename": variant.filename,
            "size_bytes": variant.size,
            "size_gib": round(variant.size / (1024**3), 2),
            "recommended_vram_gib": variant.recommended_vram_gib,
            "quality_rank": variant.quality_rank,
        }
        for variant in MODEL_VARIANTS
    ]


# Backward-compatible exports for callers that still refer to the default model.
MODEL_ASSETS = get_model_variant(MODEL_ID).assets

RUNTIME_ASSETS: dict[str, tuple[DownloadAsset, ...]] = {
    "cuda-13.3": (
        DownloadAsset(
            "llama-server",
            "https://github.com/ggml-org/llama.cpp/releases/download/b10545/llama-b10545-bin-win-cuda-13.3-x64.zip",
            "59e053f64837d6da766708272f6b814ddcf8286acf39e3a4632fcc535a3fa1b5",
        ),
        DownloadAsset(
            "cuda-runtime",
            "https://github.com/ggml-org/llama.cpp/releases/download/b10545/cudart-llama-bin-win-cuda-13.3-x64.zip",
            "1462a050eb4c684921ba51dcc4cc488a036674c3e73e9945ee705b854808d03e",
        ),
    ),
    "cuda-12.4": (
        DownloadAsset(
            "llama-server",
            "https://github.com/ggml-org/llama.cpp/releases/download/b10545/llama-b10545-bin-win-cuda-12.4-x64.zip",
            "7caaceb18f9b3af89ff06482f6142c68d2fe384e1f55a352a129fdeb41529121",
        ),
        DownloadAsset(
            "cuda-runtime",
            "https://github.com/ggml-org/llama.cpp/releases/download/b10545/cudart-llama-bin-win-cuda-12.4-x64.zip",
            "8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6",
        ),
    ),
}
