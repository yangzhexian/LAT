from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from .catalog import INDEX_NATIVELONG_ID, INDEX_TRANSLATE_ID

LANGUAGE_NAMES: dict[str, str] = {
    "zh": "Chinese",
    "zh-cn": "Simplified Chinese",
    "zh-hans": "Simplified Chinese",
    "zh-hant": "Traditional Chinese",
    "en": "English",
    "ja": "Japanese",
    "ko": "Korean",
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese",
    "ru": "Russian",
    "ar": "Arabic",
    "it": "Italian",
    "tr": "Turkish",
    "vi": "Vietnamese",
    "th": "Thai",
    "id": "Indonesian",
    "ms": "Malay",
    "hi": "Hindi",
    "pl": "Polish",
    "nl": "Dutch",
    "uk": "Ukrainian",
    "he": "Hebrew",
    "cs": "Czech",
    "fa": "Persian",
    "yue": "Cantonese",
    "中文": "Chinese",
    "简体中文": "Simplified Chinese",
    "繁体中文": "Traditional Chinese",
    "英语": "English",
    "日语": "Japanese",
    "韩语": "Korean",
    "法语": "French",
    "德语": "German",
    "西班牙语": "Spanish",
    "葡萄牙语": "Portuguese",
    "俄语": "Russian",
    "阿拉伯语": "Arabic",
    "意大利语": "Italian",
    "越南语": "Vietnamese",
}

_LANGUAGE_ALIASES = sorted(
    {alias for alias in LANGUAGE_NAMES} | {value for value in LANGUAGE_NAMES.values()},
    key=len,
    reverse=True,
)


