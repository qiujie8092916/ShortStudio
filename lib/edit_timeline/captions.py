"""Project clip-local captions onto a timeline shared by video and editable drafts."""

from collections.abc import Iterable
from typing import NamedTuple

from lib.edit_timeline.model import CaptionTrack


class Subtitle(NamedTuple):
    start_us: int
    end_us: int
    text: str


class CaptionWindow(NamedTuple):
    start_us: int
    end_us: int
    caption: str | None
    cues: CaptionTrack


def overlay_captions(original: Iterable[Subtitle], windows: Iterable[CaptionWindow]) -> tuple[Subtitle, ...]:
    """Manual tracks replace automatic speech only within their owning clip."""
    remaining = list(original)
    manual = []
    for start, end, text, timed in windows:
        if not text and not timed:
            continue
        if timed:
            for cue in timed:
                cue_start = start + cue.start_ms * 1000
                if cue_start < end:
                    manual.append(Subtitle(cue_start, min(end, start + cue.end_ms * 1000), cue.text))
        elif text:
            manual.append(Subtitle(start, end, text))
        kept = []
        for cue in remaining:
            if cue.end_us <= start or cue.start_us >= end:
                kept.append(cue)
                continue
            if cue.start_us < start:
                kept.append(Subtitle(cue.start_us, start, cue.text))
            if cue.end_us > end:
                kept.append(Subtitle(end, cue.end_us, cue.text))
        remaining = kept
    return tuple(sorted([*remaining, *manual], key=lambda cue: cue.start_us))
