#!/usr/bin/env python3
"""Optionally make MP3 previews for the first five daily lessons with edge-tts."""

import asyncio
import json
from pathlib import Path

import edge_tts


ROOT = Path(__file__).resolve().parent
SCRIPTS = ROOT / "content" / "daily-audio-scripts.json"
OUTPUT = ROOT / "audio"
VOICE = "en-US-AriaNeural"


async def main():
    scripts = json.loads(SCRIPTS.read_text(encoding="utf-8"))["scripts"]
    OUTPUT.mkdir(exist_ok=True)
    for lesson_id, text in scripts.items():
        target = OUTPUT / f"{lesson_id}.mp3"
        await edge_tts.Communicate(text, VOICE).save(str(target))
        print(f"Wrote {target.relative_to(ROOT)}")


if __name__ == "__main__":
    asyncio.run(main())
