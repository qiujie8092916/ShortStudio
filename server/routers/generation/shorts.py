"""Short-form editor for existing reference-video projects."""

import asyncio
import hashlib
import json
import math
import os
import shutil
import tempfile
import time
import uuid
from array import array
from io import BytesIO
from pathlib import Path
from typing import Literal

import jwt
import portalocker
from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from lib.artifacts.version_manager import VersionManager
from lib.config.repository import SystemSettingRepository
from lib.db import async_session_factory
from lib.generation.generation_queue import get_generation_queue
from lib.infra.ffmpeg import local_file_input
from lib.infra.media_probe import probe_media
from lib.infra.path_safety import safe_join
from lib.project.project_manager import get_project_manager, is_reference_video_project
from server.http.auth import CurrentUser, get_token_secret, reject_embedded_agent
from server.http.i18n import Translator
from server.routers.generation import reference_videos as units
from server.routers.generation import studio_library as asset_routes
from server.services import (
    preview_cache,
    shared_characters,
    short_assets,
    short_providers,
    short_text,
    studio_categories,
    studio_library,
    studio_prompts,
    studio_tools,
)
from server.services import shorts as svc

router = APIRouter(prefix="/shorts", tags=["Short video"])
router.include_router(asset_routes.router)
playback_router = APIRouter(prefix="/studio-preview", tags=["Short video"])


@router.post("/{project_name}/playback", dependencies=[Depends(reject_embedded_agent)])
def playback(
    project_name: str,
    path: str,
    request: Request,
    response: Response,
    user: CurrentUser,
    quality: Literal["original", "720", "540", "poster"] = "original",
):
    file = svc.media(svc.root(project_name), path)
    if file.suffix.lower() not in {".mp4", ".webm", ".mov", ".wav", ".m4a", ".mp3"}:
        raise HTTPException(400, "无法读取素材")
    # Scope the temporary HttpOnly capability to exactly one file. Never put auth in URLs.
    if quality != "original" and file.suffix.lower() not in {".mp4", ".mov", ".webm"}:
        raise HTTPException(400, "仅视频支持预览转码")
    stamp = file.stat().st_mtime_ns
    state = preview_cache.prepare(file, quality)
    if state != "ready":
        return {"state": state}
    identity = f"{user.id}:{project_name}:{path}:{preview_cache.key(file, quality)}"
    nonce = hashlib.sha256(identity.encode()).hexdigest()[:32]
    url = "/api/v1/studio-preview/" + nonce
    payload = {
        "purpose": "studio_preview",
        "project": project_name,
        "file": path,
        "nonce": nonce,
        "exp": int(time.time()) + 1800,
        "mtime": stamp,
        "quality": quality,
    }
    response.set_cookie(
        "studio_play",
        jwt.encode(payload, get_token_secret(), algorithm="HS256"),
        path=url,
        max_age=1800,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
    )
    return {"url": url}


@playback_router.get("/{nonce}")
def play(nonce: str, request: Request):
    try:
        data = jwt.decode(
            request.cookies.get("studio_play", ""),
            get_token_secret(),
            algorithms=["HS256"],
            options={"require": ["exp", "purpose", "nonce", "project", "file", "mtime"]},
        )
    except jwt.InvalidTokenError as exc:
        raise HTTPException(401, "无法读取素材") from exc
    if data["purpose"] != "studio_preview" or data["nonce"] != nonce:
        raise HTTPException(403, "无法读取素材")
    file = svc.media(svc.root(data["project"]), data["file"])
    if file.stat().st_mtime_ns != data["mtime"]:
        raise HTTPException(409, "请刷新作品")
    output = preview_cache.target(file, data.get("quality", "original"))
    if not output.is_file():
        raise HTTPException(409, "请刷新预览")
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-cache", "ETag": f'"{nonce}"'}
    if getattr(request, "headers", {}).get("if-none-match") == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    return FileResponse(output, headers=headers)


@router.get("/personal/categories/{area}", dependencies=[Depends(reject_embedded_agent)])
def categories(area: studio_categories.Area, user: CurrentUser):
    return studio_categories.read(studio_categories.location(get_project_manager(), user.id, area))


@router.put("/personal/categories/{area}", dependencies=[Depends(reject_embedded_agent)])
def change_categories(area: studio_categories.Area, user: CurrentUser, data: studio_categories.Categories):
    return studio_categories.save(studio_categories.location(get_project_manager(), user.id, area), data)


@router.get("/personal/prompts", dependencies=[Depends(reject_embedded_agent)])
def personal_prompts(user: CurrentUser):
    return studio_prompts.list_snippets(studio_prompts.collection(get_project_manager(), user.id))


@router.post("/personal/prompts", dependencies=[Depends(reject_embedded_agent)])
def import_prompt(user: CurrentUser, item: studio_prompts.Snippet):
    return studio_prompts.add_snippet(studio_prompts.collection(get_project_manager(), user.id), item)


@router.delete("/personal/prompts/{key}", dependencies=[Depends(reject_embedded_agent)])
def remove_prompt(user: CurrentUser, key: str):
    return studio_prompts.remove_snippet(studio_prompts.collection(get_project_manager(), user.id), key)


class StudioDefaults(BaseModel):
    text_source: str = "configured"
    complex_source: str = "configured"
    t2i_source: str = "configured"
    image_source: str = "configured"
    video: str = ""
    text: bool = True
    image: bool = True


