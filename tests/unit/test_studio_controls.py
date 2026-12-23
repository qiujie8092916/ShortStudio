"""Local short studio regression tests. No live adapters or private assets."""

import httpx2 as httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from lib.final_cut.basis import output_profile_for_project
from lib.infra.media_probe import _parse_framecrc
from server.routers.projects.schemas import UpdateProjectRequest
from server.services import short_assets, shorts


def test_render_errors_drop_gateway_pages_and_keep_validation_messages():
    for status in (400, 503):
        assert "html" not in shorts.tela._render_error(httpx.Response(status, text="<html>gateway</html>"))
    assert shorts.tela._render_error(httpx.Response(422, json={"error": {"message": "invalid size"}})) == "invalid size"


def test_profiles_are_explicit_and_old_default_is_kept():
    data = {"aspect_ratio": "9:16", "generation_mode": "reference_video"}
    old = output_profile_for_project(data, "video_units")
    assert (old.width, old.height, old.fps) == (1080, 1920, 30)
    patch = UpdateProjectRequest(cut_short_edge=720, cut_fps=24)
    profile = output_profile_for_project(data | patch.model_dump(exclude_unset=True), "video_units")
    assert (profile.width, profile.height, profile.fps) == (720, 1280, 24)
    with pytest.raises(ValidationError):
        UpdateProjectRequest(cut_fps=120)


def test_probe_reads_dimensions_only_from_the_header():
    data = "#media_type 0: video\n#dimensions 0: 736x1280\n#codec_id 0: h264"
    stream = _parse_framecrc(data)[0]
    assert stream.dimensions == "736x1280"
    assert stream.codec == "h264"


def test_engine_constraints_follow_config():
    config = {"adapter": "text-video-json", "grid": {"fps": 30, "minimum": 30, "maximum": 120, "step": 15}}
    plan = shorts.Plan(episode=1, unit="E1U1", prompt="Water", size="720x1280", frames=60, fps=30, seed=1, audio="none")
    shorts.validate_plan(config, plan)
    body = shorts.video_request(config, plan.model_dump())
    assert body["seconds"] == 2
    for invalid in [{"audio": "generate"}, {"fps": 24}, {"frames": 61}, {"size": "701x1280"}, {"images": ["ref.png"]}]:
        with pytest.raises(HTTPException):
            shorts.validate_plan(config, plan.model_copy(update=invalid))
    with pytest.raises(HTTPException):
        shorts.validate_plan({}, plan)


def test_reference_set_is_a_local_snapshot(tmp_path):
    origin, target = tmp_path / "one", tmp_path / "two"
    (origin / "source").mkdir(parents=True)
    target.mkdir()
    image = origin / "source" / "shape.png"
    image.write_bytes(b"first")
    ref = short_assets.ReferenceSet(name="Day", notes="Morning", slots={"setting": "source/shape.png"})
    saved = short_assets.save(origin, ref)
    image.write_bytes(b"second")
    assert short_assets.list_sets(origin) == [saved]
    item = short_assets.reuse(origin, target, saved["id"])
    assert (target / item.slots["setting"]).read_bytes() == b"first"
    assert short_assets.reuse(origin, target, saved["id"]) == item
    with pytest.raises(HTTPException):
        short_assets.reuse(origin, target, "../file")
    with pytest.raises(HTTPException):
        short_assets.save(origin, ref.model_copy(update={"slots": {"voice": "source/shape.png"}}))
    with pytest.raises(ValidationError):
        short_assets.ReferenceSet(name="empty", slots={})


