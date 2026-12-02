#!/usr/bin/env python3
"""Record Japanese garage voice packs using Kokoro ONNX, Misaki and ffmpeg.

Run with --model and --voices pointing to the Kokoro model-files-v1.0 release.
See packages/dialogue-catalog/README.md for the voice and dictionary credits.
"""
import argparse
from importlib.metadata import version
import json
from pathlib import Path

from kokoro_onnx import Kokoro
from misaki.ja import JAG2P
import onnxruntime as ort

from garage_voice_pack import CATALOG, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify, write_pack


def main():
    ort.disable_telemetry_events()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--voices", type=Path, required=True)
    parser.add_argument("--only", nargs="+", choices=["yui", "ren", "mio", "sora", "daichi"])
    args = parser.parse_args()
    verify(args.model, KOKORO_MODEL_SHA)
    verify(args.voices, KOKORO_VOICES_SHA)
    for package, expected in (("kokoro-onnx", "0.4.9"), ("misaki", "0.9.4"), ("unidic-lite", "1.0.8")):
        if version(package) != expected:
            parser.error(f"Use {package}=={expected}")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(args.model), opts, providers=["CPUExecutionProvider"])
    engine = Kokoro.from_session(session, str(args.voices))
    phonemize = JAG2P()
    recipes = {
        "yui": (0.68 * engine.get_voice_style("jf_tebukuro") + 0.32 * engine.get_voice_style("jf_alpha"), 1.06, 0),
        "ren": (engine.get_voice_style("jm_kumo"), 1.01, 0),
        "mio": (engine.get_voice_style("jf_tebukuro"), 1.07, 3.5),
        "sora": (0.82 * engine.get_voice_style("jm_kumo") + 0.18 * engine.get_voice_style("jf_alpha"), 1.07, 2.5),
        "daichi": (engine.get_voice_style("jm_kumo"), 0.94, -3),
    }
    script = json.loads((CATALOG / "garage-ja.v1.json").read_text())
    variants = json.loads((CATALOG / "garage-ja-variants.v1.json").read_text())
    for name in args.only or recipes:
        style, speed, semitones = recipes[name]
        # Sora and Daichi start with Ren's localized family and self-references.
        overrides = (variants["ren"] if name in {"sora", "daichi"} else {}) | variants[name]
        if overrides.keys() - script.keys():
            raise ValueError(f"Unknown garage line in {name}")

        def render(text):
            spoken = text.replace("お兄ちゃん", "おにいちゃん").replace("兄ちゃん", "にいちゃん").replace("私", "わたし").replace("僕", "ぼく")
            phones, _ = phonemize(spoken)
            return engine.create(phones, voice=style, speed=speed, is_phonemes=True)

        write_pack(name, script | overrides, render, semitones)


if __name__ == "__main__":
    main()