def _settings(user):
    return studio_prompts.collection(get_project_manager(), user.id).parent / "studio-models.json"


def _preference_key(user):
    return "studio.defaults." + hashlib.sha256(str(user.id).encode()).hexdigest()


async def defaults(user):
    async with async_session_factory() as session:
        settings = SystemSettingRepository(session)
        key = _preference_key(user)
        saved = await settings.get(key)
        if saved:
            return StudioDefaults.model_validate_json(saved)
        path = await asyncio.to_thread(_settings, user)
        raw = await asyncio.to_thread(svc.read, path) if await asyncio.to_thread(path.exists) else {}
        prefs = StudioDefaults.model_validate(raw)
        # Only migrate an explicit legacy subscription setup for the original local account.
        if user.id == "default" and (os.getenv("SHORT_CODEX_IMAGES") == "1" or os.getenv("SHORT_CODEX_TEXT") == "1"):
            accounts = await short_providers.subscriptions(user.id)
            if len(accounts) == 1:
                source = next(iter(accounts))
                if "image_source" not in raw and os.getenv("SHORT_CODEX_IMAGES") == "1":
                    prefs.image_source = source
                if "text_source" not in raw and os.getenv("SHORT_CODEX_TEXT") == "1":
                    prefs.text_source = source
        if raw or prefs != StudioDefaults():
            await settings.insert_if_absent(key, prefs.model_dump_json())
            await session.commit()
        return prefs


PERSONAL_MODELS = {
    "default_text_backend": ("text_source", "text"),
    "default_image_backend": ("image_source", "image"),
    "text_backend_complex": ("complex_source", "text"),
    "default_image_backend_t2i": ("t2i_source", "image"),
}


def model_reference(source, media):
    if source == "configured" or "/" in source:
        return source
    return source + ("/auto" if media == "text" else "/image_generation")


async def studio_options(session, user, settings, options):
    from lib.agent.subscription_models import IMAGE, enabled_models

    prefs = await defaults(user)
    for provider, connection in (await short_providers.subscriptions(user.id)).items():
        options["provider_names"][provider] = f"OpenAI · {connection.display_name} · 订阅"
        for model, name in (await enabled_models(session, connection)).items():
            key = f"{provider}/{model}"
            options["model_names"][key] = name
            options["image_backends" if model == IMAGE else "text_backends"].append(key)
    for key, (attr, media) in PERSONAL_MODELS.items():
        value = model_reference(getattr(prefs, attr), media)
        if value != "configured":
            settings[key] = value
            if value not in options["model_names"]:
                options["model_names"][value] = "连接或模型不可用，请重新选择"


async def save_personal_models(session, user, patch):
    if not patch.keys() & PERSONAL_MODELS.keys():
        return
    prefs = await defaults(user)
    changed = False
    for key, (attr, media) in PERSONAL_MODELS.items():
        if key not in patch:
            continue
        source = patch[key] or ""
        if source.startswith("codex:"):
            if "/" not in source or not source.partition("/")[2]:
                raise HTTPException(422, "缺少订阅模型")
            await short_providers.resolve_subscription(user.id, source, media)
            setattr(prefs, attr, patch.pop(key))
            changed = True
        elif getattr(prefs, attr) != "configured":
            setattr(prefs, attr, "configured")
            changed = True
    if changed:
        await SystemSettingRepository(session).upsert(_preference_key(user), prefs.model_dump_json())


def has_project_model(project, media):
    key = "text_backend_complex" if media == "text" else "image_provider_t2i"
    return bool(project.get(key) or project.get(f"default_{media}_backend"))


async def effective_source(user, prefs, media, project):
    text = media == "text"
    bucket = "text_backend_complex" if text else "default_image_backend_t2i"
    if has_project_model(project, media):
        return "configured"
    selection = prefs.complex_source if text else prefs.t2i_source
    if selection == "configured":
        async with async_session_factory() as session:
            if await SystemSettingRepository(session).get(bucket):
                return "configured"
        selection = prefs.text_source if text else prefs.image_source
    return model_reference(selection, media)


@router.put("/services/defaults", dependencies=[Depends(reject_embedded_agent)])
async def save_defaults(change: StudioDefaults, user: CurrentUser):
    previous = await defaults(user)
    # The service controls only change switches and the preferred video engine.
    for key, _ in PERSONAL_MODELS.values():
        setattr(change, key, getattr(previous, key))
    if change.video and change.video != previous.video and change.video not in await svc.available_engines():
        raise HTTPException(422, "未配置该视频模型")
    async with async_session_factory() as session:
        await SystemSettingRepository(session).upsert(_preference_key(user), change.model_dump_json())
        await session.commit()
    return change


class StudioPicture(BaseModel):
    aspect_ratio: Literal["9:16", "16:9", "1:1"] = "9:16"
    prompt: str = Field(min_length=1, max_length=4000, pattern=r"\S")


