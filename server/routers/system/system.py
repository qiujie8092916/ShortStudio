"""系统级端点：诊断摘要预览和下载。"""

import tempfile
import zipfile
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import IO

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from lib.infra.async_thread import run_sync_transaction
from server.http.i18n import Translator
from server.services.system.diagnostics import public_summary

router = APIRouter()
_SPOOL_MAX = 50 * 1024 * 1024


@router.get("/system/diagnostics/preview")
def preview_diagnostics() -> dict[str, str]:
    return {"summary": public_summary()}


def _write_diagnostics_zip(spooled: IO[bytes]) -> None:
    """Export only the fields displayed in the preview. Never include raw logs."""
    with zipfile.ZipFile(spooled, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("diagnostics.txt", public_summary())
    spooled.seek(0)


@router.get("/system/logs/download")
async def download_logs(_t: Translator) -> StreamingResponse:
    """仅打包可预览的系统摘要。"""
    spooled = tempfile.SpooledTemporaryFile(max_size=_SPOOL_MAX)  # noqa: SIM115 -- 句柄要活过本函数、随 StreamingResponse 流式读完才关，不能收进 with
    try:
        await run_sync_transaction(_write_diagnostics_zip, spooled)
    except BaseException:
        spooled.close()
        raise

    ts = datetime.now(UTC).strftime("%Y-%m-%d-%H%MZ")
    filename = f"shortstudio-diagnostics-{ts}.zip"

    def _iter() -> Iterator[bytes]:
        try:
            while chunk := spooled.read(64 * 1024):
                yield chunk
        finally:
            spooled.close()

    return StreamingResponse(
        _iter(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