def normalize_language(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    candidate = value.strip().strip("`'\"[](){} ")
    if not candidate:
        return None
    return LANGUAGE_NAMES.get(candidate.lower(), LANGUAGE_NAMES.get(candidate, candidate))


def _message_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        parts: list[str] = []
        for part in value:
            if isinstance(part, str):
                parts.append(part)
            elif isinstance(part, dict) and isinstance(part.get("text"), str):
                parts.append(part["text"])
        return "".join(parts)
    return ""


def infer_target_language(text: str) -> str | None:
    lowered = text.lower()
    # Prefer the language occurring after a target/into/to marker.
    markers = (
        r"(?:target\s+language|target|translate(?:d)?\s+(?:into|to)|into|to)\s*[:=：]?\s*",
        r"(?:目标语言|翻译(?:为|成|到|至))\s*[:：]?\s*",
    )
    for marker in markers:
        match = re.search(marker, lowered, flags=re.IGNORECASE)
        if not match:
            continue
        tail = text[match.end() : match.end() + 50]
        for language in _LANGUAGE_ALIASES:
            if re.match(r"\s*[`'\"\[({]?" + re.escape(language) + r"\b", tail, flags=re.IGNORECASE):
                return normalize_language(language)

    # Some clients send `target_lang: English` or just `翻译成中文`.
    for language in _LANGUAGE_ALIASES:
        if re.search(r"(?:target[_ -]?lang|to|into|翻译成|翻译为)\s*[:=：]?\s*" + re.escape(language), lowered, re.I):
            return normalize_language(language)
    return None


def extract_source_text(content: str) -> str:
    """Extract source from common OpenAI translator prompt wrappers."""
    if not content:
        return ""
    patterns = (
        r"(?:\[source text\]|\[待翻译文本\]|〖待翻译文本〗|文本输入|text to translate)\s*[:：]?\s*\n?",
        r"(?:source text|待翻译文本)\s*[:：]\s*",
    )
    for pattern in patterns:
        matches = list(re.finditer(pattern, content, flags=re.IGNORECASE))
        if matches:
            extracted = content[matches[-1].end() :].strip()
            extracted = re.split(
                r"\n\s*(?:\[end source text\]|\[translation\]|translation\s*:|译文\s*[:：])",
                extracted,
                maxsplit=1,
                flags=re.IGNORECASE,
            )[0]
            return _strip_code_fence(extracted.strip())
    # A number of OpenAI-compatible clients put the instruction and source in
    # the same user message, e.g. `Translate into English:\n你好`. Remove the
    # instruction line instead of translating it as part of the source.
    lines = content.strip().splitlines()
    if len(lines) > 1 and infer_target_language(lines[0]) is not None:
        return _strip_code_fence("\n".join(lines[1:]).strip())
    return _strip_code_fence(content.strip())


def _strip_code_fence(value: str) -> str:
    match = re.fullmatch(r"```[^\n]*\n(.*?)\n?```", value, flags=re.DOTALL)
    return match.group(1) if match else value


@dataclass
class TranslationInput:
    source_text: str
    target_language: str
    source_language: str | None = None
    style: str | None = None
    glossary: list[tuple[str, str]] | None = None


def parse_translation_input(body: dict[str, Any], default_target: str = "") -> TranslationInput:
    explicit_target = (
        body.get("target_language")
        or body.get("target_lang")
        or body.get("to")
        or body.get("target")
    )
    target = normalize_language(explicit_target)
    messages = body.get("messages")
    message_items = messages if isinstance(messages, list) else []
    all_messages = "\n".join(
        _message_text(item.get("content"))
        for item in message_items
        if isinstance(item, dict)
    )
    if target is None:
        target = infer_target_language(all_messages)
    if target is None:
        target = normalize_language(default_target)
    if target is None:
        raise ValueError(
            "无法从请求中识别目标语言；请在请求中加入 target_language，或让提示词包含“translate into English/翻译成中文”"
        )

    explicit_source = body.get("text") or body.get("source_text") or body.get("input")
    source = _message_text(explicit_source)
    if not source and message_items:
        user_contents = [
            _message_text(item.get("content"))
            for item in message_items
            if isinstance(item, dict) and item.get("role") in {"user", "developer"}
        ]
        source = extract_source_text(user_contents[-1] if user_contents else all_messages)
    source = source.strip()
    if not source:
        raise ValueError("待翻译文本为空")

    source_language = normalize_language(
        body.get("source_language") or body.get("source_lang") or body.get("from")
    )
    style = body.get("style") or body.get("target_style")
    if not isinstance(style, str) or not style.strip():
        style = None
    glossary = body.get("glossary") or body.get("terminology")
    normalized_glossary: list[tuple[str, str]] = []
    if isinstance(glossary, dict):
        normalized_glossary = [(str(key), str(value)) for key, value in glossary.items()]
    elif isinstance(glossary, list):
        for item in glossary:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                normalized_glossary.append((str(item[0]), str(item[1])))
            elif isinstance(item, dict) and "source" in item and "target" in item:
                normalized_glossary.append((str(item["source"]), str(item["target"])))

    return TranslationInput(
        source_text=source,
        target_language=target,
        source_language=source_language,
        style=style,
        glossary=normalized_glossary or None,
    )


def _index_prompt(request: TranslationInput, source: str, native_long: bool, retry: bool) -> str:
    target = request.target_language
    requirements = []
    if "__LAT_FORMULA_" in source or "⟦KEEP_" in source:
        requirements.append("Preserve each placeholder exactly once, with its spelling and punctuation unchanged.")
    if request.glossary:
        requirements.append("Use this glossary: " + "; ".join(f"{a} => {b}" for a, b in request.glossary) + ".")
    if request.style:
        requirements.append("Use this translation style: " + request.style + ".")

    # Adapt the four upstream Nailong document templates to technical prose.
    # Auto-detect and other language pairs use v1.1's general translation ability.
    names = {"Chinese": "中文", "English": "英文", "Japanese": "日文",
             "Simplified Chinese": "简体中文", "Traditional Chinese": "繁体中文"}
    source_name = names.get(request.source_language or "")
    target_name = names.get(target)
    chinese = {"中文", "简体中文", "繁体中文"}
    paired = (source_name in chinese and target_name in {"英文", "日文"}
              or target_name in chinese and source_name in {"英文", "日文"})
    if native_long and paired and not retry:
        instructions = [
            "完整翻译所有内容，不要遗漏、概括、合并或添加内容。",
            "保持人名、地名、称谓和术语在全文中一致。",
            "保持原文的章节、段落、Markdown 格式和内容顺序。",
            *requirements,
        ]
        numbered = "\n".join(f"{n}. {item}" for n, item in enumerate(instructions, 1))
        return (f"请将以下{source_name}文本翻译成{target_name}，并且严格遵循所有约束要求。\n\n"
                f"【约束要求】\n\n{numbered}\n\n只输出译文，不要有任何额外说明。\n\n【源文】\n\n{source}")

    # For simple texts the official Index prompt needs only a target. Use its
    # constrained format for rich content, where the source is a separate field.
    if requirements or "\n" in source or re.search(r"(?:^#{1,6} |\*\*|__|\]\()", source):
        requirements.append("Preserve the Markdown structure, paragraph boundaries and order.")
    if retry:
        requirements.append("Translate the entire source. Return only the translation.")
    if requirements:
        numbered = "\n".join(f"{n}. [Hard Constraint] {item}" for n, item in enumerate(requirements, 1))
        return (f"Please translate the following text into {target} and strictly follow all constraints.\n\n"
                f"[Source]\n{source}\n\n[Constraints]\n{numbered}\n\nOutput only the translation without any explanation.")
    return f"Translate the following text into {target}. Output the translation directly, without any explanation:\n\n{source}"


def index_literal_retry_prompt(request: TranslationInput) -> str:
    # Give the model the actual inline code and URLs so it can resolve adjacent
    # pronouns after a masked attempt duplicated or lost an opaque placeholder.
    constraints = [
        "Copy every inline code span, formula, URL and link destination verbatim, exactly as many times as in the source.",
        "When referring back to such a span, use a pronoun rather than repeating it.",
        "Preserve all Markdown, paragraphs and list items. Translate all surrounding prose.",
    ]
    if request.glossary:
        constraints.append("Use this glossary: " + "; ".join(f"{a} => {b}" for a, b in request.glossary) + ".")
    if request.style:
        constraints.append("Translation style: " + request.style + ".")
    return (f"Translate the following text into {request.target_language}. "
            + " ".join(constraints) + "\nOutput only the translation.\n\n" + request.source_text)


def build_translation_prompt(request: TranslationInput, protected_source: str, *, model: str = "",
                             preserve_formatting: bool = True) -> str:
    if model in (INDEX_TRANSLATE_ID, INDEX_NATIVELONG_ID):
        return _index_prompt(request, protected_source, model == INDEX_NATIVELONG_ID, not preserve_formatting)
    # Hy-MT2's translation-tuned template puts a short instruction before a
    # blank line and the source. Long generic assistant contracts can become
    # translated source, especially with the 1.8B model.
    instructions = []
    if request.glossary:
        instructions.append("Reference translations: " + "; ".join(f"{a} => {b}" for a, b in request.glossary) + ".")
    if request.style:
        instructions.append(f"Translation style: {request.style.strip()}.")
    if re.search(r"__LAT_FORMULA_\d+__|⟦KEEP_\d+⟧", protected_source):
        instructions.append("Keep all __LAT_FORMULA_n__ and ⟦KEEP_n⟧ placeholders unchanged, exactly once.")
    instructions.append(
        f"Translate the following text into {request.target_language}. "
        + ("Preserve Markdown formatting. " if preserve_formatting else "")
        + "Only output the translated result without any additional explanation:"
    )
    return "\n".join(instructions) + "\n\n" + protected_source