@router.post("/{project_name}/image", dependencies=[Depends(reject_embedded_agent)])
async def picture(project_name: str, request: StudioPicture, user: CurrentUser):
    prefs = await defaults(user)
    if not prefs.image:
        raise HTTPException(409, "已停用图片生成")
    project = svc.root(project_name)
    record = await asyncio.to_thread(get_project_manager().load_project, project_name)
    provider, model, ext, data = await short_providers.image_bytes(
        project_name,
        record,
        user.id,
        await effective_source(user, prefs, "image", record),
        request.prompt,
        request.aspect_ratio,
    )
    with BytesIO(data) as stream:
        result = await attach(
            project_name, UploadFile(stream, filename="AI · " + request.prompt[:48] + ext, size=len(data))
        )
    await asyncio.to_thread(
        svc.store,
        (project / result["path"]).with_suffix(".image.json"),
        {
            "provider": provider,
            "model": model,
            "prompt": request.prompt,
            "created": time.time(),
            "file": result["path"],
        },
    )
    return result


@router.get("/{project_name}/text-chat")
async def conversations(project_name: str, user: CurrentUser):
    prefs = await defaults(user)
    source = "configured"
    if prefs.text_source != "configured" or prefs.complex_source != "configured":
        record = await asyncio.to_thread(get_project_manager().load_project, project_name)
        source = await effective_source(user, prefs, "text", record)
    label = "默认文本模型" if source == "configured" else "Codex · " + source.partition("/")[2]
    return {
        "provider": label if prefs.text else "",
        "threads": short_text.history(project_name, user.id),
        "new_id": uuid.uuid4().hex,
    }


@router.post("/{project_name}/text-chat")
async def send_text(project_name: str, user: CurrentUser, turn: short_text.Turn):
    prefs = await defaults(user)
    if not prefs.text:
        raise HTTPException(409, "已停用文字助手")
    source = "configured"
    if prefs.text_source != "configured" or prefs.complex_source != "configured":
        record = await asyncio.to_thread(get_project_manager().load_project, project_name)
        source = await effective_source(user, prefs, "text", record)
    return await short_text.converse(project_name, user.id, turn, source=source)


@router.get("")
async def overview(user: CurrentUser):
    engines = await svc.available_engines()
    prefs = await defaults(user)
    prefs.image_source = await effective_source(user, prefs, "image", {})
    return await asyncio.to_thread(_overview, user, engines, prefs)


def _overview(user, engines, prefs):
    pm = get_project_manager()
    entries = []
    unsupported = 0
    unavailable = []
    for name in pm.list_projects():
        try:
            project = pm.load_project(name)
            if is_reference_video_project(project):
                entries.append(svc.work_summary(pm, name, project))
            else:
                unsupported += 1
        except OSError, ValueError, KeyError, TypeError, AttributeError:
            unavailable.append(name)
    entries.sort(key=lambda entry: entry["modified"], reverse=True)
    return {
        "preferred_engine": prefs.video,
        "images_enabled": prefs.image,
        "image_configured": prefs.image_source == "configured",
        "projects": entries,
        "unavailable": unavailable,
        "unsupported": unsupported,
        "draft_scope": hashlib.sha256(str(user.id).encode()).hexdigest(),
        "engines": {k: v["label"] for k, v in engines.items()},
        "capabilities": {k: svc.capabilities(v) for k, v in engines.items()},
    }


@router.get("/engine/{key}/quote")
async def quote(key: str, frames: int, fps: int, size: str, audio: bool, images: int, motion: bool = False):
    from arcreel_market_core.video_backend_contract import VideoGenerationRequest
    from server.services.admission.cost_estimation import load_video_price_source, quote_video_call

    engine = (await svc.available_engines()).get(key)
    if not engine or not engine.get("provider"):
        return {"amount": None}
    if not (1 <= frames <= 3600 and 1 <= fps <= 60 and 0 <= images <= 6 and len(size) <= 9):
        raise HTTPException(422, "请检查视频参数")
    provider, model = engine["provider"], engine["model"]
    async with async_session_factory() as session:
        source = await load_video_price_source(session, provider, model)
    duration = frames / fps
    request = VideoGenerationRequest(
        prompt="",
        output_path=Path("estimate.mp4"),
        resolution=size,
        duration_seconds=math.ceil(duration),
        generate_audio=audio,
        reference_images=[Path("image.png")] * images,
    )
    # The generic request uses whole seconds. Tela bills and displays the exact frame duration.
    usage = svc.reference_usage(duration=duration, size=size, audio=audio, images=images, motion=motion)
    payload = quote_video_call(provider, model, request, source, custom_usage=usage).to_payload()
    payload["request_duration_seconds"] = duration
    return payload


@router.get("/engine/{key}/status")
async def health(key: str):
    return await svc.engine_status(key)


_sample_limit = asyncio.Semaphore(2)
_catalog_limit = asyncio.Lock()


@router.post("/services/catalog", dependencies=[Depends(reject_embedded_agent)])
async def update_catalog(request: Request, user: CurrentUser):
    if os.getenv("ARCREEL_SKIP_CATALOG_SYNC") == "1":
        raise HTTPException(403)
    if _catalog_limit.locked():
        raise HTTPException(409)
    async with _catalog_limit:
        return {"ok": await request.app.state.sync_catalog()}


@router.get("/services/example", dependencies=[Depends(reject_embedded_agent)])
async def sample_footage(user: CurrentUser):
    """A small deterministic local clip for the first edit. No external media or model calls."""
    async with _sample_limit:
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "example.mp4"
            await svc.ffmpeg(
                "-f",
                "lavfi",
                "-i",
                "gradients=size=720x1280:rate=24:duration=4:c0=0x10234a:c1=0x684db8:c2=0xffad76:nb_colors=3:speed=0.22:seed=9",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=4",
                "-af",
                "volume=0.15,afade=t=in:d=0.5,afade=t=out:st=3:d=1",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-threads",
                "2",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-movflags",
                "+faststart",
                str(target),
            )
            data = await asyncio.to_thread(target.read_bytes)
    return Response(data, media_type="video/mp4")


