#!/usr/bin/env python3
"""Render the six Spanish garage packs. See the catalog README for model sources."""
import argparse
from importlib.metadata import version
import json
from pathlib import Path

import onnxruntime as ort
from garage_voice_pack import CATALOG, write_pack
from garage_voice_models import CREDITS, VOICES, spanish_renderer


def main():
    ort.disable_telemetry_events()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--only", choices=VOICES, nargs="+")
    args = parser.parse_args()
    for library, expected in (("piper-tts", "1.3.0"), ("kokoro-onnx", "0.4.9")):
        if version(library) != expected:
            parser.error(f"Use {library}=={expected}")
    script = json.loads((CATALOG / "garage-es.v1.json").read_text())
    for name in args.only or VOICES:
        locale, gender, model, speaker = VOICES[name]
        overrides = script["regions"].get(locale, {})
        if overrides.keys() - script["lines"].keys():
            raise ValueError(f"Unknown garage line in {locale}")
        lines = {key: line[gender] if isinstance(line, dict) else line
                 for key, line in (script["lines"] | overrides).items()}
        write_pack(name, lines, spanish_renderer(args.models, model, speaker), credit=CREDITS.get(name))


if __name__ == "__main__":
    main()
