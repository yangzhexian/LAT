import hashlib
import tempfile
import urllib.error
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import Mock, patch

from local_translator.catalog import DownloadAsset, INDEX_NATIVELONG_ID, INDEX_TRANSLATE_ID, MODEL_CATALOG, get_model_variant
from local_translator.config import Settings
from local_translator.engine import TranslationEngine, TranslationRequestError
from local_translator.errors import LlamaError, ModelNotReadyError
from local_translator.runtime import LlamaCppProcessManager
from local_translator.llama_client import LlamaServerClient


class FakeResponse:
    status = 200

    def __init__(self, payload: bytes):
        self.payload = payload
        self.headers = {"Content-Length": str(len(payload))}
        self.reads = 0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, _size: int) -> bytes:
        if self.reads:
            return b""
        self.reads += 1
        return self.payload


class RuntimeDownloadTests(unittest.TestCase):
    def test_catalog_labels_place_parameters_before_parenthesized_quantization(self):
        for variant in MODEL_CATALOG.values():
            self.assertTrue(variant.label.endswith(f" {variant.parameter_size} ({variant.quantization})"))
        self.assertEqual(MODEL_CATALOG["hy-mt2-7b:q6_k"].label, "Hy-MT2 7B (Q6_K)")
        self.assertEqual(MODEL_CATALOG[INDEX_NATIVELONG_ID].label, "Index-NativeLong v1.1 9B (Q4_K_M)")

    def test_document_plan_and_resume_follow_running_model_after_download(self):
        settings = Settings(model_name=INDEX_NATIVELONG_ID)
        engine = TranslationEngine(settings)
        manager = engine.manager
        manager.client = LlamaServerClient("http://127.0.0.1:1", settings)
        manager.owned_process = Mock()
        manager.owned_process.poll.return_value = None
        settings.model_name = INDEX_TRANSLATE_ID
        body = {"text": "First paragraph.\n\nSecond paragraph.", "target_language": "Chinese"}
        stream = engine.translate_stream(body)
        try:
            plan = next(stream)
        finally:
            stream.close()
        self.assertEqual((plan["model"], plan["total_chunks"]), (INDEX_NATIVELONG_ID, 1))
        settings.model_name = "hy-mt2-1.8b:q8_0"
        job = engine._get_job(dict(body, job_id=plan["job_id"]))
        self.assertEqual(job.model, INDEX_NATIVELONG_ID)
        manager.owned_process.poll.return_value = 1
        with self.assertRaises(TranslationRequestError) as raised:
            engine._get_job(dict(body, job_id=job.id))
        self.assertEqual(raised.exception.code, "checkpoint_mismatch")
        new_job = engine._get_job(body)
        self.assertEqual((new_job.model, len(new_job.queue)), (settings.model_name, 2))

    def test_restart_cannot_translate_existing_job_with_newly_configured_model(self):
        settings = Settings(model_name=INDEX_NATIVELONG_ID)
        engine = TranslationEngine(settings)
        engine.manager.client = LlamaServerClient("http://127.0.0.1:1", settings)
        engine.manager.owned_process = Mock()
        engine.manager.owned_process.poll.return_value = None
        settings.model_name = INDEX_TRANSLATE_ID
        replacement = LlamaServerClient("http://127.0.0.1:2", settings)
        replacement.chat_stream = Mock()
        engine.manager.ensure_server = Mock(return_value=replacement)
        stream = engine.translate_stream({"text": "A whole sentence.", "target_language": "Chinese"})
        plan = next(stream)
        with self.assertRaises(TranslationRequestError) as raised:
            list(stream)
        self.assertEqual(raised.exception.code, "model_mismatch")
        self.assertEqual(engine._jobs[plan["job_id"]].completed, [])
        replacement.chat_stream.assert_not_called()

    def test_install_selection_keeps_running_model_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            settings = Settings(runtime_root=directory)
            loaded_model = settings.model_name
            manager = LlamaCppProcessManager(settings)
            manager.client = LlamaServerClient("http://127.0.0.1:1234", settings)
            manager.client.is_ready = Mock(return_value=True)
            manager.owned_process = Mock()
            manager.owned_process.poll.return_value = None
            manager._server_executable = lambda: Path(directory) / "llama-server.exe"
            manager._verified = lambda *_args: True
            manager._download_model = lambda *_args: iter([])
            selected_model = "hy-mt2-1.8b:q8_0"
            list(manager.install_stream(selected_model))
            self.assertEqual(settings.model_name, selected_model)
            self.assertEqual(manager.ensure_server().resolve_model(), loaded_model)
            status = manager.status()
            self.assertEqual(status["model_configured"], selected_model)
            self.assertEqual(status["active_model"], loaded_model)
            self.assertEqual(status["running_models"][0]["name"], loaded_model)

    def test_ready_only_requires_live_process_and_healthy_client(self):
        manager = LlamaCppProcessManager(Settings())
        manager.ensure_server = Mock()
        with self.assertRaises(ModelNotReadyError):
            manager.require_ready_server()
        manager.owned_process = Mock()
        manager.owned_process.poll.return_value = None
        manager.client = Mock()
        manager.client.is_ready.return_value = False
        with self.assertRaises(ModelNotReadyError):
            manager.require_ready_server()
        manager.client.is_ready.return_value = True
        self.assertIs(manager.require_ready_server(), manager.client)
        manager.owned_process.poll.return_value = 1
        with self.assertRaises(ModelNotReadyError):
            manager.require_ready_server()
        manager.ensure_server.assert_not_called()

    def test_model_download_prefers_hy_mt2_mirror(self):
        assets = get_model_variant().assets

        self.assertTrue(assets[0].url.startswith("https://hf-mirror.com/"))
        self.assertTrue(assets[1].url.startswith("https://huggingface.co/"))

    def test_index_variants_download_from_pinned_sources_and_are_discovered_separately(self):
        variants = (get_model_variant(INDEX_TRANSLATE_ID), get_model_variant(INDEX_NATIVELONG_ID))
        payloads = {variant.id: variant.id.encode() for variant in variants}
        for variant in variants:
            primary, backup = variant.assets
            self.assertRegex(primary.url, r"^https://modelscope\.cn/models/IndexTeam/.+/resolve/[0-9a-f]{40}/")
            self.assertRegex(backup.url, r"^https://huggingface\.co/IndexTeam/.+/resolve/[0-9a-f]{40}/")
            self.assertEqual((primary.name, primary.size, primary.sha256), (backup.name, backup.size, backup.sha256))
        # Exercise real download/verification/discovery with small payloads.
        fixtures = tuple(replace(variant, size=len(payloads[variant.id]),
                                 sha256=hashlib.sha256(payloads[variant.id]).hexdigest()) for variant in variants)
        with tempfile.TemporaryDirectory() as directory, patch.dict(MODEL_CATALOG, {v.id: v for v in fixtures}), \
                patch("local_translator.runtime.MODEL_VARIANTS", fixtures):
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            manager._server_executable = Mock(return_value=Path(directory) / "llama-server.exe")
            for variant in fixtures:
                with patch("local_translator.downloader.urllib.request.urlopen", return_value=FakeResponse(payloads[variant.id])):
                    events = list(manager.install_stream(variant.id))
                self.assertEqual(events[-1]["status"], "complete")
                self.assertEqual(manager.settings.resolved_model_path.name, variant.filename)
            installed = {m["name"]: m["details"]["family"] for m in manager.status()["models"]}
            self.assertEqual(installed, {INDEX_TRANSLATE_ID: "Index-Translate", INDEX_NATIVELONG_ID: "Index-NativeLong"})

    def test_checksum_mismatch_removes_partial_file(self):
        payload = b"corrupt archive"
        asset = DownloadAsset("runtime", "https://example.invalid/runtime.zip", "0" * 64)
        with tempfile.TemporaryDirectory() as directory:
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            destination = Path(directory) / "runtime.zip"
            with patch("local_translator.downloader.urllib.request.urlopen", return_value=FakeResponse(payload)):
                with self.assertRaises(LlamaError):
                    list(manager._download_asset(asset, destination, "runtime"))

            self.assertFalse(destination.with_suffix(".zip.part").exists())

    def test_runtime_progress_uses_response_content_length(self):
        payload = b"runtime archive"
        asset = DownloadAsset("runtime", "https://example.invalid/runtime.zip", hashlib.sha256(payload).hexdigest())
        with tempfile.TemporaryDirectory() as directory:
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            destination = Path(directory) / "runtime.zip"
            with patch("local_translator.downloader.urllib.request.urlopen", return_value=FakeResponse(payload)):
                events = list(manager._download_asset(asset, destination, "runtime"))

        downloading = next(event for event in events if event["status"] == "downloading")
        self.assertEqual(downloading["total_bytes"], len(payload))
        self.assertEqual(downloading["percent"], 100.0)
        self.assertIn("speed_mib_per_second", downloading)

    def test_retries_after_connection_refused_and_resumes(self):
        payload = b"runtime archive after reconnect"
        asset = DownloadAsset("runtime", "https://example.invalid/runtime.zip", hashlib.sha256(payload).hexdigest())
        with tempfile.TemporaryDirectory() as directory:
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            destination = Path(directory) / "runtime.zip"
            responses = [urllib.error.URLError("connection refused"), FakeResponse(payload)]
            with patch("local_translator.downloader.urllib.request.urlopen", side_effect=responses), patch("local_translator.downloader.time.sleep"):
                events = list(manager._download_asset(asset, destination, "runtime"))

            self.assertTrue(destination.exists())
            self.assertIn("retrying", [event["status"] for event in events])
            self.assertEqual(events[-1]["status"], "verified")

    def test_model_source_fallback(self):
        with tempfile.TemporaryDirectory() as directory:
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            destination = Path(directory) / "HY-MT2-7B-Q6_K.gguf"
            fallback_events = iter([
                {"type": "download", "phase": "model", "status": "verified", "percent": 100.0},
            ])
            with patch.object(manager, "_download_asset", side_effect=[LlamaError("Hugging Face unavailable"), fallback_events]):
                events = list(manager._download_model(destination, 1, 1))

        self.assertEqual(events[0]["status"], "switching_source")
        self.assertEqual(events[1]["status"], "verified")

    def test_install_stream_emits_complete_only_after_model_verification(self):
        with tempfile.TemporaryDirectory() as directory:
            manager = LlamaCppProcessManager(Settings(runtime_root=directory))
            manager._server_executable = lambda: Path(directory) / "llama-server.exe"
            manager._download_model = lambda *_args: iter([
                {"type": "download", "phase": "model", "status": "verified", "percent": 100.0},
            ])
            manager._verified = lambda *_args: True
            events = list(manager.install_stream())

        self.assertEqual(events[-1]["status"], "complete")
        self.assertEqual(events[-1]["file_count"], 3)
if __name__ == "__main__":
    unittest.main()