@router.get("/services/status")
async def service_status(user: CurrentUser):
    engines = await svc.available_engines()

    async def check(key):
        state = await svc.engine_status(key, engines[key])
        return {**state, "key": key, "name": engines[key]["label"], **svc.capabilities(engines[key])}

    statuses = await asyncio.gather(*(check(key) for key in engines))
    free = (await asyncio.to_thread(shutil.disk_usage, get_project_manager().projects_dir)).free
    return {
        "defaults": (await defaults(user)).model_dump(),
        "engines": statuses,
        "catalog": "blocked"
        if os.getenv("ARCREEL_SKIP_CATALOG_SYNC") == "1"
        else "auto"
        if os.getenv("SHORTSTUDIO_CATALOG_SYNC") == "1"
        else "manual",
        "free": free,
    }


@router.get("/characters/catalog", dependencies=[Depends(reject_embedded_agent)])
def character_catalog(user: CurrentUser):
    return shared_characters.catalog(get_project_manager())


@router.get("/{project_name}")
def desk(project_name: str):
    pm = get_project_manager()
    project = pm.load_project(project_name)
    if not is_reference_video_project(project):
        raise HTTPException(422, "此工程格式不支持短视频编辑，原文件已保留。")
    path = svc.root(project_name)
    shots = []
    ready = []
    for episode in project["episodes"]:
        if episode.get("script_file"):
            try:
                script = pm.load_script_readonly(project_name, episode["script_file"])
            except FileNotFoundError:
                # A new single-video project reserves its script path before the first edit.
                continue
            ready.append(episode["episode"])
            shots.extend({**unit, "episode": episode["episode"]} for unit in script.get("video_units", []))
    files = svc.project_media(path).keys()
    names = {}
    if any(key.startswith("source/shorts/library/") for key in files):
        names = studio_library.project_media_names(pm, project_name)
    drafts = {file.stem: svc.read(file) for file in svc.folder(path).glob("E*U*.draft")}
    if shots:
        versions = VersionManager(path)
        for shot in shots:
            shot["edit_revision"] = _revision(shot, drafts.get(shot["unit_id"]))
            if (shot.get("generated_assets") or {}).get("video_clip"):
                shot["current_version"] = versions.get_current_version("reference_videos", shot["unit_id"])
    return {
        "shots": shots,
        "project_image_model": has_project_model(project, "image"),
        "drafts": drafts,
        "media": sorted(files),
        "media_names": {**names, **svc.media_labels(path)},
        "actors": shared_characters.actors(pm, project_name, project),
        "episodes": ready,
        "single": project.get("content_mode") == "ad",
        "aspect": project.get("aspect_ratio", "9:16"),
        "cut_fps": project.get("cut_fps", 30),
    }


@router.put("/{project_name}/character-views")
def save_character_views(project_name: str, change: short_assets.CharacterViews):
    shared_characters.save(get_project_manager(), project_name, change)
    return {"views": change.views}


@router.post("/{project_name}/link-character", dependencies=[Depends(reject_embedded_agent)])
def link_character(project_name: str, selection: shared_characters.Link):
    return shared_characters.link(get_project_manager(), project_name, selection)


@router.get("/{project_name}/reference-sets")
def reference_sets(project_name: str):
    return short_assets.list_sets(svc.root(project_name))


@router.post("/{project_name}/reference-sets")
def save_reference_set(project_name: str, item: short_assets.ReferenceSet):
    return short_assets.save(svc.root(project_name), item)


@router.post("/{project_name}/reference-sets/{key}/reuse")
def reuse_reference_set(project_name: str, key: str, source: str):
    return short_assets.reuse(svc.root(source), svc.root(project_name), key)


@router.get("/{project_name}/media")
def asset(project_name: str, path: str):
    return FileResponse(svc.media(svc.root(project_name), path), headers={"X-Content-Type-Options": "nosniff"})


@router.get("/{project_name}/versions")
async def versions(project_name: str):
    directory = await asyncio.to_thread(lambda: svc.folder(svc.root(project_name)))
    results = []
    for path in await asyncio.to_thread(lambda: list(directory.glob("?" * 32 + ".json"))):
        try:
            data = await asyncio.to_thread(svc.read, path)
            if (
                not isinstance(data, dict)
                or not isinstance(data.get("plan"), dict)
                or not isinstance(data.get("created"), (int, float))
            ):
                continue
            if await asyncio.to_thread(path.with_suffix(".task").exists):
                data.update(await asyncio.to_thread(svc.read, path.with_suffix(".task")))
        except OSError, ValueError, TypeError:
            continue
        if data.get("task") and not data.get("finished"):
            task = await get_generation_queue().get_task(data["task"])
            if task:
                data["status"] = task["status"]
                if task["status"] in ("failed", "cancelled", "succeeded"):
                    message = str(task.get("error_message") or task.get("error") or "")
                    data.update(phase=task["status"])
                    if message.startswith("[restart_lost"):
                        data["error"] = "服务重启后无法接续，请先核对引擎任务和使用记录，再决定是否重新生成。"
                    elif message and not data.get("error"):
                        data["error"] = message[:400]
        if data.get("finished") and not data.get("status"):
            if data.get("file"):
                data["status"] = "succeeded"
            elif data.get("phase") == "已停止":
                data["status"] = "cancelled"
            elif data.get("error") or data.get("phase") == "失败":
                data["status"] = "failed"
        if data.get("exports"):
            data["phase"] = "已导出"
        results.append(data)
    return sorted(results, key=lambda item: item["created"], reverse=True)


