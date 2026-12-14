#!/usr/bin/env python3
"""Record the garage jokes with Avensky's existing voice profiles."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo

from kokoro_onnx import Kokoro
from misaki.ja import JAG2P
import numpy as np
import onnxruntime as ort

from garage_voice_models import CREDITS, VOICES, japanese_styles, spanish_renderer
from garage_voice_pack import CATALOG, ROOT, KOKORO_MODEL_SHA, KOKORO_VOICES_SHA, verify, write_pack

POCKET = {"clear": "alba", "dry": "javert", "quick": "marius", "poised": "azelma",
          "steady": "charles", "velvet": "vera", "bright": "eve"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=["en", "es", "ja"])
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--pocket-dir", type=Path)
    parser.add_argument("--crispasr", type=Path)
    args = parser.parse_args()
    ort.disable_telemetry_events()
    model = args.models / "kokoro-v1.0.int8.onnx"
    styles = args.models / "voices-v1.0.bin"
    verify(model, KOKORO_MODEL_SHA)
    verify(styles, KOKORO_VOICES_SHA)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    kokoro = Kokoro.from_session(ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"]), str(styles))
    english = {entry["id"]: entry["lines"][0]["text"]
               for entry in json.loads((CATALOG / "catalog.v1.json").read_text())["entries"]
               if "garage_banter" in entry["tags"]}
    packs = ROOT / "frontend/src/game/dialogue/packs"
    prefix = "banter-" + args.language

    with tempfile.TemporaryDirectory(dir=packs, prefix="banter-") as temp:
        work = Path(temp)
        cast = []

        def record(name, script, render, semitones=0):
            write_pack(name, script, render, semitones, CREDITS.get(name), output_dir=work)
            cast.append(name)

        if args.language == "ja":
            phonemize = JAG2P()
            reading = json.loads((CATALOG / "garage-ja.v1.json").read_text())
            script = {key: reading[key] for key in english}
            for name, (style, speed, shift) in japanese_styles(kokoro).items():
                def render(text):
                    phones, _ = phonemize(text)
                    return kokoro.create(phones, voice=style, speed=speed, is_phonemes=True)
                record(name, script, render, shift)
        elif args.language == "es":
            localized = json.loads((CATALOG / "garage-es.v1.json").read_text())
            for name, (locale, gender, voice, speaker) in VOICES.items():
                reading = localized["lines"] | localized["regions"].get(locale, {})
                script = {key: reading[key][gender] if isinstance(reading[key], dict) else reading[key] for key in english}
                record(name, script, spanish_renderer(args.models, voice, speaker))
        else:
            if not args.pocket_dir or not args.crispasr:
                parser.error("English needs --pocket-dir and --crispasr")
            for name, primary, secondary, blend in [
                ("grounded", "am_onyx", "am_michael", .8), ("warm", "af_bella", "af_heart", .78)
            ]:
                style = blend * kokoro.get_voice_style(primary) + (1 - blend) * kokoro.get_voice_style(secondary)
                record(name, english, lambda text: kokoro.create(text, voice=style, lang="en-us"))
            for name, voice in POCKET.items():
                def render(text):
                    output = work / "pocket.wav"
                    subprocess.run([args.crispasr, "--backend", "pocket-tts", "-m", args.pocket_dir / "pocket-tts-english-novc-f16.gguf",
                                    "--voice", args.pocket_dir / (voice + ".safetensors"), "--threads", "2",
                                    "--speaker-identity", "synthetic", "--seed", "34", "--tts", text, "--tts-output", output],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
                    pcm = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(output), "-ac", "1",
                                                   "-ar", "24000", "-f", "f32le", "pipe:1"])
                    return np.frombuffer(pcm, dtype="<f4"), 24000
                record(name, english, render)

        result = work / (prefix + ".zip")
        with ZipFile(result, "w") as archive:
            for name in cast:
                with ZipFile(work / (name + ".zip")) as pack:
                    for member in pack.namelist():
                        archive.writestr(ZipInfo(prefix + "-" + member), pack.read(member))
        result.replace(packs / result.name)


if __name__ == "__main__":
    main()
