"""Bounded, non-destructive media operations for the studio."""

import asyncio
import math
import uuid
from array import array
from itertools import pairwise
from pathlib import Path
from statistics import median
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from lib.infra.ffmpeg import local_file_input
from lib.infra.media_probe import probe_media
from server.services import shorts


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    path: str = Field(min_length=1, max_length=1000)
    mode: Literal["clip", "audio", "frame", "picture"]
    start: float = Field(default=0, ge=0, le=86400)
    seconds: float = Field(default=5, gt=0, le=300)
    ratio: Literal["source", "9/16", "16/9", "1/1"] = "source"
    height: Literal[0, 480, 720, 1080] = 0
    fps: Literal[0, 24, 25, 30] = 0

    def filters(self) -> list[str]:
        ops = []
        if self.ratio != "source":
            r = self.ratio
            ops.append(f"crop='trunc(min(iw,ih*({r}))/2)*2':'trunc(min(ih,iw/({r}))/2)*2'")
        if self.height:
            ops.append(f"scale=-2:{self.height}")
        elif self.mode == "clip":
            ops.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
        if self.mode == "clip" and self.fps:
            ops.append(f"fps={self.fps}")
        return ["-vf", ",".join(ops)] if ops else []


_limit = asyncio.Semaphore(2)


async def prepare(root: Path, change: Selection) -> dict:
    src = shorts.media(root, change.path)
    suffix = {"clip": ".mp4", "frame": ".png", "picture": ".png", "audio": ".wav"}[change.mode]
    folder = shorts.folder(root)
    dst = folder / f"{change.mode}-{uuid.uuid4().hex}{suffix}"
    args = []
    if change.mode != "picture":
        args += ["-ss", str(change.start)]
    args += [*local_file_input(src), "-map_metadata", "-1", "-sn", "-dn"]
    if change.mode == "audio":
        args += ["-t", str(change.seconds), "-map", "0:a:0", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le"]
    elif change.mode == "clip":
        args += [
            "-t",
            str(change.seconds),
            "-map",
            "0:v:0",
            "-map",
            "0:a:0?",
            *change.filters(),
            "-c:v",
            "libx264",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
        ]
    else:
        args += ["-map", "0:v:0", "-frames:v", "1", *change.filters()]
    async with _limit:
        temp = dst.with_name("." + dst.stem + ".tmp" + suffix)
        try:
            await shorts.ffmpeg(*args, str(temp))
            info = await probe_media(temp)
            stream = info.first_stream("audio" if change.mode == "audio" else "video")
            if not stream or not stream.packet_count:
                raise ValueError("empty selection")
            temp.replace(dst)
        except (OSError, ValueError, TimeoutError) as exc:
            raise HTTPException(422, "无法处理，请检查音轨和选区") from exc
        finally:
            # hard-delete: temp -- atomic write staging file
            temp.unlink(missing_ok=True)
    return {"path": dst.relative_to(root).as_posix(), "seconds": stream.duration_seconds}


def rhythm(samples: array) -> dict:
    # 20 ms windows. Peaks are suggestions; independent manual markers remain authoritative.
    peaks = [max(map(abs, samples[i : i + 20])) for i in range(0, len(samples), 20)]
    top = max(peaks, default=0)
    if not top:
        return {"wave": [], "beats": [], "bpm": None}
    onset = [max(0, v - (peaks[i - 1] if i else 0)) for i, v in enumerate(peaks)]
    beats = []
    for i in range(len(peaks)):
        if (
            onset[i] >= top * 0.1
            and onset[i] == max(onset[max(0, i - 8) : i + 9])
            and (not beats or i - beats[-1] >= 12)
        ):
            beats.append(i)
    gaps = [b - a for a, b in pairwise(beats) if 15 <= b - a <= 60]
    stride = max(1, math.ceil(len(peaks) / 320))
    return {
        "bpm": round(3000 / median(gaps)) if len(gaps) >= 3 else None,
        "beats": [round(i / 50, 2) for i in beats],
        "wave": [round(max(peaks[i : i + stride]) / top, 3) for i in range(0, len(peaks), stride)],
    }


async def facts(root: Path, path: str, *, summary_only: bool = False) -> dict:
    src = shorts.media(root, path)
    async with _limit:
        info = await probe_media(src)
        video = info.first_stream("video")
        audio = info.first_stream("audio")
        result = {
            "seconds": info.duration_seconds,
            "size": video.dimensions if video else None,
            "frames": video.packet_count if video else None,
            "audio": bool(audio),
            "audio_seconds": audio.duration_seconds if audio else None,
            "video_seconds": video.duration_seconds if video else None,
        }
        if audio and not summary_only:
            data = await shorts.ffmpeg(
                *local_file_input(src),
                "-t",
                "300",
                "-vn",
                "-af",
                "lowpass=f=135",
                "-ar",
                "1000",
                "-ac",
                "1",
                "-f",
                "s16le",
                "pipe:1",
            )
            result.update(await asyncio.to_thread(rhythm, array("h", data)))
        return result