@router.get("/{project_name}/deliveries")
async def deliveries(project_name: str):
    from lib.edit_timeline import EditTimelineService
    from server.services.studio_deliveries import catalogue

    timelines = await EditTimelineService(get_project_manager()).list_timelines(project_name)
    root = await asyncio.to_thread(svc.root, project_name)
    return await asyncio.to_thread(catalogue, root, await versions(project_name), {t.id: t for t in timelines})


class ReviewNote(BaseModel):
    seconds: float = Field(ge=0, le=86400, allow_inf_nan=False)
    text: str = Field(min_length=1, max_length=500, pattern=r"\S")


@router.get("/{project_name}/notes/{ticket}")
def review_notes(project_name: str, ticket: str, user: CurrentUser):
    item = svc.ticket_path(svc.root(project_name), ticket)
    directory = safe_join(item.parent, "review", hashlib.sha256(str(user.id).encode()).hexdigest(), ticket)
    if not item.is_file() or not directory.is_dir():
        return []
    return sorted((svc.read(p) for p in directory.glob("*.note") if not p.is_symlink()), key=lambda n: n["seconds"])


@router.post("/{project_name}/notes/{ticket}")
def mark_version(project_name: str, ticket: str, user: CurrentUser, note: ReviewNote):
    item = svc.ticket_path(svc.root(project_name), ticket)
    if not item.is_file() or not svc.read(item).get("file"):
        raise HTTPException(404, "无效版本")
    directory = safe_join(item.parent, "review", hashlib.sha256(str(user.id).encode()).hexdigest(), ticket)
    directory.mkdir(parents=True, exist_ok=True)
    svc.store(directory / f"{uuid.uuid4().hex}.note", note.model_dump())
    return note


class CutMedia(BaseModel):
    episode: int = Field(ge=1)
    path: str
    library_id: str = ""
    duration: float = Field(default=3, ge=0.5, le=60)
    label: str = Field(default="", max_length=150)


@router.post("/{project_name}/cut-media")
async def prepare_cut_media(project_name: str, data: CutMedia, _t: Translator, user: CurrentUser):
    from lib.bgm.service import BgmLibraryService

    pm = get_project_manager()
    project = await asyncio.to_thread(svc.root, project_name)
    if data.library_id:
        index = await asset_routes.catalog(user, project_name)
        entry = next(
            (
                x
                for x in index["items"]
                if x["id"] == data.library_id and not x["archived"] and data.path in studio_library.paths(x["details"])
            ),
            None,
        )
        if not entry or (
            entry["kind"] not in {"video", "audio", "image"}
            and not any(p["path"] == data.path for p in entry["details"]["photos"])
        ):
            raise HTTPException(404, "找不到资产")
        source = await asyncio.to_thread(studio_library.resolve, pm, entry["origin"], data.path)
    else:
        source = await asyncio.to_thread(svc.media, project, data.path)
    ext = source.suffix.lower()
    name = data.label.strip()[:95] or source.name
    if ext in {".wav", ".m4a", ".mp3"}:
        if (await asyncio.to_thread(source.stat)).st_size > 128 * 1024 * 1024:
            raise HTTPException(400, "音频文件过大")
        track = await BgmLibraryService(pm).upload(
            project_name,
            filename=name if name.lower().endswith(ext) else name + ext,
            content=await asyncio.to_thread(source.read_bytes),
        )
        return {"music": track}
    still = ext in {".png", ".webp", ".jpg", ".jpeg"}
    if still:
        fps = (await asyncio.to_thread(pm.load_project, project_name)).get("cut_fps", 30)
        dest = (await asyncio.to_thread(svc.folder, project)) / (uuid.uuid4().hex + ".mp4")
        await svc.ffmpeg(
            "-loop",
            "1",
            *local_file_input(source),
            "-t",
            str(data.duration),
            "-an",
            "-vf",
            "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-r",
            str(fps if fps in (24, 25, 30) else 30),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(dest),
        )
        source = dest
    stream = (await probe_media(source)).first_stream("video")
    if not stream or not stream.duration_seconds:
        raise HTTPException(422, "无法读取视频时长")
    result = await start_clip(
        project_name,
        data.episode,
        units.AddUnitRequest(prompt=name, note=name, duration_seconds=max(1, round(stream.duration_seconds))),
        _t,
    )
    unit = result["unit_id"]
    with await asyncio.to_thread(source.open, "rb") as handle:
        await units.upload_unit_video(
            project_name,
            data.episode,
            unit,
            _t,
            file=UploadFile(file=handle, filename=source.name, size=(await asyncio.to_thread(source.stat)).st_size),
        )
    return {"unit": unit}