def test_character_views_and_snapshots_preserve_angles_and_order(tmp_path):
    origin = tmp_path / "source_project"
    target = tmp_path / "other_project"
    target.mkdir()
    (origin / "source").mkdir(parents=True)
    actor = {"character_sheet": "characters/main.png"}
    data = {"characters": {"A": actor}}
    views = []
    for kind, angle in [("face", "left"), ("face", "right"), ("body", "back")]:
        path = "source/" + angle + ".png"
        (origin / path).write_bytes(angle.encode())
        views.append(shorts.PictureView(kind=kind, angle=angle, path=path))
    change = short_assets.CharacterViews(actor="A", previous=[], views=views)
    short_assets.update_views(origin, data, change)
    assert actor["character_sheet"] == "characters/main.png"
    assert actor["studio_views"] == [view.model_dump() for view in views]
    with pytest.raises(HTTPException) as conflict:
        short_assets.update_views(origin, data, change)
    assert conflict.value.status_code == 409
    saved = short_assets.save(origin, short_assets.ReferenceSet(name="Angles", slots={}, extra_views=views))
    copied = short_assets.reuse(origin, target, saved["id"])
    assert [(v.kind, v.angle) for v in copied.extra_views] == [(v.kind, v.angle) for v in views]
    assert [(target / v.path).read_text() for v in copied.extra_views] == ["left", "right", "back"]
    with pytest.raises(HTTPException):
        short_assets.update_views(origin, data, short_assets.CharacterViews(actor="A", previous=views, views=views * 2))
    short_assets.update_views(origin, data, short_assets.CharacterViews(actor="A", previous=views, views=[]))
    assert all((origin / v.path).exists() for v in views)


@pytest.mark.asyncio
async def test_reference_payload_keeps_picture_numbering(tmp_path):
    import base64

    (tmp_path / "source").mkdir()
    paths = [f"source/ref{i}.png" for i in range(6)]
    for i, path in enumerate(paths):
        (tmp_path / path).write_bytes(bytes([i]))
    views = [shorts.PictureView(kind="body", angle="back", path=paths[-1])]
    plan = shorts.Plan(
        episode=1,
        unit="E1U2",
        prompt="Test",
        size="720x1280",
        frames=49,
        seed=1,
        audio="none",
        images=paths,
        extra_views=views,
    )
    shorts.validate_plan({}, plan)
    payload = await shorts.prepare(plan, tmp_path, "unused")
    assert [base64.b64decode(v["data"].split(",")[1]) for v in payload["refs"]] == [bytes([i]) for i in range(6)]
    with pytest.raises(HTTPException):
        shorts.validate_plan({}, plan.model_copy(update={"images": list(reversed(paths))}))


@pytest.fixture
def linked_workspace(tmp_path):
    from lib.project.asset_types import build_asset_entry
    from lib.project.project_manager import ProjectManager

    pm = ProjectManager(tmp_path)
    for name in ("first", "second", "third"):
        pm.create_project(name)
        pm.create_project_metadata(name, extras={"generation_mode": "reference_video"})
    root = pm.get_project_path("first")
    for name in ("face.png", "body.png", "voice.wav"):
        (root / "characters" / name).write_bytes(name.encode())
    person = build_asset_entry(
        "character", "Example", {"reference_audio": "characters/voice.wav", "character_sheet": "characters/face.png"}
    )
    person["studio_views"] = [{"path": "characters/body.png", "kind": "body", "angle": "全身"}]
    person["studio_profile"] = {
        "identity": "private profile",
        "face": "characters/face.png",
        "body": "characters/body.png",
    }
    pm.update_project("first", lambda p: p.update(characters={"Example": person}))
    return pm


def test_bidirectional_portraits_and_history(linked_workspace, monkeypatch):
    from server.services import shared_characters as shared

    pm = linked_workspace
    hints = []
    monkeypatch.setattr(
        shared.library, "emit_project_change_hint", lambda name, source, changed_paths: hints.append((name, source))
    )
    catalog = shared.catalog(pm)
    assert [x["project"] for x in catalog["items"]] == ["first"]
    assert "private profile" not in str(catalog)
    request = shared.Link(source="first", name="Example")
    assert shared.link(pm, "second", request) == shared.link(pm, "second", request) == {"name": "Example"}
    assert sorted(hints) == [("first", "webui"), ("second", "webui")]
    second = pm.get_project_path("second")
    actor = pm.load_project("second")["characters"]["Example"]
    old = actor["studio_profile"]
    for k in ("body", "face", "voice"):
        assert (second / old[k]).read_bytes().startswith(k.encode())
    (second / "characters/new.png").write_bytes(b"new")
    new_view = {"kind": "face", "path": "characters/new.png", "angle": "新"}
    change = short_assets.CharacterViews(
        actor="Example",
        previous=actor["studio_views"],
        views=[*actor["studio_views"], new_view],
        profile={**old, "face": new_view["path"], "identity": "updated"},
    )
    shared.save(pm, "second", change)
    first = pm.get_project_path("first")
    updated = pm.load_project("first")["characters"]["Example"]
    assert (first / updated["studio_profile"]["face"]).read_bytes() == b"new"
    assert updated["studio_profile"]["identity"] == "updated"
    assert (first / updated["character_sheet"]).read_bytes() == (second / old["face"]).read_bytes() == b"face.png"
    with pytest.raises(HTTPException) as conflict:
        shared.save(pm, "second", change)
    assert conflict.value.status_code == 409
    shared.link(pm, "third", request)
    shared.save(
        pm,
        "first",
        short_assets.CharacterViews(
            actor="Example",
            revision=1,
            previous=updated["studio_views"],
            views=updated["studio_views"],
            profile={**updated["studio_profile"], "face": updated["character_sheet"]},
        ),
    )
    for key in ("second", "third"):
        profile = pm.load_project(key)["characters"]["Example"]["studio_profile"]
        assert (pm.get_project_path(key) / profile["face"]).read_bytes() == b"face.png"


