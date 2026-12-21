"""Create private single-user settings, then start the local ShortStudio stack."""

import argparse
import os
import secrets
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def create_settings(directory: Path) -> Path:
    root = directory.expanduser().resolve()
    if root.is_relative_to(ROOT):
        raise ValueError("Choose a directory outside the checkout.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    settings = root / "private.env"
    if settings.is_symlink():
        raise ValueError("Refusing a linked settings file.")
    if settings.exists():
        return settings
    data = root / "data"
    if data.is_symlink() or (data.exists() and any(data.iterdir())):
        raise ValueError("Existing data without settings. Restore private.env or choose an empty directory.")
    if any(char in str(data) for char in ("'", "\r", "\n")):
        raise ValueError("Choose a directory without quotes or line breaks.")
    data.mkdir(mode=0o700, exist_ok=True)
    with os.fdopen(os.open(settings, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as output:
        output.write(
            f"STUDIO_DATA='{data.as_posix()}'\nAUTH_USERNAME=admin\nAUTH_PASSWORD={secrets.token_urlsafe(30)}\n"
        )
    return settings


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=Path.home() / ".shortstudio")
    parser.add_argument("--init-only", action="store_true")
    args = parser.parse_args()
    settings = create_settings(args.directory)
    print(f"Private login / 私有登录配置: {settings}", flush=True)
    if args.init_only:
        return
    compose = ["docker", "compose", "--env-file", str(settings), "-f", "compose.yaml"]
    try:
        subprocess.run([*compose, "config", "--quiet"], cwd=ROOT, check=True)
        subprocess.run([*compose, "up", "-d", "--build", "--wait", "--wait-timeout", "300"], cwd=ROOT, check=True)
        addr = subprocess.check_output([*compose, "port", "studio", "1241"], cwd=ROOT, text=True).strip()
    except FileNotFoundError:
        parser.exit(1, "Install Docker with Compose v2. / 请先安装 Docker 和 Compose 插件。")
    except subprocess.CalledProcessError:
        parser.exit(
            1,
            "Check Docker, port availability, data permissions and compose logs. / 检查 Docker、端口、目录权限和日志。",
        )
    print(f"ShortStudio: http://{addr}/app/shorts")


if __name__ == "__main__":
    main()
