"""Disposable playback derivatives. Never place these in a project's file tree."""

import hashlib
import subprocess
import tempfile
import threading
import time
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

from lib.infra.ffmpeg import ffmpeg_executable, local_file_input

_POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix="studio-preview")
_LOCK = threading.Lock()
_JOBS: dict[Path, Future] = {}


def cache_directory() -> Path:
    return Path(tempfile.gettempdir()) / "shortstudio-preview-v1"


def key(file: Path, quality: str) -> str:
    stat = file.stat()
    return hashlib.sha256(f"{file.resolve()}:{stat.st_size}:{stat.st_mtime_ns}:{quality}".encode()).hexdigest()


def target(file: Path, quality: str) -> Path:
    if quality == "original":
        return file
    return cache_directory() / (key(file, quality) + (".jpg" if quality == "poster" else ".mp4"))


def _prune():
    # Keep recently granted files available for the lifetime of their playback cookie.
    entries = sorted((p.stat().st_mtime, p.stat().st_size, p) for p in cache_directory().iterdir() if p.is_file())
    total = sum(size for _, size, _ in entries)
    for modified, size, path in entries:
        if total <= 2048 * 1024**2 or modified > time.time() - 1900:
            break
        # hard-delete: derived -- Only evict regenerable previews outside project storage.
        path.unlink(missing_ok=True)
        total -= size


def _encode(file: Path, quality: str, output: Path):
    cache_directory().mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = output.with_stem(uuid.uuid4().hex)
    width = {"poster": 160, "540": 540, "720": 720}[quality]
    height = width * 16 // 9
    bounds = f"scale='min(iw,if(gt(iw,ih),{height},{width}))':'min(ih,if(gt(iw,ih),{width},{height}))'"
    scale = bounds + ":force_original_aspect_ratio=decrease:force_divisible_by=2"
    args = [
        str(ffmpeg_executable()),
        "-nostdin",
        "-v",
        "error",
        "-threads",
        "2",
        *local_file_input(file),
        "-map",
        "0:v:0",
        "-vf",
        scale,
        "-map_metadata",
        "-1",
    ]
    if quality == "poster":
        args += ["-frames:v", "1", "-q:v", "5", "-update", "1"]
    else:
        rate = 1000 if quality == "540" else 2000
        args += [
            "-map",
            "0:a:0?",
            "-c:v",
            "libx264",
            "-threads",
            "2",
            "-preset",
            "veryfast",
            "-pix_fmt",
            "yuv420p",
            "-fps_mode",
            "passthrough",
            "-g",
            "48",
            "-b:v",
            f"{rate}k",
            "-maxrate",
            f"{rate}k",
            "-bufsize",
            f"{2 * rate}k",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
        ]
    try:
        subprocess.run([*args, str(temp)], check=True, timeout=180, capture_output=True)
        if not temp.stat().st_size or target(file, quality) != output:
            raise ValueError("source changed")
        temp.replace(output)
        with _LOCK:
            _prune()
    finally:
        # hard-delete: temp -- Discard the encoder's unpublished temporary output.
        temp.unlink(missing_ok=True)


def prepare(file: Path, quality: str) -> str:
    """Poll without blocking request threads or queuing duplicate encodes."""
    if quality == "original":
        return "ready"
    output = target(file, quality)
    with _LOCK:
        if output.is_file():
            if quality != "original":
                if time.time() - output.stat().st_mtime > 60:
                    output.touch()
                _JOBS.pop(output, None)
            return "ready"
        job = _JOBS.get(output)
        if job and job.done():
            _JOBS.pop(output)
            return "failed"
        if not job:
            for old in list(_JOBS):
                if _JOBS[old].done() and old != output and len(_JOBS) >= 32:
                    _JOBS.pop(old)
            if len(_JOBS) < 32:
                _JOBS[output] = _POOL.submit(_encode, file, quality, output)
        return "pending"
