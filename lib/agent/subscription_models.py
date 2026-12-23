"""Personal Codex inventory. Never insert a subscription in the shared API registry."""

import hashlib
import json

from lib.config.repository import SystemSettingRepository

AUTO = "auto"
IMAGE = "image_generation"


def catalog_key(connection):
    identity = json.dumps([connection.user_id, connection.id, connection.account_ref])
    return "codex.models." + hashlib.sha256(identity.encode()).hexdigest()


async def inventory(session, connection):
    raw = await SystemSettingRepository(session).get(catalog_key(connection))
    if raw:
        return json.loads(raw)
    # Preserve existing implicit selections until the first explicit refresh.
    return {AUTO: "Codex · 自动", IMAGE: "Codex Image"}


async def enabled_models(session, connection):
    models = await inventory(session, connection)
    disabled = await SystemSettingRepository(session).get(catalog_key(connection) + ".off")
    off = set(json.loads(disabled or "[]"))
    return {key: name for key, name in models.items() if key not in off}


async def set_enabled(session, connection, model, enabled):
    repo = SystemSettingRepository(session)
    key = catalog_key(connection) + ".off"
    disabled = set(json.loads(await repo.get(key) or "[]"))
    if enabled:
        disabled.discard(model)
    else:
        disabled.add(model)
    await repo.upsert(key, json.dumps(sorted(disabled)))