def test_link_does_not_merge_names_or_imported_groups(linked_workspace):
    from lib.project.asset_types import build_asset_entry
    from server.services import shared_characters as shared

    pm = linked_workspace
    pm.update_project("second", lambda p: p.update(characters={"Example": build_asset_entry("character", "local")}))
    request = shared.Link(source="first", name="Example")
    assert shared.link(pm, "second", request) == {"name": "Example (2)"}
    assert pm.load_project("second")["characters"]["Example"]["description"] == "local"
    data = pm.load_project("first")
    assert shared.actors(pm, "third", data)["Example"]["studio_group"] is None


def test_link_is_atomic(linked_workspace, monkeypatch):
    from server.services import shared_characters as shared

    pm = linked_workspace
    original = pm.update_project_locked

    def fail(name, fn):
        if name == "second":
            raise OSError("injected failure")
        return original(name, fn)

    monkeypatch.setattr(pm, "update_project_locked", fail)
    with pytest.raises(OSError, match="injected failure"):
        shared.link(pm, "second", shared.Link(source="first", name="Example"))
    assert "studio_group" not in pm.load_project("first")["characters"]["Example"]
    assert not pm.load_project("second")["characters"]


@pytest.mark.parametrize("kind", ["character", "product", "scene", "prop"])
def test_catalog_scope_and_versions(linked_workspace, kind):
    from server.services import studio_library as lib

    pm = linked_workspace
    details = lib.Details(name="Index")
    private = lib.commit(pm, lib.Command(action="save", project="first", kind=kind, details=details, private=True))

    def names(project):
        return [r["id"] for r in lib.catalog(pm, project)["items"]]

    assert private["id"] not in names("second") + names("")
    assert private["id"] in names("first")

    def command(row, action, project="first", **kw):
        return lib.Command(id=row["id"], version=row["version"], action=action, project=project, **kw)

    with pytest.raises(HTTPException):
        lib.commit(pm, command(private, "use", "second"))
    master = lib.commit(pm, command(private, "publish"))
    use = command(master, "use", "second")
    live = lib.commit(pm, use)
    with pytest.raises(HTTPException):
        lib.commit(pm, use)
    copy = lib.commit(pm, lib.Command(action="save", project="third", kind=kind, details=details))
    combined = lib.commit(pm, command(live, "merge", other=copy["id"], other_version=copy["version"]))
    assert len(combined["members"]) == 3
    assert (lib.vault(pm) / "history" / (combined["previous"] + ".json")).is_file()
    merged = next(x for x in lib.catalog(pm)["items"] if x["id"] == copy["id"])
    assert merged["archived"]
    assert merged["merged"] == combined["id"]
    assert lib.commit(pm, command(combined, "archive"))["archived"]


def test_media_publish_is_explicit_and_confined(linked_workspace):
    from server.services import studio_library as lib

    pm = linked_workspace
    path = "characters/face.png"
    cmd = lib.Command(
        action="save", kind="image", project="first", details=lib.Details(name="Still", file=path), path=path
    )
    with pytest.raises(HTTPException):
        lib.commit(pm, cmd)
    row = lib.commit(pm, cmd, uploads={path})
    result = lib.commit(pm, lib.Command(action="use", project="second", id=row["id"], version=row["version"]))
    assert (pm.get_project_path("second") / result["members"]["second"]).read_bytes() == b"face.png"
    with pytest.raises(HTTPException):
        lib.resolve(pm, "first", "characters/../../other.png")
