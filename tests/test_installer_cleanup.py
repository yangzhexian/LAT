import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from local_translator.catalog import MODEL_VARIANTS
from local_translator.maintenance import purge_runtime_data


class InstallerCleanupTests(unittest.TestCase):
    def test_custom_root_only_removes_managed_assets_and_can_retry(self):
        with TemporaryDirectory() as temp:
            root = Path(temp).resolve() / "my data"
            model = "models/" + MODEL_VARIANTS[-1].filename
            managed = [model, model + ".part", model + ".sha256", "downloads/llama-server.zip",
                       "downloads/cuda-runtime.zip.part", "runtime/llama.cpp/b10545/llama-server.exe",
                       "logs/translator.log", "translator.log"]
            retained = ["notes.txt", "models/private.gguf", "downloads/other.zip", "logs/personal.log",
                        "runtime/other/config.ini", "runtime/llama.cpp/b2023/notes.txt",
                        "runtime/llama.cpp/b10545/personal.gguf"]
            for name in managed + retained:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"fixture")
            purge_runtime_data(root)
            purge_runtime_data(root)
            self.assertTrue(all(not (root / name).exists() for name in managed))
            self.assertTrue(all((root / name).read_bytes() == b"fixture" for name in retained))

    def test_rejects_ambiguous_roots(self):
        for root in (Path("."), Path.cwd().anchor):
            with self.subTest(root=root), self.assertRaises(ValueError):
                purge_runtime_data(Path(root))

    def test_does_not_follow_redirected_model_folder(self):
        with TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            root, other = base / "LAT", base / "outside"
            root.mkdir()
            other.mkdir()
            sentinel = other / MODEL_VARIANTS[0].filename
            sentinel.write_bytes(b"retain")
            link = root / "models"
            if os.name == "nt":
                import _winapi
                _winapi.CreateJunction(str(other), str(link))
            else:
                link.symlink_to(other, target_is_directory=True)
            with self.assertRaises(ValueError):
                purge_runtime_data(root)
            self.assertEqual(sentinel.read_bytes(), b"retain")
