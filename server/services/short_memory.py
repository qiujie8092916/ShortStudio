"""Pre-submit admission for a local Tela worker sharing the host's memory sample."""

import asyncio
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

GIB = 1 << 30
MAX_WAIT = 3600
LOCAL_H3 = "minimax_h3_ref2va_pruned_int8_convrot.safetensors"


def long_768(size: str, frames: int) -> bool:
    return size in {"768x1344", "1344x768"} and frames >= 385


def load_reserve(config) -> int:
    """Measured difference between the empty listener and the preloaded V7 baseline."""
    if not config or config.get("model") != LOCAL_H3 or not (path := sample_file(config)):
        return 0
    return 11 * GIB if available(path.with_name(path.name + ".cold")) == 1 else 0


def window_options(config, size: str, frames: int, free=None) -> dict[str, int]:
    """Only the measured local H3 profile. Leave native HD auto-windowing intact."""
    if not long_768(size, frames) or config.get("model") != LOCAL_H3 or not sample_file(config):
        return {}
    if os.getenv("SHORT_TELA_LONG_WINDOW", "1") != "1":
        return {}
    if free is not None and free >= decode_bytes(size, frames) + 18 * GIB + load_reserve(config):
        return {}
    return {"window-frames": 249}


def decode_bytes(size: str, frames: int) -> int:
    width, height = map(int, size.split("x"))
    # H3 may pad the temporal grid (observed 417 -> 430). Budget two
    # eight-frame steps without changing the requested number of frames.
    return width * height * 3 * (frames + 16) + 4 * GIB


def warm_credit(path: Path, free: int) -> int:
    """Match the optional idle sample to the same physical free-memory reading."""
    try:
        with path.with_name(path.name + ".warm").open("rb") as stream:
            age = time.time() - os.fstat(stream.fileno()).st_mtime
            paired, credit = map(int, stream.read(64).split())
            if -2 <= age <= 10 and paired == free and 0 <= credit <= 7 * GIB:
                return credit
    except OSError, ValueError:
        pass
    return 0


def required_bytes(size: str, frames: int, config=None, free=None) -> int:
    decode = decode_bytes(size, frames)
    reserve = load_reserve(config)
    if long_768(size, frames) and (not config or config.get("model") == LOCAL_H3):
        # Reserve 18 GiB for single-pass. The windowed run lost 11.4 GiB
        # from cold admission to decoder entry. Never discount the decoder.
        if not config or not window_options(config, size, frames, free):
            return decode + 18 * GIB + reserve
        path = sample_file(config)
        credit = warm_credit(path, free) if path is not None and free is not None and not reserve else 0
        return decode + 12 * GIB + reserve - credit
    # Measured 4.93 GiB drop from admission to decode on a long native HD job.
    # Scale the allowance for smaller frame buffers. Keep 3 GiB for variation.
    return decode + reserve + 3 * GIB + min(5 * GIB, 2 * (decode - 4 * GIB))


def sample(path: Path) -> tuple[int, int] | None:
    try:
        with path.open("rb") as stream:
            stamp = os.fstat(stream.fileno()).st_mtime_ns
            age = time.time() - stamp / 1e9
            value = int(stream.read(32))
            if -5 <= age <= 20 and 0 <= value < 2**60:
                return stamp, value
    except OSError, ValueError:
        pass
    return None


def available(path: Path) -> int | None:
    reading = sample(path)
    return reading[1] if reading else None


def observe(path, stats, changes, size, frames, config=None):
    """Called from the existing synchronous ticket writer. Never alter the request."""
    free = available(path)
    if free is None:
        return
    if changes.get("phase") == "提交视频任务":
        stats.update(
            admission=free, required=required_bytes(size, frames, config, free), decode=decode_bytes(size, frames)
        )
    if "admission" not in stats:
        return
    stats["minimum"] = min(stats.get("minimum", free), free)
    stats["last"] = free
    if changes.get("remote") and "progress" in changes:
        stats["last_poll"] = free
        if free < stats["decode"]:
            changes["phase"] = f"生成中 · 解码内存偏低 {free / GIB:.2f} / {stats['decode'] / GIB:.2f} GiB"
    changes["host_memory_bytes"] = stats.copy()


def sample_file(config):
    name = os.getenv("SHORT_TELA_MEMORY_FILE")
    if not name or config.get("adapter", "tela") != "tela":
        return None
    url = urlsplit(config["url"])
    if url.hostname in {"host.docker.internal", "127.0.0.1", "localhost", "::1"} and url.port == 8765:
        return Path(name)
    return None


def pressure_hint(path: Path, elapsed: int) -> str:
    """Optional host diagnostic. Never add reclaimable pages to available RAM."""
    if elapsed < 15:
        return ""
    hint = f" · 已等待 {elapsed} 秒"
    try:
        with path.with_name(path.name + ".pressure").open("rb") as stream:
            age = time.time() - os.fstat(stream.fileno()).st_mtime
            ws, cache, state = map(int, stream.read(96).split())
        if -2 <= age <= 20 and 0 <= ws < 2**60 and 0 <= cache < 2**60:
            hint += f" · WSL 驻留 {ws / GIB:.1f} GiB"
            if state == 1:
                hint += f"，工作台可回收缓存估计 {cache / GIB:.1f} GiB"
            elif state == 2:
                hint += "，已请求回收工作台缓存，等待系统复核"
            elif state == 3:
                hint += "，工作台缓存不足，保留共享缓存"
            elif state == 4:
                hint += "，暂不满足安全回收条件"
    except OSError, ValueError:
        pass
    if elapsed >= 120:
        hint += " · 请检查主机高内存任务，无需重复提交"
    return hint


async def wait(config, size, frames, report, cancelled, *, deadline=None):
    path = sample_file(config)
    if path is None:
        return
    started = time.monotonic()
    deadline = deadline or started + MAX_WAIT
    previous = None
    last = ""
    while True:
        if await asyncio.to_thread(cancelled):
            raise ValueError("已停止等待，未提交引擎")
        if time.monotonic() >= deadline:
            raise ValueError(f"等待主机内存超时，未提交引擎。{last or '请检查内存和采样服务'}")
        reading = await asyncio.to_thread(sample, path)
        free = reading[1] if reading else None
        needed = await asyncio.to_thread(required_bytes, size, frames, config, free)
        good = free is not None and free >= needed
        stamp = reading[0] if reading is not None and good else None
        if stamp is not None and previous is not None and stamp > previous:
            return
        previous = stamp
        if free is None:
            phase = "等待主机内存数据，请检查采样服务"
        else:
            status = "复核主机内存" if good else "等待主机内存"
            phase = f"{status} · 可用 {free / GIB:.2f} / 需要 {needed / GIB:.2f} GiB"
            if not good:
                phase += await asyncio.to_thread(pressure_hint, path, int(time.monotonic() - started))
        if phase != last:
            await asyncio.to_thread(report, phase=phase, progress=0)
            last = phase
        await asyncio.sleep(6)