@router.post("/{project_name}/import")
async def attach(project_name: str, file: UploadFile):
    ext = Path(file.filename or "").suffix.lower()
    if (
        ext not in svc.MEDIA
        or not file.size
        or file.size > (1024 if ext in {".mp4", ".mov", ".webm"} else 128) * 1024 * 1024
    ):
        raise HTTPException(400, "视频最大 1 GB，图片和音频最大 128 MB")
    project = await asyncio.to_thread(svc.root, project_name)
    dest = (await asyncio.to_thread(svc.folder, project)) / (uuid.uuid4().hex + ext)
    with await asyncio.to_thread(dest.open, "xb") as out:
        while chunk := await file.read(1024 * 1024):
            await asyncio.to_thread(out.write, chunk)
    try:
        await probe_media(dest)
    except Exception as exc:
        # hard-delete: rollback -- discard rejected media upload
        dest.unlink(missing_ok=True)
        raise HTTPException(400, "媒体无法读取") from exc
    label = (file.filename or "").replace("\\", "/").split("/")[-1].strip()[:150]
    if label:
        await asyncio.to_thread(svc.store, dest.with_suffix(ext + ".label"), label)
    return {"path": dest.relative_to(project).as_posix()}


@router.post("/{project_name}/prepare")
async def prepare_media(project_name: str, change: studio_tools.Selection):
    return await studio_tools.prepare(svc.root(project_name), change)


@router.get("/{project_name}/facts")
async def media_facts(project_name: str, path: str, summary_only: bool = False):
    return await studio_tools.facts(svc.root(project_name), path, summary_only=summary_only)


@router.post("/{project_name}/motion")
async def motion(project_name: str, path: str):
    project = await asyncio.to_thread(svc.root, project_name)
    src = await asyncio.to_thread(svc.media, project, path)
    info = await probe_media(src)
    video = info.first_stream("video")
    if not video or not video.duration_seconds or video.duration_seconds > 30:
        raise HTTPException(400, "请先在时间线中截取不超过 30 秒的视频")
    target = (await asyncio.to_thread(svc.folder, project)) / (
        "motion-" + await asyncio.to_thread(svc.digest, src) + ".mp4"
    )
    if not await asyncio.to_thread(target.exists):
        tmp = target.with_name(uuid.uuid4().hex + ".mp4")
        await svc.ffmpeg(
            *local_file_input(src),
            "-vf",
            "fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            str(tmp),
        )
        tmp.replace(target)
    label_file = src.with_suffix(src.suffix + ".label")
    if src != target:
        if label_file.is_file():
            name = (await asyncio.to_thread(svc.media_labels, project)).get(path)
        elif path.startswith("source/shorts/library/"):
            names = await asyncio.to_thread(studio_library.project_media_names, get_project_manager(), project_name)
            name = names.get(path)
        else:
            name = src.name
        if name:
            await asyncio.to_thread(svc.store, target.with_suffix(".mp4.label"), name)
    beats = []
    if info.first_stream("audio"):
        raw = await svc.ffmpeg(
            *local_file_input(src), "-vn", "-af", "lowpass=f=135", "-ar", "1000", "-ac", "1", "-f", "s16le", "pipe:1"
        )
        samples = array("h", raw)
        power = [sum(x * x for x in samples[i : i + 40]) for i in range(0, len(samples), 40)]
        for i in sorted(range(len(power)), key=power.__getitem__, reverse=True):
            t = round(i * 0.04, 2)
            if power[i] > max(power) * 0.18 and all(abs(t - x) >= 0.29 for x in beats):
                beats.append(t)
    return {
        "motion": target.relative_to(project).as_posix(),
        "beats": sorted(beats),
        "audio": bool(info.first_stream("audio")),
        "seconds": video.duration_seconds,
        "frames": math.ceil((video.duration_seconds * 24 - 1) / 8) * 8 + 1,
    }


_DRAFT_CONFLICT = "其他窗口已更新此片段。请复制要保留的内容，放弃本地修改后刷新再编辑。"


def _revision(unit: dict, draft: dict | None) -> str:
    values = [unit.get(k) for k in ("unit_id", "text", "note", "duration_seconds")]
    return hashlib.sha256(json.dumps([values, draft], sort_keys=True).encode()).hexdigest()


@router.post("/{project_name}/episodes/{episode}/units", status_code=201)
async def start_clip(project_name: str, episode: int, req: units.AddUnitRequest, _t: Translator):
    result = await units.add_unit(project_name, episode, req, _t)
    unit = result["unit"]
    return {"unit_id": unit["unit_id"], "revision": _revision(unit, None)}


class DraftEdit(BaseModel):
    plan: svc.Plan
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    update: units.PatchUnitRequest


@router.put("/{project_name}/draft")
async def edit_draft(project_name: str, edit: DraftEdit, _t: Translator):
    """Serialize the script edit and draft write across workbench clients."""
    plan = edit.plan
    path = await asyncio.to_thread(lambda: svc.folder(svc.root(project_name)) / (plan.unit + ".draft"))
    lock = portalocker.Lock(path.with_suffix(".draft.lock"), mode="a", timeout=0)
    try:
        with lock:
            _, script, script_file = await units._read_episode_script(project_name, plan.episode, _t)
            unit = units._find_unit(script, plan.unit, _t)
            draft = await asyncio.to_thread(lambda: svc.read(path) if path.exists() else None)
            if edit.revision != _revision(unit, draft):
                raise HTTPException(409, _DRAFT_CONFLICT)
            fields = edit.update.model_dump(exclude_none=True)
            if "prompt" not in fields:
                raise HTTPException(422, "请先填写创作描述")
            fields["text"] = fields.pop("prompt")
            result = await units._commit_episode_edit(
                project_name,
                plan.episode,
                script_file,
                script,
                [{"op": "update", "id": plan.unit, "fields": fields}],
            )
            units.require_script_edit_result(result, operation_not_found=True)
            saved = units._find_unit(await units._read_script(project_name, result.script), plan.unit, _t)
            record = {"plan": plan.model_dump(), "text": saved["text"]}
            await asyncio.to_thread(svc.store, path, record)
            return record
    except portalocker.exceptions.LockException as exc:
        raise HTTPException(409, _DRAFT_CONFLICT) from exc


