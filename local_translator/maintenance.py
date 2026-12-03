"""Remove LAT-managed downloads after the installer receives an explicit opt-out."""

from __future__ import annotations

import errno
from fnmatch import fnmatchcase
from pathlib import Path
import re
import zipfile

from .catalog import MODEL_VARIANTS, RUNTIME_ASSETS


def _remove_empty(directory: Path) -> None:
    try:
        directory.rmdir()
    except OSError as error:
        if error.errno not in (errno.ENOENT, errno.ENOTEMPTY, errno.EEXIST):
            raise


def _clear_runtime_files(release: Path, archives: set[Path]) -> None:
    # The cache describes precisely which paths were installed. When users
    # have discarded it, remove recognizable runtime binaries only.
    members: set[tuple[str, int]] = set()
    for archive in archives:
        if archive.resolve() != archive or not archive.is_file() or not zipfile.is_zipfile(archive):
            continue
        with zipfile.ZipFile(archive) as bundle:
            members.update((info.filename.casefold(), info.file_size) for info in bundle.infolist())
    binaries = ("llama*.exe", "llama*.dll", "ggml*.dll", "mtmd*.dll", "cudart64_*.dll",
                "cublas64_*.dll", "cublaslt64_*.dll", "gguf-*.exe")
    def clear(directory: Path) -> None:
        for path in directory.iterdir():
            if path.resolve() != path:
                continue
            if path.is_dir():
                clear(path)
            elif ((path.relative_to(release).as_posix().casefold(), path.stat().st_size) in members or
                  any(fnmatchcase(path.name.casefold(), pattern) for pattern in binaries)):
                path.unlink()
        _remove_empty(directory)
    clear(release)


def purge_runtime_data(root: Path) -> None:
    if not root.is_absolute() or root == Path(root.anchor) or root.resolve() != root:
        raise ValueError("数据目录必须为实际的绝对目录，不能是卷根目录或链接")
    models, downloads, logs = (root / name for name in ("models", "downloads", "logs"))
    runtime = root / "runtime" / "llama.cpp"
    directories = [models, downloads, logs, runtime, runtime.parent]
    for directory in directories:
        if directory.resolve() != directory:
            raise ValueError(f"无法清理链接目录 {directory}")
    releases = [path for path in runtime.iterdir() if re.fullmatch(r"b\d+", path.name)] if runtime.exists() else []
    for release in releases:
        if release.resolve() != release or not release.is_dir():
            raise ValueError(f"无法清理运行时目录 {release}")

    archives = {downloads / (asset.name + ".zip") for assets in RUNTIME_ASSETS.values() for asset in assets}
    for release in releases:
        _clear_runtime_files(release, archives)
    assets = [models / model.filename for model in MODEL_VARIANTS] + list(archives)
    for asset in assets:
        for suffix in ("", ".part", ".sha256"):
            asset.with_name(asset.name + suffix).unlink(missing_ok=True)
    for logfile in (logs / "translator.log", root / "translator.log"):
        logfile.unlink(missing_ok=True)
    if root.name == ".lat-runtime":
        directories.append(root)
    for directory in directories:
        _remove_empty(directory)
