"""ShortStudio remote operations share the editor's validation, revisions, queue and deliveries."""

import asyncio
import base64
from io import BytesIO
from typing import Any, Literal

from fastapi import UploadFile
from mcp.server.mcpserver.tools import Tool

from lib.i18n import _
from server.agent_toolset.remote import authenticated_caller
from server.http.auth import CurrentUserInfo
from server.routers.generation import shorts as editor
from server.routers.generation import studio_library
from server.routers.projects.projects import create_project as new_project
from server.routers.projects.schemas import CreateProjectRequest
from server.routers.projects.script_routes import start_episode_blank_script
from server.services import shared_characters, short_assets, shorts

# Only retain declarations which work on short-video projects. Embedded tools
# are selected separately and never inherit this transport's privileges.
SHARED = frozenset(
    [
        "list_projects",
        "get_project_content",
        "list_project_files",
        "get_episode_script",
        "get_timeline",
        "manage_timeline",
        "edit_timeline",
        "render_final_cut",
        "export_jianying_draft",
        "list_active_tasks",
        "cancel_task",
        "get_project_cost",
        "list_resource_versions",
        "restore_resource_version",
        "list_trash_records",
        "restore_trash_record",
        "inspect_images",
        "inspect_video_units",
        "list_global_assets",
        "apply_global_assets",
        "save_asset_to_global_library",
    ]
)


def actor():
    caller = authenticated_caller()
    return CurrentUserInfo(id=str(caller.user_id), sub="external-mcp", role="user")


async def create_project(title: str, aspect_ratio: Literal["9:16", "16:9"] = "9:16") -> dict[str, Any]:
    """Create a ShortStudio work and initialize its first editable episode."""
    actor()
    created = await new_project(CreateProjectRequest(title=title, aspect_ratio=aspect_ratio), _)
    await start_episode_blank_script(created["name"], 1)
    return {"name": created["name"], "episode": 1}


async def get_short_services() -> dict[str, Any]:
    """List available short video engines, frame limits and connection status."""
    return await editor.service_status(actor())


async def generate_short_image(project: str, request: editor.StudioPicture) -> dict[str, Any]:
    """Generate an approved image with the selected image source and save it in project media."""
    return await editor.picture(project, request, actor())


async def get_short_work(project: str) -> dict[str, Any]:
    """Read shots, edit_revision, draft plans, characters and project media paths."""
    return await asyncio.to_thread(editor.desk, project)


async def get_short_versions(project: str) -> dict[str, Any]:
    """Read render tickets, status, plans, versions and delivery history."""
    return {"versions": await editor.versions(project), "deliveries": await editor.deliveries(project)}


async def add_short_clip(project: str, clip: editor.units.AddUnitRequest, episode: int = 1) -> dict[str, Any]:
    """Create an editable clip. Returns unit_id and revision for saving."""
    return await editor.start_clip(project, episode, clip, _)


async def save_short_draft(project: str, edit: editor.DraftEdit) -> dict[str, Any]:
    """Update prompt and render plan with the latest edit_revision. Re-read on conflict."""
    return await editor.edit_draft(project, edit, _)


async def render_short_clip(project: str, plan: shorts.Plan, include_markers: bool = False) -> dict[str, Any]:
    """Submit a real generation task. Check user approval first. Poll get_short_versions by returned id."""
    return await editor.generate(project, plan, actor(), _, include_markers)


async def stop_short_render(project: str, ticket: str) -> dict[str, Any]:
    """Stop a queued or active short render by version ticket."""
    return await editor.stop(project, ticket)


async def publish_short_clip(
    project: str,
    ticket: str,
    intent: Literal["use", "export", "both"],
    crop: bool = False,
    original: bool = True,
    trim: bool = False,
) -> dict[str, Any]:
    """Select a take or export the approved version to the work's deliveries."""
    return await editor.publish(project, ticket, _, crop, original, trim, intent)


async def import_short_media(project: str, filename: str, content_base64: str) -> dict[str, Any]:
    """Import a small approved media file from base64. For large media use the workbench uploader."""
    data = base64.b64decode(content_base64, validate=True)
    with BytesIO(data) as stream:
        return await editor.attach(project, UploadFile(stream, filename=filename, size=len(data)))


async def add_short_cut_media(project: str, media: editor.CutMedia) -> dict[str, Any]:
    """Add existing work media to the cut as a clip, without creating a generation record."""
    return await editor.prepare_cut_media(project, media, _, actor())


async def list_short_assets(project: str = "") -> dict[str, Any]:
    """Read the workbench library and available character profiles."""
    user = actor()
    return {
        "library": await studio_library.catalog(user, project),
        "characters": await asyncio.to_thread(editor.character_catalog, user),
    }


async def change_short_asset(change: studio_library.library.Command) -> dict[str, Any]:
    """Apply an approved change to a workbench library item."""
    return {"result": await studio_library.change(change, actor())}


async def link_short_character(project: str, selection: shared_characters.Link) -> dict[str, Any]:
    """Link a character from the workbench catalog to a short work."""
    return {"result": await asyncio.to_thread(editor.link_character, project, selection)}


async def save_short_character_views(project: str, change: short_assets.CharacterViews) -> dict[str, Any]:
    """Save approved face and body references to the character profile."""
    return await asyncio.to_thread(editor.save_character_views, project, change)


async def get_short_references(project: str) -> dict[str, Any]:
    """Read saved reference sets."""
    return {"sets": await asyncio.to_thread(editor.reference_sets, project)}


async def save_short_references(project: str, item: short_assets.ReferenceSet) -> dict[str, Any]:
    """Save a reference set in the work."""
    return {"result": await asyncio.to_thread(editor.save_reference_set, project, item)}


async def review_short_clip(project: str, ticket: str, note: editor.ReviewNote | None = None) -> dict[str, Any]:
    """Read review notes or append one time-coded comment to an existing version."""
    user = actor()
    if note is not None:
        await asyncio.to_thread(editor.mark_version, project, ticket, user, note)
    return {"notes": await asyncio.to_thread(editor.review_notes, project, ticket, user)}


def studio_tools():
    return [
        Tool.from_function(fn, structured_output=True)
        for fn in (
            create_project,
            get_short_services,
            generate_short_image,
            get_short_work,
            get_short_versions,
            add_short_clip,
            save_short_draft,
            render_short_clip,
            stop_short_render,
            publish_short_clip,
            import_short_media,
            add_short_cut_media,
            list_short_assets,
            change_short_asset,
            link_short_character,
            save_short_character_views,
            get_short_references,
            save_short_references,
            review_short_clip,
        )
    ]
