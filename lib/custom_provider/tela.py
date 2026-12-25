"""Tela direct transport shared by reference shoots and provider model calls."""

import asyncio
import base64
import math
import mimetypes
import re
import time
from urllib.parse import urlsplit

import httpx2 as httpx

from arcreel_market_core.video_backend_contract import VideoCapabilities, VideoGenerationResult
from lib.infra.media_probe import probe_media


def base_url(url):
    url = url.rstrip("/")
    parts = urlsplit(url)
    if (
        parts.scheme not in {"http", "https"}
        or not parts.hostname
        or parts.username is not None
        or parts.query
        or parts.fragment
        or parts.port == 0
    ):
        raise ValueError("无效的 Tela 服务地址")
    return url if url.endswith("/v1") else url + "/v1"


def headers(config):
    key = config.get("api_key")
    return {"Authorization": "Bearer " + key} if key else {}


def _render_error(response: httpx.Response) -> str:
    """Keep gateway pages and unstructured response bodies out of task history."""
    if response.status_code >= 500:
        return "服务暂不可用，请稍后重试"
    if response.status_code in (401, 403):
        return "请检查供应商授权"
    if response.status_code == 429:
        return "请检查配额或稍后重试"
    try:
        data = response.json()
    except ValueError:
        data = None
    if isinstance(data, dict):
        detail = data.get("detail") or data.get("message") or data.get("error")
        if isinstance(detail, dict):
            detail = detail.get("message")
        if isinstance(detail, str) and "<" not in detail and detail.strip():
            return " ".join(detail.split())[:240]
    return "请检查生成参数和服务配置"


async def _stop_timed_out_job(client: httpx.AsyncClient, uri: str, remote: str) -> TimeoutError:
    # Only cancel this job. Other clients may share the same local engine.
    for attempt in range(3):
        try:
            response = await client.delete(uri, timeout=5)
        except httpx.RequestError:
            pass
        else:
            if response.is_success:
                return TimeoutError(f"本地服务超时，已请求停止任务 {remote}")
            if response.status_code == 404:
                return TimeoutError(f"本地服务超时，服务端已查不到任务 {remote}")
            if response.status_code not in (408, 409, 429) and response.status_code < 500:
                break
        if attempt < 2:
            await asyncio.sleep(1)
    return TimeoutError(f"本地服务超时，无法确认任务 {remote} 已停止，服务端可能仍在计算")


async def _download_completed(client, uri, report, cancelled):
    # A completed job may still be downloadable after a transient transport failure.
    attempt = 0
    while True:
        if await asyncio.to_thread(cancelled):
            raise ValueError("已停止下载")
        try:
            response = await client.get(uri + "/content")
            if response.status_code not in (408, 429, 500, 502, 503, 504) or attempt == 2:
                return response.raise_for_status().content
        except httpx.TransportError:
            if attempt == 2:
                raise
        await asyncio.to_thread(report, phase="重新下载已生成视频")
        await asyncio.sleep(2**attempt)
        attempt += 1


async def render(config, payload, target, report, cancelled, *, clock=time.monotonic):
    url = base_url(config["url"]) + "/videos"
    async with await asyncio.to_thread(
        httpx.AsyncClient, timeout=120, trust_env=False, headers=headers(config)
    ) as client:
        response = await client.post(url, json=payload)
        if not response.is_success:
            raise ValueError(f"视频服务 {response.status_code} · {_render_error(response)}")
        job = response.json()
        remote = job["id"]
        if not re.fullmatch("[A-Za-z0-9_-]+", remote):
            raise ValueError("服务返回的任务编号无效")
        uri = url + "/" + remote
        await asyncio.to_thread(report, remote=remote)
        deadline = clock() + 7200
        while job["status"] in ("queued", "in_progress", "running", "processing", "pending"):
            await asyncio.to_thread(report, remote=remote, phase=job["status"], progress=job.get("progress", 0))
            if await asyncio.to_thread(cancelled):
                res = await client.delete(uri)
                if res.is_success:
                    await asyncio.to_thread(report, phase="已请求服务释放任务，算力状态请查看服务端")
                    raise ValueError("已取消接收结果，服务端可能仍在计算")
                await asyncio.to_thread(report, phase="服务暂不支持中断，将丢弃结果")
            if clock() > deadline:
                raise await _stop_timed_out_job(client, uri, remote)
            await asyncio.sleep(2)
            try:
                response = await client.get(uri)
            except httpx.TimeoutException as exc:
                raise await _stop_timed_out_job(client, uri, remote) from exc
            if response.status_code in (408, 504):
                raise await _stop_timed_out_job(client, uri, remote)
            job = response.raise_for_status().json()
        if job["status"] != "completed" or await asyncio.to_thread(cancelled):
            error = str(job.get("error") or "已放弃结果")
            if "decoded video frames" in error and "host RAM" in error:
                raise ValueError(f"解码内存不足，未自动重提。此服务无解码断点。{error[:350]}")
            raise ValueError(error[:500])
        data = await _download_completed(client, uri, report, cancelled)
        if await asyncio.to_thread(cancelled):
            raise ValueError("已停止下载")
        await asyncio.to_thread(target.write_bytes, data)
        await asyncio.to_thread(report, phase="正在检查视频", progress=100)
        probe = await probe_media(target)
        stream = probe.first_stream("video")
        if not stream:
            raise ValueError("未找到视频流")
        return stream


class TelaBackend:
    video_capabilities = VideoCapabilities(max_reference_images=6)

    def __init__(self, connection, model):
        self.name = connection.provider_id
        self.model = model
        self.config = {"url": connection.base_url, "api_key": connection.api_key}

    async def resume_video(self, job_id, request):
        # The generic worker must never resubmit a job that may still be running.
        raise NotImplementedError("Tela does not support resuming generic video tasks")

    async def generate(self, request):
        frames = 9 + 8 * math.ceil((request.duration_seconds * 24 - 9) / 8)
        if not 9 <= frames <= 721 or request.end_image or request.reference_audio_files:
            raise ValueError("Tela 请求超出通用视频端点支持范围")
        size = {"9:16": "1088x1920", "16:9": "1920x1088", "1:1": "1088x1088"}.get(request.aspect_ratio)
        if not size or request.resolution not in (None, "", "1080p", "1080P", size):
            raise ValueError("请选择支持的 Tela 尺寸")
        inputs = ([request.start_image] if request.start_image else []) + list(request.reference_images or [])
        if len(inputs) > 6:
            raise ValueError("最多支持六张参考图")
        body = {
            "model": self.model,
            "prompt": request.prompt,
            "size": size,
            "frames": frames,
            "audio": "generate" if request.generate_audio else "none",
        }
        if request.seed is not None:
            body["seed"] = request.seed
        if inputs:
            body["refs"] = []
            for path in inputs:
                mime = mimetypes.guess_type(str(path))[0]
                if not mime or not mime.startswith("image/"):
                    raise ValueError("参考图格式不支持")
                data = await asyncio.to_thread(path.read_bytes)
                body["refs"].append({"data": f"data:{mime};base64," + base64.b64encode(data).decode()})
        if request.on_provider_resubmit_unsafe:
            request.on_provider_resubmit_unsafe()
        stream = await render(self.config, body, request.output_path, lambda **kw: None, lambda: False)
        seconds = stream.duration_seconds or frames / 24
        return VideoGenerationResult(
            video_path=request.output_path,
            provider=self.name,
            model=self.model,
            duration_seconds=round(seconds),
            usage_output_seconds=seconds,
            generate_audio=request.generate_audio,
            seed=request.seed,
        )