@router.post("/{project_name}/draft")
async def save_draft(project_name: str, plan: svc.Plan, _t: Translator):
    _, script, _ = await units._read_episode_script(project_name, plan.episode, _t)
    unit = units._find_unit(script, plan.unit, _t)
    record = {"plan": plan.model_dump(), "text": unit["text"]}

    def create():
        path = svc.folder(svc.root(project_name)) / (plan.unit + ".draft")
        try:
            with portalocker.Lock(path.with_suffix(".draft.lock"), mode="a", timeout=0):
                if path.exists():
                    if svc.read(path) == record:
                        return
                    raise HTTPException(409, _DRAFT_CONFLICT)
                svc.store(path, record)
        except portalocker.exceptions.LockException as exc:
            raise HTTPException(409, _DRAFT_CONFLICT) from exc

    await asyncio.to_thread(create)
    return record


@router.post("/{project_name}/render")
async def generate(project_name: str, plan: svc.Plan, user: CurrentUser, _t: Translator, include_markers: bool = False):
    svc.generation_prompt(plan, include_markers)
    project = await asyncio.to_thread(svc.root, project_name)
    _, script, script_file = await units._read_episode_script(project_name, plan.episode, _t)
    unit = units._find_unit(script, plan.unit, _t)
    engines = await svc.available_engines()
    if not plan.engine:
        plan.engine = (await defaults(user)).video or (next(iter(engines)) if len(engines) == 1 else "")
    engine = engines.get(plan.engine)
    if not engine:
        raise HTTPException(400, "请在默认模型中选择可用的视频模型")
    svc.endpoint(engine)
    svc.validate_plan(engine, plan)
    hashes = {}
    for rel in [*plan.images, plan.motion, plan.voice]:
        if rel:
            hashes[rel] = await asyncio.to_thread(svc.digest, await asyncio.to_thread(svc.media, project, rel))
    if plan.audio == "forced" and (
        not plan.motion
        or plan.voice
        or not (await probe_media(await asyncio.to_thread(svc.media, project, plan.motion))).first_stream("audio")
    ):
        raise HTTPException(400, "请选带原声的动作片并关闭独立声线")
    ticket = uuid.uuid4().hex
    path = await asyncio.to_thread(svc.ticket_path, project, ticket)
    data = {
        "id": ticket,
        "include_markers": include_markers,
        "plan": plan.model_dump(),
        "text": unit["text"],
        "hashes": hashes,
        "created": time.time(),
        "phase": "排队",
        "engine_hash": svc.fingerprint(engine),
    }
    await asyncio.to_thread(svc.store, path, data)
    try:
        result = await get_generation_queue().enqueue_task(
            project_name=project_name,
            task_type="reference_video",
            media_type="video",
            resource_id=plan.unit,
            payload={"short_render": ticket, "short_provider": engine["provider"]},
            script_file=script_file,
            provider_id=engine["provider"],
            user_id=user.id,
        )
    except Exception:
        # hard-delete: rollback -- submission did not create a new task
        path.unlink(missing_ok=True)
        raise
    if result.get("deduped"):
        # hard-delete: rollback -- submission did not create a new task
        path.unlink(missing_ok=True)
        raise HTTPException(409, "已有生成任务，请等待完成")
    # Keep the task link separate to avoid overwriting worker progress on fast claims.
    await asyncio.to_thread(svc.store, path.with_suffix(".task"), {"task": result["task_id"]})
    return {"id": ticket, "task": result["task_id"]}


@router.post("/{project_name}/stop/{ticket}")
async def stop(project_name: str, ticket: str):
    path = await asyncio.to_thread(lambda: svc.ticket_path(svc.root(project_name), ticket))
    queue = get_generation_queue()
    task_id = (await asyncio.to_thread(svc.read, path.with_suffix(".task")))["task"]
    task = await queue.get_task(task_id)
    if not task or task["project_name"] != project_name or task["payload"].get("short_render") != ticket:
        raise HTTPException(409, "任务已变化")
    if task["status"] == "queued":
        return await queue.cancel_task(task_id)
    if task["status"] == "running":
        path.with_suffix(".cancel").touch()
        return {"phase": "已请求停止接收结果"}
    raise HTTPException(409, "任务已结束")


