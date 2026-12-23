"""Resolve studio generation from existing catalog and user-owned subscriptions."""

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException

from lib.agent.subscription_models import AUTO, IMAGE, enabled_models
from lib.backends.image_backends.base import ImageCapability, ImageGenerationRequest, ImageGenerationResult
from lib.backends.providers import CallPurpose
from lib.backends.text_backends.base import (
    TextCapability,
    TextGenerationRequest,
    TextGenerationResult,
    TextTaskType,
    resolve_schema,
    structured_fallback_reason,
)
from lib.backends.text_generator import TextGenerator
from lib.billing.ledger import Ledger
from lib.config.resolver import ConfigResolver
from lib.db import async_session_factory
from lib.db.models.agent_connection import AgentConnection
from lib.db.repositories.agent_connection_repo import AgentConnectionRepository
from lib.generation.media_generator import MediaGenerator
from lib.video_runtime.image_assembly import assemble_image
from lib.video_runtime.image_resolution import ImageRuntime
from server.services import studio_images


async def subscriptions(user_id):
    async with async_session_factory() as session:
        rows = await AgentConnectionRepository(session).list_for_user(user_id)
        return {
            f"codex:{row.id}": row
            for row in rows
            if row.engine_kind == "codex" and row.auth_mode == "oauth" and row.account_ref
        }


async def resolve_subscription(user_id, source, media=None):
    provider, _, model = source.partition("/")
    connection = (await subscriptions(user_id)).get(provider)
    if connection is None:
        raise HTTPException(409, "订阅连接不可用，请在默认模型中重新选择")
    if model:
        async with async_session_factory() as session:
            if model not in await enabled_models(session, connection) or (
                media and (media == "image") != (model == IMAGE)
            ):
                raise HTTPException(409, "订阅模型不可用，请在供应商中启用或重新选择")
    return connection


@dataclass
class CodexTextBackend:
    connection: AgentConnection
    name: str
    model: str = "Codex"

    @property
    def capabilities(self) -> set[TextCapability]:
        return {TextCapability.TEXT_GENERATION, TextCapability.STRUCTURED_OUTPUT}

    async def generate(self, request: TextGenerationRequest) -> TextGenerationResult:
        if request.images or request.max_output_tokens is not None or request.reasoning_effort is not None:
            raise ValueError("当前订阅文字通道不支持图片、输出上限或推理强度")
        prompt = request.prompt
        if request.system_prompt:
            prompt = json.dumps({"system": request.system_prompt, "prompt": prompt}, ensure_ascii=False)
        schema = resolve_schema(request.response_schema) if request.response_schema is not None else None
        usage = {}
        text = await studio_images.run_codex(
            prompt,
            self.connection,
            image=False,
            schema=schema,
            usage=usage,
            model=None if self.model == "Codex" else self.model,
        )
        if schema is not None and structured_fallback_reason(text, request.response_schema):
            raise HTTPException(502, "Codex 返回的结构化结果不符合要求")
        return TextGenerationResult(
            text=text,
            provider=self.name,
            model=self.model,
            input_tokens=usage.get("inputTokens"),
            output_tokens=usage.get("outputTokens"),
            cache_read_tokens=usage.get("cachedInputTokens"),
        )


@dataclass
class CodexImageBackend:
    connection: AgentConnection
    name: str
    model = "Codex Image"

    @property
    def capabilities(self) -> set[ImageCapability]:
        return {ImageCapability.TEXT_TO_IMAGE}

    async def reference_image_limit(self) -> int:
        return 0

    async def generate(self, request: ImageGenerationRequest) -> ImageGenerationResult:
        if request.reference_images or request.seed is not None or request.image_size or request.quality:
            raise ValueError("订阅图片通道仅支持提示词与比例提示")
        ext, data = await studio_images.generate(
            f"生成一张 {request.aspect_ratio} 比例的图片。{request.prompt}", self.connection
        )
        path = request.output_path.with_suffix(ext)
        await asyncio.to_thread(path.write_bytes, data)
        return ImageGenerationResult(image_path=path, provider=self.name, model=self.model)


async def text_reply(project, user_id, source, messages):
    if source == "configured":
        try:
            generator = await TextGenerator.create(
                TextTaskType.SCRIPT, project, purpose=CallPurpose.STUDIO_CHAT, user_id=user_id
            )
        except ValueError as exc:
            raise HTTPException(409, "文字模型不可用，请检查供应商和默认模型") from exc
    else:
        connection = await resolve_subscription(user_id, source, "text")
        provider, _, model = source.partition("/")
        generator = TextGenerator(
            CodexTextBackend(connection, provider, model if model and model != AUTO else "Codex"),
            Ledger(),
            provider,
            purpose=CallPurpose.STUDIO_CHAT,
            user_id=user_id,
            billing_mode="subscription",
        )
    request = TextGenerationRequest(prompt=json.dumps(messages, ensure_ascii=False))
    result = await generator.generate(request, project, require_complete=True)
    return result.text


async def image_bytes(project_name, project, user_id, source, prompt, aspect_ratio):
    if source == "configured":
        runtime = ImageRuntime(ConfigResolver(async_session_factory))
        try:
            target = await runtime.resolve(project, None, bucket="t2i")
            backend = await assemble_image(target.spec)
        except ValueError as exc:
            raise HTTPException(409, "图片模型不可用，请检查供应商和文生图默认模型") from exc
        provider, model = target.snapshot.provider_id, target.snapshot.model_id
    else:
        connection = await resolve_subscription(user_id, source, "image")
        provider = source.partition("/")[0]
        backend = CodexImageBackend(connection, provider)
        model = backend.model
    async with studio_images.temporary_workspace() as directory:
        request = ImageGenerationRequest(
            prompt=prompt,
            output_path=Path(directory) / "result.png",
            project_name=project_name,
            aspect_ratio=aspect_ratio,
        )
        result = await MediaGenerator.generate_asset_image(
            backend,
            request,
            provider_id=provider,
            user_id=user_id,
            ledger=Ledger(),
            billing_mode=None if source == "configured" else "subscription",
        )
        return provider, model, result.image_path.suffix, await asyncio.to_thread(result.image_path.read_bytes)
