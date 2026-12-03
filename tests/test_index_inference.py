import json
import unittest
from unittest.mock import Mock, patch

from local_translator.catalog import INDEX_NATIVELONG_ID, INDEX_TRANSLATE_ID
from local_translator.config import Settings
from local_translator.engine import TranslationEngine
from local_translator.llama_client import LlamaServerClient
from local_translator.prompts import TranslationInput, build_translation_prompt
from local_translator.quality import protect_text, restore_tokens
from local_translator.segments import split_at_protected_spans, split_source


def stream_reply(result):
    event = {"choices": [{"delta": {"content": result}, "finish_reason": "stop"}]}
    yield ("data: " + json.dumps(event)).encode()
    yield b"data: [DONE]"


class IndexInferenceTests(unittest.TestCase):
    def test_nested_url_and_math_literals_survive_planning_and_index_recovery(self):
        source = "See <https://semver.org/>. Keep `$x$`, __LAT_FORMULA_0__ and ⟦KEEP_1⟧."
        protected = protect_text(source)
        self.assertIn("<https://semver.org/>", protected.tokens.values())
        self.assertIn("`$x$`", protected.tokens.values())
        self.assertEqual(restore_tokens(protected.protected, protected), source)
        self.assertEqual("".join(split_source(source, 20)), source)
        self.assertEqual("".join(split_at_protected_spans(source)), source)

    def engine_for(self, model):
        manager = Mock()
        settings = Settings(model_name=model)
        upstream = LlamaServerClient("http://localhost:1", settings)
        manager.serving_model.side_effect = upstream.resolve_model
        manager.ensure_server.return_value = upstream
        manager.require_ready_server.return_value = upstream
        return TranslationEngine(settings, manager)

    def test_index_constrained_request_sends_greedy_options_and_restores_tokens(self):
        body = {"text": "Keep $x$ fixed.", "target_language": "zh", "glossary": {"fixed": "固定"}}
        engine = self.engine_for(INDEX_TRANSLATE_ID)
        with patch("local_translator.llama_client.stream_lines", return_value=stream_reply("保持 __LAT_FORMULA_0__ 固定。")) as call:
            result = engine.translate(body)
        self.assertEqual(result.text, "保持 $x$ 固定。")
        payload = json.loads(call.call_args.args[1])
        self.assertEqual(payload["temperature"], 0)
        self.assertEqual(payload["repeat_penalty"], 1)
        self.assertEqual(payload["chat_template_kwargs"], {"enable_thinking": False})
        self.assertEqual(payload["model"], INDEX_TRANSLATE_ID)
        self.assertTrue(payload["stream"])
        prompt = payload["messages"][0]["content"]
        self.assertIn("[Source]\nKeep __LAT_FORMULA_0__ fixed.", prompt)
        self.assertIn("fixed => 固定", prompt)
        self.assertNotIn("$x$", prompt)

    def test_nativelong_groups_sections_and_recovers_from_missing_paragraph(self):
        engine = self.engine_for(INDEX_NATIVELONG_ID)
        body = {"text": "First paragraph.\r\n\r\nSecond paragraph.", "source_language": "en", "target_language": "zh"}
        with patch("local_translator.llama_client.stream_lines",
                   side_effect=[stream_reply("第一段。"), stream_reply("第一段。"),
                                stream_reply("第一段。"), stream_reply("第二段。")]) as call:
            events = list(engine.translate_stream(body))
        self.assertEqual(events[0]["total_chunks"], 1)
        self.assertEqual(events[-1]["total_chunks"], 2)
        self.assertEqual(events[-1]["translation"], "第一段。\r\n\r\n第二段。")
        self.assertEqual([e["translation"] for e in events if e["type"] == "segment_complete"], ["第一段。\r\n\r\n", "第二段。"])
        first = json.loads(call.call_args_list[0].args[1])
        self.assertIn("英文文本翻译成中文", first["messages"][0]["content"])
        self.assertIn(body["text"], first["messages"][0]["content"])
        self.assertEqual(first["chat_template_kwargs"], {"enable_thinking": False})
        # A new heading starts another section even when both fit one window.
        self.assertEqual(split_source("Intro.\n\n# Result\n\nBody.", 2048, group_paragraphs=True),
                         ["Intro.\n\n", "# Result\n\nBody."])

    def test_auto_and_other_language_pairs_keep_requested_target(self):
        for source, target in [(None, "French"), ("Auto Detect", "Chinese"), ("English", "Japanese")]:
            with self.subTest(source=source, target=target):
                req = TranslationInput("sample", target, source)
                prompt = build_translation_prompt(req, "sample", model=INDEX_NATIVELONG_ID)
                self.assertIn(f"into {target}", prompt)
                self.assertIn("sample", prompt)
                self.assertNotIn("【源文】", prompt)

    def test_prompt_markers_at_start_and_inside_are_rejected_before_display(self):
        markers = ("[Source]", "[Constraints]", "[Hard Constraint]", "【约束要求】", "【源文】")
        for marker in markers:
            for raw in (marker + "\n结果", "中间" + marker + "结果"):
                with self.subTest(marker=marker, raw=raw):
                    engine = self.engine_for(INDEX_TRANSLATE_ID)
                    with patch("local_translator.llama_client.stream_lines",
                               side_effect=[stream_reply(raw), stream_reply("结果")]):
                        events = list(engine.translate_stream({"text": "Result", "target_language": "zh"}))
                    self.assertTrue(any(e.get("type") == "retry" and "prompt_leak" in e["issues"] for e in events))
                    self.assertEqual([e["translation"] for e in events if e["type"] == "segment_complete"], ["结果"])

    def test_duplicate_code_reference_retries_with_literal_then_splits_only_failed_span(self):
        engine = self.engine_for(INDEX_TRANSLATE_ID)
        source = "Form a `comparator set`, which is satisfied by the intersection."
        replies = [
            stream_reply("构成 ⟦KEEP_0⟧，该 ⟦KEEP_0⟧ 取交集。"),
            stream_reply("构成一个集合，取交集。"),
            stream_reply("形成一个"), stream_reply("，其中各条件取交集。"),
        ]
        with patch("local_translator.llama_client.stream_lines", side_effect=replies) as call:
            events = list(engine.translate_stream({"text": source, "target_language": "zh"}))
        retry = json.loads(call.call_args_list[1].args[1])["messages"][0]["content"]
        self.assertTrue(retry.endswith(source))
        self.assertEqual(events[-1]["translation"], "形成一个 `comparator set`，其中各条件取交集。")
        self.assertEqual(events[-1]["completed_chars"], len(source))
        self.assertEqual(call.call_count, 4)

    def test_source_owned_wrapper_can_appear_once_including_inside_protected_code(self):
        engine = self.engine_for(INDEX_NATIVELONG_ID)
        source = "Use [Source] with `【源文】`."
        # The first attempt adds an extra copy of a literal contained in source
        # code. The valid retry keeps both real markers and the code fence.
        with patch("local_translator.llama_client.stream_lines",
                   side_effect=[stream_reply("[Source] ⟦KEEP_0⟧ 【源文】"), stream_reply("使用 [Source] 和 ⟦KEEP_0⟧。")]):
            events = list(engine.translate_stream({"text": source, "target_language": "zh"}))
        self.assertEqual(events[-1]["translation"], "使用 [Source] 和 `【源文】`。")
        self.assertTrue(any("prompt_leak" in e.get("issues", []) for e in events))

    def test_selection_is_served_in_separate_paragraphs(self):
        for model, origin in ((INDEX_NATIVELONG_ID, "selection"), (INDEX_TRANSLATE_ID, "workspace")):
            with self.subTest(model=model):
                body = {"text": "one\n\ntwo", "target_language": "Chinese", "_request_source": origin}
                engine = self.engine_for(model)
                with patch("local_translator.llama_client.stream_lines",
                           side_effect=[stream_reply("一"), stream_reply("二")]):
                    events = list(engine.translate_stream(body))
                self.assertEqual(events[0]["total_chunks"], 2)
                self.assertEqual(events[-1]["translation"], "一\n\n二")
