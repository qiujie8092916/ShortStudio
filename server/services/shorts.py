"""Project-scoped short video renders. No external media URLs or client-defined endpoints."""

import asyncio
import base64
import hashlib
import json
import math
import mimetypes
import os
import re
import time
import uuid
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx2 as httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from arcreel_market_core.video_backend_contract import VideoGenerationResult
from lib.billing.ledger import Ledger
from lib.billing.metering import Usage
from lib.custom_provider import tela
from lib.db import async_session_factory
from lib.db.models.config import SystemSetting
from lib.db.repositories.custom_provider_repo import CustomProviderRepository
from lib.infra.ffmpeg import ffmpeg_executable, local_file_input
from lib.infra.media_probe import probe_media
from lib.infra.path_safety import safe_join
from lib.project.project_manager import get_project_manager
from server.services import short_memory
from server.services.studio_media import EXTENSIONS, project_media

PROVIDER = "local-shorts"
MEDIA = EXTENSIONS


class PictureView(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    path: str = Field(min_length=1, max_length=1000)
    kind: Literal["face", "body", "other"]
    angle: str = Field(min_length=1, max_length=60)


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    episode: int = Field(gt=0)
    unit: str = Field(pattern=r"^E\d+U\d+$")
    prompt: str = Field(min_length=1, max_length=8000)
    engine: str = ""
    size: str = Field(pattern=r"^\d{3,4}x\d{3,4}$")
    frames: int = Field(ge=1, le=3600)
    fps: int = Field(default=24, ge=1, le=60)
    seed: int = Field(ge=0, le=2147483647)
    steps: int = Field(default=0, ge=0, le=100)
    cfg: float = Field(default=1, ge=0, le=30)
    extra_views: list[PictureView] = Field(default_factory=list, max_length=6)
    images: list[str] = Field(default_factory=list, max_length=6)
    slots: dict[str, str] = Field(default_factory=dict, max_length=6)
    actor: str = Field(default="", max_length=200)
    motion: str = ""
    voice: str = ""
    audio: str = Field(pattern=r"^(forced|generate|none)$")
    markers: str = Field(default="", max_length=3000)
    source: str = Field(default="", max_length=2000)
    scene: str = Field(default="", max_length=50)


def generation_prompt(plan: Plan, include_markers: bool = False) -> str:
    """Compose the model input separately from the editable project notes."""
    prompt = plan.prompt
    if include_markers and plan.markers.strip():
        prompt += "\n\n" + plan.markers.strip()
    if len(prompt) > 8000:
        raise HTTPException(422, "请缩短指令、拍点或来源链接")
    return prompt


class EngineGrid(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fps: int = Field(default=24, ge=1, le=60)
    minimum: int = Field(default=9, ge=1, le=3600)
    maximum: int = Field(default=721, ge=1, le=3600)
    step: int = Field(default=8, ge=1, le=3600)


def reference_usage(*, duration, size, audio, images, motion, output_seconds=None):
    """Share the original frame duration and input dimensions between quotes and settlement."""
    return Usage(
        quantities={
            "output_seconds": duration if output_seconds is None else output_seconds,
            "input_images": images,
            "requests": 1,
        },
        dimensions={
            "resolution": size,
            "duration": duration,
            "audio": audio,
            "input_video": motion,
            "reference_to_video": bool(images or motion),
        },
    )


def capabilities(config):
    adapter = config.get("adapter", "tela")
    if adapter not in ("tela", "text-video-json"):
        raise ValueError("未注册的视频协议")
    grid = EngineGrid.model_validate(config.get("grid", {}))
    if grid.minimum > grid.maximum:
        raise ValueError("无效的引擎帧数范围")
    result = {**grid.model_dump(), "references": adapter == "tela", "audio": adapter == "tela"}
    if adapter == "tela" and config.get("model") == "minimax_h3_ref2va_pruned_int8_convrot.safetensors":
        result["default_sizes"] = {"9:16": "768x1344", "16:9": "1344x768"}
    return result


def validate_plan(config, plan):
    spec = capabilities(config)
    if plan.extra_views and plan.images[-len(plan.extra_views) :] != [v.path for v in plan.extra_views]:
        raise HTTPException(400, "参考图顺序已变化，请重新核对")
    if not spec["references"] and (plan.images or plan.motion or plan.voice or plan.audio != "none"):
        raise HTTPException(400, "纯文生视频引擎需要关闭参考素材并选择静音")
    if (
        plan.fps != spec["fps"]
        or not spec["minimum"] <= plan.frames <= spec["maximum"]
        or (plan.frames - spec["minimum"]) % spec["step"]
        or any(n < 64 or n > 4096 or n % 2 for n in map(int, plan.size.split("x")))
    ):
        raise HTTPException(400, "尺寸需为 64–4096 的偶数，帧率与帧数须符合引擎配置")
    if plan.motion and plan.fps != 24:
        raise HTTPException(400, "动作参考仅支持 24 fps 的引擎")


def engines():
    """Legacy input only for migration and tasks queued before unified providers."""
    try:
        raw = json.loads(os.environ.get("SHORT_VIDEO_ENGINES") or "{}")
    except ValueError:
        return {}
    if not isinstance(raw, dict):
        return {}
    valid = {}
    for key, value in raw.items():
        if not isinstance(value, dict) or not isinstance(value.get("url"), str):
            continue
        try:
            endpoint(value)
            capabilities(value)
        except ValueError, TypeError:
            continue
        valid[key] = {**value, "label": str(value.get("label") or key)}
    return valid


_IMPORT_KEY = "studio.tela.import.v1"


async def _imports(session):
    return await session.scalar(select(SystemSetting).where(SystemSetting.key == _IMPORT_KEY))


async def import_engines():
    """Atomically bind old plan IDs once. Never resurrect deleted providers."""
    candidates = {k: v for k, v in engines().items() if v.get("adapter", "tela") == "tela"}
    if not candidates:
        return
    async with async_session_factory() as session:
        marker = await _imports(session)
        aliases = json.loads(marker.value) if marker else {}
        repo = CustomProviderRepository(session)
        providers = await repo.list_providers_with_models()
        # Upgrade only the original, unchanged imports once. Respect subsequent edits.
        for alias in aliases.values():
            if alias.get("discovery_migrated"):
                continue
            for provider, models in providers:
                if (
                    provider.provider_id == alias["provider"]
                    and provider.base_url == alias["base_url"]
                    and provider.discovery_format == "openai"
                    and len(models) == 1
                    and models[0].model_id == alias["model"]
                    and models[0].endpoint == "tela"
                ):
                    provider.discovery_format = "tela"
            alias["discovery_migrated"] = True
        for key, cfg in candidates.items():
            if key in aliases:
                continue
            model = cfg.get("model")
            if not model:
                try:
                    async with await asyncio.to_thread(httpx.AsyncClient, timeout=4, trust_env=False) as client:
                        response = await client.get(tela.base_url(endpoint(cfg)) + "/models", headers=tela.headers(cfg))
                        response.raise_for_status()
                        rows = response.json()["data"]
                        if len(rows) != 1:
                            continue
                        model = rows[0]["id"]
                except httpx.HTTPError, ValueError, TypeError, KeyError:
                    continue
            if not isinstance(model, str) or not model.strip():
                continue
            matches = [
                (p, m)
                for p, ms in providers
                for m in ms
                if p.base_url.rstrip("/") == cfg["url"].rstrip("/") and m.model_id == model
            ]
            if matches:
                # Existing routes may have a different account. Require manual selection.
                continue
            provider = await repo.create_provider(
                display_name=cfg["label"],
                discovery_format="tela",
                base_url=cfg["url"],
                api_key=cfg.get("api_key") or "",
                video_max_workers=1,
                models=[{"model_id": model, "display_name": model, "endpoint": "tela", "is_default": True}],
            )
            aliases[key] = {
                "provider": provider.provider_id,
                "base_url": cfg["url"],
                "model": model,
                "grid": cfg.get("grid", {}),
                "implicit": not cfg.get("model"),
                "discovery_migrated": True,
            }
        if aliases:
            if marker is None:
                marker = SystemSetting(key=_IMPORT_KEY)
                session.add(marker)
            marker.value = json.dumps(aliases)
            await session.commit()


async def available_engines():
    result = {}
    async with async_session_factory() as session:
        marker = await _imports(session)
        aliases = json.loads(marker.value) if marker else {}
        for provider, models in await CustomProviderRepository(session).list_providers_with_models():
            for model in models:
                if model.endpoint != "tela" or not model.is_enabled:
                    continue
                key = next(
                    (
                        k
                        for k, v in aliases.items()
                        if v["provider"] == provider.provider_id and v["model"] == model.model_id
                    ),
                    f"{provider.provider_id}:tela:{model.id}",
                )
                alias = aliases.get(key, {})
                result[key] = {
                    "adapter": "tela",
                    "provider": provider.provider_id,
                    "model": model.model_id,
                    "label": provider.display_name
                    if alias
                    else f"{provider.display_name} · {model.display_name or model.model_id}",
                    "url": provider.base_url,
                    "api_key": provider.api_key,
                    "grid": alias.get("grid", {}),
                    "implicit_model": alias.get("implicit", False) and alias.get("base_url") == provider.base_url,
                }
    return result


async def engine_status(key, config=None):
    config = config or (await available_engines()).get(key)
    if not config:
        raise HTTPException(400, "请在默认模型中选择视频供应商")
    details = {"adapter": config.get("adapter", "tela"), "host": urlsplit(config["url"]).hostname}
    try:
        async with await asyncio.to_thread(httpx.AsyncClient, timeout=4, trust_env=False) as client:
            result = await client.get(tela.base_url(endpoint(config)) + "/models", headers=tela.headers(config))
            return {"ready": result.is_success, **details}
    except httpx.HTTPError, ValueError:
        return {"ready": False, **details}


def endpoint(config):
    url = config["url"].rstrip("/")
    if config.get("provider") and config.get("adapter") == "tela":
        return tela.base_url(url)
    parts = urlsplit(url)
    if (
        parts.username is not None
        or parts.query
        or parts.fragment
        or parts.port == 0
        or parts.scheme != "http"
        or parts.hostname not in {"localhost", "127.0.0.1", "::1", "host.docker.internal"}
    ):
        raise ValueError("仅接受管理员配置的本机推理服务")
    return url


def work_summary(manager, name: str, project: dict) -> dict:
    """List projects without probing the media or opening a full version history."""
    folder = manager.get_project_path(name)
    modified = (folder / "project.json").stat().st_mtime
    duration = 0
    cover = None
    for group in project.get("episodes", []):
        script = group.get("script_file")
        if not script:
            continue
        try:
            data = manager.load_script_readonly(name, script)
            modified = max(
                modified, safe_join(folder / "scripts", manager.normalize_script_filename(script)).stat().st_mtime
            )
        except OSError, ValueError:
            continue
        for unit in data.get("video_units", []):
            seconds = unit.get("duration_seconds")
            if isinstance(seconds, (int, float)) and seconds > 0:
                duration += seconds
            assets = unit.get("generated_assets") or {}
            image = assets.get("video_thumbnail") or assets.get("thumbnail")
            if (
                not cover
                and isinstance(image, str)
                and image.startswith("reference_videos/")
                and image.lower().endswith((".jpg", ".webp", ".png"))
            ):
                cover = image
    return {
        "name": name,
        "title": project.get("title") or name,
        "modified": modified,
        "aspect": project.get("aspect_ratio", "9:16"),
        "seconds": duration,
        "cover": cover,
    }


def root(name):
    return get_project_manager().get_project_path(name)


def folder(project: Path):
    return project_media(project).workspace()


def media(project: Path, rel: str):
    return project_media(project).local_file(rel)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def store(path, data):
    tmp = path.with_suffix(f".{uuid.uuid4().hex}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def media_labels(project: Path) -> dict[str, str]:
    labels = {}
    for item in folder(project).glob("*.label"):
        try:
            if item.is_symlink() or not item.is_file() or item.stat().st_size > 4096:
                continue
            name = read(item)
            if isinstance(name, str) and item.with_suffix("").is_file():
                labels[item.with_suffix("").relative_to(project).as_posix()] = name[:200]
        except OSError, ValueError:
            continue
    return labels


def ticket_path(project, ticket):
    if not re.fullmatch(r"[0-9a-f]{32}", ticket):
        raise ValueError("无效版本")
    return folder(project) / f"{ticket}.json"


def usage_snapshot(item):
    """Only resolve the local render that produced this call, never another revision of its shot."""
    if item.get("provider") != PROVIDER and not str(item.get("provider")).startswith("custom-"):
        return None
    match = re.fullmatch(r"source/shorts/([0-9a-f]{32})\.mp4", str(item.get("output_path")))
    if not match:
        return None
    try:
        project = root(item["project_name"])
        path = safe_join(project, f"source/shorts/{match[1]}.json")
        if path.is_symlink():
            return None
        state = read(path)
        plan = Plan.model_validate(state["plan"])
        if state["id"] == match[1] and plan.unit == item.get("segment_id"):
            return state
    except ValueError, KeyError, TypeError, OSError, HTTPException:
        return None


def export_size(size, crop):
    if not crop:
        return size
    width, height = map(int, size.split("x"))
    return f"{min(width, height * 9 // 16) // 2 * 2}x{min(height, width * 16 // 9) // 2 * 2}"


async def export_facts(project_name, state):
    """Old exports did not store timing. Probe only on a detail request."""
    if not state or not state.get("exports"):
        return {}
    try:
        cut = state["exports"][-1]
        size = cut.get("size") or export_size(state["plan"]["size"], cut.get("crop"))
        duration = cut.get("seconds")
        if not duration:
            path = await asyncio.to_thread(lambda: media(root(project_name), cut["file"]))
            stream = (await probe_media(path)).first_stream("video")
            duration = stream.duration_seconds if stream else None
        if isinstance(duration, (int, float)) and math.isfinite(duration) and duration > 0:
            return {"exported_seconds": duration, "exported_size": size}
    except ValueError, KeyError, TypeError, IndexError, OSError, HTTPException, RuntimeError, AttributeError:
        return {}
    return {}


async def ffmpeg(*args):
    proc = await asyncio.create_subprocess_exec(
        ffmpeg_executable(),
        "-nostdin",
        "-loglevel",
        "error",
        "-n",
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), 180)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode:
        raise ValueError(err.decode(errors="replace")[-400:])
    return out


def data_uri(path):
    if path.stat().st_size > 128 * 1024 * 1024:
        raise ValueError("单项参考素材超过 128 MB")
    mime = mimetypes.guess_type(path.name)[0]
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


async def prepare(plan, project, ticket):
    assets = [await asyncio.to_thread(media, project, p) for p in plan.images]
    payload = {"prompt": plan.prompt, "size": plan.size, "frames": plan.frames, "seed": plan.seed, "audio": plan.audio}
    if plan.cfg:
        payload["cfg"] = plan.cfg
    if plan.steps:
        payload["steps"] = plan.steps
    if assets:
        payload["refs"] = [{"data": await asyncio.to_thread(data_uri, path)} for path in assets]
    video = await asyncio.to_thread(media, project, plan.motion) if plan.motion else None
    if video:
        payload["videos"] = [{"data": await asyncio.to_thread(data_uri, video)}]
    if plan.audio == "forced":
        if not video or plan.voice:
            raise ValueError("锁定原声时需选择带声音的动作片并关闭独立声线")
        wav = await ffmpeg(*local_file_input(video), "-vn", "-c:a", "pcm_s16le", "-f", "wav", "pipe:1")
        payload["audios"] = ["data:audio/wav;base64," + base64.b64encode(wav).decode()]
    elif plan.voice:
        payload["audios"] = [await asyncio.to_thread(data_uri, await asyncio.to_thread(media, project, plan.voice))]
    return payload


def video_request(config, body):
    """Translate the shared plan to the selected local engine's wire format."""
    adapter = config.get("adapter", "tela")
    payload = dict(body)
    if adapter == "text-video-json":
        if any(key in body for key in ("refs", "videos", "audios")) or body["audio"] != "none":
            raise ValueError("纯文生视频引擎不接受参考素材或声音，请先移除")
        payload = {
            "prompt": body["prompt"],
            "size": body["size"],
            "seconds": round(body["frames"] / capabilities(config)["fps"], 3),
            "seed": body["seed"],
        }
    elif adapter != "tela":
        raise ValueError("未注册的视频协议")
    if config.get("model") and not config.get("implicit_model"):
        payload["model"] = config["model"]
    return payload


async def render(config, payload, target, report, cancelled):
    endpoint(config)
    return await tela.render(config, payload, target, report, cancelled, clock=time.monotonic)


async def execute_short(project_name, resource_id, payload, *, task_id, user_id):
    project = await asyncio.to_thread(root, project_name)
    ticket = payload["short_render"]
    path = await asyncio.to_thread(ticket_path, project, ticket)
    state = await asyncio.to_thread(read, path)
    plan = Plan.model_validate(state["plan"])
    plan = plan.model_copy(update={"prompt": generation_prompt(plan, state.get("include_markers") is True)})
    if "short_provider" not in payload:
        config = engines()[plan.engine or "local"]
    else:
        config = (await available_engines())[plan.engine]
    provider = config.get("provider", PROVIDER)
    if provider != payload.get("short_provider", PROVIDER):
        raise ValueError("排队期间供应商发生变化")
    dest = path.with_suffix(".mp4")
    if resource_id != plan.unit or await asyncio.to_thread(dest.exists) or state.get("remote"):
        raise ValueError("版本已使用或镜头不匹配，请新建版本")
    cancel = path.with_suffix(".cancel")

    memory_path = short_memory.sample_file(config)
    memory_stats = {}

    def report(**changes):
        if memory_path:
            short_memory.observe(memory_path, memory_stats, changes, plan.size, plan.frames, config)
        state.update(changes)
        store(path, state)

    await asyncio.to_thread(report, task=task_id, started=time.time(), phase="核对素材")
    try:
        validate_plan(config, plan)
        deadline = time.monotonic() + short_memory.MAX_WAIT
        while True:
            await short_memory.wait(config, plan.size, plan.frames, report, cancel.exists, deadline=deadline)
            if "short_provider" in payload and short_memory.sample_file(config):
                config = (await available_engines())[plan.engine]
            script = await asyncio.to_thread(
                get_project_manager().load_script_readonly, project_name, payload["script_file"]
            )
            unit = next(u for u in script["video_units"] if u["unit_id"] == resource_id)
            if unit["text"] != state["text"] or state["engine_hash"] != fingerprint(config):
                raise ValueError("排队期间镜头或引擎已更改，请重新确认")
            for rel, expected in state["hashes"].items():
                if await asyncio.to_thread(digest, await asyncio.to_thread(media, project, rel)) != expected:
                    raise ValueError("素材已更改，请重新确认")
            body = video_request(config, await prepare(plan, project, ticket))
            sample = short_memory.sample_file(config)
            if not sample:
                break
            free = await asyncio.to_thread(short_memory.available, sample)
            if free is not None and free >= await asyncio.to_thread(
                short_memory.required_bytes, plan.size, plan.frames, config, free
            ):
                options = short_memory.window_options(config, plan.size, plan.frames, free)
                if options:
                    body.update(options)
                    state["tela_execution"] = options
                break
            del body
        rel = dest.relative_to(project).as_posix()
        model = config.get("model") if config.get("provider") else config["label"]
        if await asyncio.to_thread(cancel.exists):
            raise ValueError("已停止，未提交引擎")
        await asyncio.to_thread(report, phase="提交视频任务")
        async with Ledger().record(
            project_name=project_name,
            call_type="video",
            provider=provider,
            model=model,
            prompt=plan.prompt,
            resolution=plan.size,
            duration_seconds=math.ceil(plan.frames / plan.fps),
            generate_audio=plan.audio != "none",
            segment_id=resource_id,
            user_id=user_id,
            task_id=task_id,
            output_path=rel,
        ) as call:
            stream = await render(config, body, dest, report, cancel.exists)
            seconds = stream.duration_seconds or plan.frames / plan.fps
            call.success(
                VideoGenerationResult(
                    video_path=dest,
                    provider=provider,
                    model=model,
                    duration_seconds=round(seconds),
                    usage_output_seconds=seconds,
                    seed=plan.seed,
                    generate_audio=plan.audio != "none",
                ),
                usage=reference_usage(
                    duration=plan.frames / plan.fps,
                    size=plan.size,
                    audio=plan.audio != "none",
                    images=len(plan.images),
                    motion=bool(plan.motion),
                    output_seconds=seconds,
                ),
            )
        await asyncio.to_thread(
            report,
            phase="待审片",
            file=rel,
            duration=seconds,
            frames=stream.packet_count,
            measured_size=stream.dimensions,
            measured_fps=round(stream.packet_count / seconds, 3),
            finished=time.time(),
        )
        return {"path": rel, "short_render": ticket, "duration": seconds}
    except Exception as exc:
        await asyncio.to_thread(
            report,
            phase="已停止" if await asyncio.to_thread(cancel.exists) else "失败",
            error=str(exc)[:500],
            finished=time.time(),
        )
        raise


def fingerprint(config):
    if config.get("provider"):
        config = {key: value for key, value in config.items() if key not in {"api_key", "label"}}
    return hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()
