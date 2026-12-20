"""Project media boundary. Keep relative keys in records and local paths at the codec boundary."""

from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Protocol

from fastapi import HTTPException

from lib.infra.path_safety import safe_join

EXTENSIONS = frozenset({".mp4", ".mov", ".webm", ".m4a", ".mp3", ".wav", ".png", ".jpg", ".jpeg", ".webp"})
COLLECTIONS = ("characters", "source", "reference_videos", "products", "props", "scenes")


class MediaStore(Protocol):
    def keys(self) -> list[str]: ...
    def local_file(self, key: str) -> Path: ...
    def workspace(self) -> Path: ...


@dataclass(frozen=True)
class ProjectFiles:
    root: Path

    def keys(self) -> list[str]:
        return [
            file.relative_to(self.root).as_posix()
            for base in COLLECTIONS
            if not (self.root / base).is_symlink()
            for file in (self.root / base).rglob("*")
            if "deliveries" not in file.relative_to(self.root).parts
            and file.suffix.lower() in EXTENSIONS
            and file.is_file()
            and not file.is_symlink()
        ]

    def local_file(self, key: str) -> Path:
        parts = PurePosixPath(key).parts
        if (
            len(parts) > 1
            and (
                parts[0] in COLLECTIONS
                or (
                    len(parts) == 4
                    and parts[0] == "renders"
                    and parts[-1].startswith("final_cut.")
                    and parts[-1].endswith(".mp4")
                )
            )
            and ".." not in key
            and "\\" not in key
            and all(not self.root.joinpath(*parts[:end]).is_symlink() for end in range(1, len(parts) + 1))
        ):
            path = safe_join(self.root, key)
            if path.suffix.lower() in EXTENSIONS and path.is_file():
                return path
        raise HTTPException(400, "请重新选择有效的项目媒体")

    def workspace(self) -> Path:
        directory = safe_join(self.root, "source/shorts")
        directory.mkdir(parents=True, exist_ok=True)
        return directory


def project_media(project: Path) -> MediaStore:
    return ProjectFiles(project)
