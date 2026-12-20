"""Tests for execute_generation_task."""

import asyncio

import pytest

from lib.artifacts.artifact_manifest import ArtifactKey, ProjectArtifactManifestAdapter
from lib.generation.generation_queue import DispatchProviderChanged
from server.services.tasks import generation_tasks
from tests.fakes import use_generation_context, use_project_manager
from tests.integration.server.services.tasks.generation_tasks_support import (
    FakeGenerator,
    fake_resolve_ctx,
    seed_current_storyboard,
    seed_real_task_project,
)

pytestmark = pytest.mark.usefixtures("bound_db_factory")


class TestGenerationTasks:
    @pytest.mark.parametrize(
        ("task_type", "resource_id", "payload"),
        [
            pytest.param("storyboard", "E1S02", {"script_file": "episode_1.json", "prompt": "画面"}, id="storyboard"),
            pytest.param("character", "Alice", {}, id="character"),
            pytest.param("scene", "祠堂", {}, id="scene"),
            pytest.param("prop", "玉佩", {}, id="prop"),
        ],
    )
    @pytest.mark.parametrize(("claimed", "drifted"), [("gemini-aistudio", True), ("openai", False)])
    async def test_image_provider_changed_since_claim_is_raised_before_the_provider_call(
        self, tmp_path, monkeypatch, task_type, resource_id, payload, claimed, drifted
    ):
        """执行入口解析出的图片供应商与认领槽不一致时，在出图之前抛出，交给 worker 改记录并回队。"""
        pm, project_path = seed_real_task_project(tmp_path, register_sheets=True)
        seed_current_storyboard(project_path)
        fake_generator = FakeGenerator(project_path)
        resolve_ctx = fake_resolve_ctx(fake_generator, image_provider=("openai", "gpt-image-2"))
        use_project_manager(monkeypatch, pm)
        use_generation_context(monkeypatch, resolve_ctx)
        task = {
            "task_id": "task-image",
            "task_type": task_type,
            "project_name": "demo",
            "resource_id": resource_id,
            "payload": payload,
        }

        if task_type == "storyboard":
            with pytest.raises(ValueError, match="unsupported task_type: storyboard"):
                await generation_tasks.execute_generation_task(task)
            return

        if drifted:
            with pytest.raises(DispatchProviderChanged) as caught:
                await generation_tasks.execute_generation_task(task, claimed_provider_id=claimed)
            assert (caught.value.claimed_provider_id, caught.value.actual_provider_id) == (claimed, "openai")
            assert fake_generator.image_calls == []
        else:
            await generation_tasks.execute_generation_task(task, claimed_provider_id=claimed)
            assert len(fake_generator.image_calls) == 1

    @pytest.mark.parametrize("failure", [RuntimeError("event emission failed"), asyncio.CancelledError()])
    async def test_generation_event_failure_keeps_committed_media(self, tmp_path, monkeypatch, failure):
        """成功事件发出失败不回撤已写入的产物：普通异常在通知边界内记录后任务照常返回，
        BaseException 穿透通知边界照常上抛；两种情况下产物、版本与清单登记都保持有效。"""
        pm, project_path = seed_real_task_project(tmp_path)
        fake_generator = FakeGenerator(project_path)
        emit_attempts: list[str] = []

        def _fail_emit(project_name, _changes):
            emit_attempts.append(project_name)
            raise failure

        use_project_manager(monkeypatch, pm)
        use_generation_context(monkeypatch, fake_resolve_ctx(fake_generator))
        monkeypatch.setattr(generation_tasks, "emit_project_change_batch", _fail_emit)
        task = {
            "task_id": "character-task",
            "task_type": "character",
            "project_name": "demo",
            "resource_id": "Alice",
            "payload": {},
        }

        if isinstance(failure, Exception):
            result = await generation_tasks.execute_generation_task(task)
            assert result["resource_type"] == "characters"
            assert result["resource_id"] == "Alice"
        else:
            with pytest.raises(type(failure)):
                await generation_tasks.execute_generation_task(task)

        assert emit_attempts == ["demo"]
        assert (project_path / "characters" / "Alice.png").read_bytes() == b"png"
        assert fake_generator.get_current_version("characters", "Alice") == 1
        assert pm.load_project("demo")["characters"]["Alice"]["character_sheet"] == "characters/Alice.png"
        entry = ProjectArtifactManifestAdapter(project_path).get_entry(ArtifactKey.asset_sheet("character", "Alice"))
        assert entry is not None
        assert entry.artifact_path == "characters/Alice.png"