@router.post("/{project_name}/publish/{ticket}")
async def publish(
    project_name: str,
    ticket: str,
    _t: Translator,
    crop: bool = False,
    original: bool = True,
    trim: bool = False,
    intent: Literal["use", "export", "both"] = "both",
    keep_prompt: bool = False,
):
    project = await asyncio.to_thread(svc.root, project_name)
    path = await asyncio.to_thread(svc.ticket_path, project, ticket)
    state = await asyncio.to_thread(svc.read, path)
    plan = svc.Plan.model_validate(state["plan"])
    _, script, _ = await units._read_episode_script(project_name, plan.episode, _t)
    if (
        intent != "export"
        and units._find_unit(script, plan.unit, _t)["text"] != state["text"]
        and not (intent == "use" and keep_prompt)
    ):
        raise HTTPException(409, "创作描述已变化，请载入对应版本的参数并保存后再选用")
    candidate = await asyncio.to_thread(svc.media, project, state["file"])
    if intent == "use":
        result = await _use_video(project_name, plan, _t, candidate)
        state.setdefault("selections", []).append(result["version"])
        await asyncio.to_thread(svc.store, path, state)
        return result
    target = path.with_name("cut-" + uuid.uuid4().hex + ".mp4")
    args = local_file_input(candidate)
    if original and plan.motion:
        if state["hashes"][plan.motion] != await asyncio.to_thread(
            svc.digest, await asyncio.to_thread(svc.media, project, plan.motion)
        ):
            raise HTTPException(409, "原声素材已变更")
        audio = await asyncio.to_thread(svc.media, project, plan.motion)
        info = await probe_media(audio)
        stream = info.first_stream("video")
        if not stream or not stream.duration_seconds or not info.first_stream("audio"):
            raise HTTPException(400, "无法读取原声音轨或视频时长")
        duration = stream.duration_seconds
        args += [*local_file_input(audio), "-map", "0:v:0", "-map", "1:a:0", "-t", str(duration), "-c:a", "copy"]
    else:
        args += ["-map", "0:v:0", "-map", "0:a?", "-c:a", "copy"]
        if trim and not plan.motion:
            args += ["-frames:v", str(plan.frames), "-t", str(plan.frames / plan.fps)]
    if crop:
        args += [
            "-vf",
            r"crop=trunc(min(iw\,ih*9/16)/2)*2:trunc(min(ih\,iw*16/9)/2)*2",
            "-c:v",
            "libx264",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
        ]
    elif trim or (original and plan.motion):
        args += ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p"]
    else:
        args += ["-c:v", "copy"]
    await svc.ffmpeg(*args, "-movflags", "+faststart", str(target))
    video = (await probe_media(target)).first_stream("video")
    if not video or not video.duration_seconds:
        raise HTTPException(422, "无法验证成片，请检查生成结果")
    result = await _use_video(project_name, plan, _t, target) if intent == "both" else None
    export = {
        "seconds": video.duration_seconds,
        "size": video.dimensions or svc.export_size(plan.size, crop),
        "fps": round(video.packet_count / video.duration_seconds, 3),
        "file": target.relative_to(project).as_posix(),
        "version": result["version"] if result else len(state.get("exports", [])) + 1,
        "intent": intent,
        "at": time.time(),
        "original": original,
        "trim": trim,
        "crop": crop,
    }
    state.setdefault("exports", []).append(export)
    state["phase"] = "已导出"
    await asyncio.to_thread(svc.store, path, state)
    return export


async def _use_video(project_name: str, plan: svc.Plan, _t: Translator, target: Path):
    """Reuse the normal versioned upload. Selecting a take does not create an export."""
    with await asyncio.to_thread(target.open, "rb") as stream:
        return await units.upload_unit_video(
            project_name,
            plan.episode,
            plan.unit,
            _t,
            file=UploadFile(file=stream, filename=target.name, size=(await asyncio.to_thread(target.stat)).st_size),
        )


class SaveClipAs(BaseModel):
    title: str = Field(min_length=1, max_length=80, pattern=r"\S")
    unit: str = Field(pattern=r"^E[0-9]+U[0-9]+$")
    episode: int = Field(ge=1)


@router.post("/{project_name}/save-clip-as", dependencies=[Depends(reject_embedded_agent)])
async def save_clip_as(project_name: str, request: SaveClipAs, user: CurrentUser, _t: Translator):
    from server.routers.projects.projects import create_project
    from server.routers.projects.schemas import CreateProjectRequest
    from server.routers.projects.script_routes import start_episode_blank_script
    from server.services import studio_copy

    pm = get_project_manager()
    _, script, _ = await units._read_episode_script(project_name, request.episode, _t)
    unit = units._find_unit(script, request.unit, _t)
    project = await asyncio.to_thread(pm.load_project, project_name)
    snap = await asyncio.to_thread(studio_copy.snapshot, pm, project_name, unit, await versions(project_name), user.id)
    current = snap[-1]
    old_version = (
        await asyncio.to_thread(
            lambda: VersionManager(svc.root(project_name)).get_current_version("reference_videos", request.unit)
        )
        if current
        else None
    )
    created = await create_project(
        CreateProjectRequest(title=request.title.strip(), aspect_ratio=project.get("aspect_ratio") or "9:16"), _t
    )
    dest = created["name"]
    await start_episode_blank_script(dest, 1)
    result = await start_clip(
        dest,
        1,
        units.AddUnitRequest(prompt=unit["text"], duration_seconds=unit.get("duration_seconds"), note=unit.get("note")),
        _t,
    )
    key = result["unit_id"]
    version = None
    if current:
        with await asyncio.to_thread(current.open, "rb") as handle:
            video = await units.upload_unit_video(
                dest,
                1,
                key,
                _t,
                file=UploadFile(
                    file=handle, filename=current.name, size=(await asyncio.to_thread(current.stat)).st_size
                ),
            )
            version = video["version"]
    await asyncio.to_thread(studio_copy.install, pm, project_name, dest, key, snap, old_version, version)
    return {"name": dest}
