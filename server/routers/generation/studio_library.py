"""Studio catalog. Project media is published only through an explicit selection."""

import asyncio
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse

from lib.db import async_session_factory
from lib.infra.media_probe import probe_media
from lib.project.project_manager import get_project_manager
from server.http.auth import CurrentUser, reject_embedded_agent
from server.services import shorts
from server.services import studio_library as library
from server.services.assets.global_library import list_global_assets_service

router = APIRouter(prefix="/library", dependencies=[Depends(reject_embedded_agent)])
_UPLOAD = re.compile(r"source/shorts/[a-f0-9]{32}\.[a-z0-9]{3,4}")


async def _favorites():
    data = []
    while True:
        page = await list_global_assets_service(async_session_factory, limit=200, offset=len(data))
        data.extend(page["items"])
        if len(data) >= page["total"] or not page["items"]:
            return data


@router.get("/index")
async def catalog(user: CurrentUser, project: str = ""):
    return await asyncio.to_thread(library.catalog, get_project_manager(), project, await _favorites())


@router.post("/change")
async def change(cmd: library.Command, user: CurrentUser):
    uploads = set()
    if cmd.path:
        if (
            not cmd.project
            or cmd.id
            or not cmd.details
            or cmd.action != "save"
            or cmd.kind not in ("image", "audio", "video")
            or cmd.details.file != cmd.path
        ):
            raise HTTPException(400, "请重新选择有效的项目媒体")
        uploads.add(cmd.path)
    elif cmd.details:
        uploads = {p for p in library.paths(cmd.details.model_dump()) if p and _UPLOAD.fullmatch(p)}
    return await asyncio.to_thread(library.commit, get_project_manager(), cmd, await _favorites(), uploads)


@router.get("/media")
def media(path: str, user: CurrentUser, project: str = ""):
    pm = get_project_manager()
    if not _UPLOAD.fullmatch(path) and not any(
        library._visible(row, project) and path in library.paths(row["details"]) for row in library._read(pm).values()
    ):
        raise HTTPException(404, "找不到资产")
    return FileResponse(
        shorts.media(library.vault(pm), path), headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private"}
    )


@router.post("/upload")
async def upload(file: UploadFile, user: CurrentUser):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in shorts.MEDIA or not file.size or file.size > (1024 if ext in library.VIDEO else 128) * 1024 * 1024:
        raise HTTPException(400, "视频最大 1 GB，图片和音频最大 128 MB")
    root = library.vault(get_project_manager())
    dest = (await asyncio.to_thread(shorts.folder, root)) / (uuid.uuid4().hex + ext)
    try:
        with dest.open("xb") as out:
            while chunk := await file.read(1024 * 1024):
                await asyncio.to_thread(out.write, chunk)
        await probe_media(dest)
    except Exception as exc:
        # hard-delete: rollback -- discard rejected media upload
        dest.unlink(missing_ok=True)
        raise HTTPException(400, "媒体无法读取") from exc
    return {"path": dest.relative_to(root).as_posix()}
