#!/usr/bin/env python3
"""Record Yui and Ren's garage packs using Kokoro ONNX, Misaki and ffmpeg.

Run with --model and --voices pointing to the Kokoro model-files-v1.0 release.
See packages/dialogue-catalog/README.md for the voice and dictionary credits.
"""
import argparse
import hashlib
from importlib.metadata import version
import json
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo

from kokoro_onnx import Kokoro
from misaki.ja import JAG2P
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[1]
MODEL_SHA = "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"
VOICES_SHA = "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--voices", type=Path, required=True)
    args = parser.parse_args()
    for path, expected in ((args.model, MODEL_SHA), (args.voices, VOICES_SHA)):
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            parser.error(f"Unexpected model file digest: {path}")
    for package, expected in (("kokoro-onnx", "0.4.9"), ("misaki", "0.9.4"), ("unidic-lite", "1.0.8")):
        if version(package) != expected:
            parser.error(f"Use {package}=={expected}")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(args.model), opts, providers=["CPUExecutionProvider"])
    engine = Kokoro.from_session(session, str(args.voices))
    phonemize = JAG2P()
    recipes = {
        "yui": (0.68 * engine.get_voice_style("jf_tebukuro") + 0.32 * engine.get_voice_style("jf_alpha"), 1.06),
        "ren": (engine.get_voice_style("jm_kumo"), 1.01),
    }
    catalog = ROOT / "packages/dialogue-catalog"
    script = json.loads((catalog / "garage-ja.v1.json").read_text())
    variants = json.loads((catalog / "garage-ja-variants.v1.json").read_text())
    packs = ROOT / "frontend/src/game/dialogue/packs"
    for name, (style, speed) in recipes.items():
        overrides = variants[name]
        if overrides.keys() - script.keys():
            raise ValueError(f"Unknown garage line in {name}")
        with tempfile.TemporaryDirectory(dir=packs) as temp:
            archive = Path(temp) / f"{name}.zip"
            take = Path(temp) / "line.mp3"
            with ZipFile(archive, "w") as bundle:
                for line, text in (script | overrides).items():
                    spoken = text.replace("お兄ちゃん", "おにいちゃん").replace("兄ちゃん", "にいちゃん").replace("私", "わたし").replace("僕", "ぼく")
                    phones, _ = phonemize(spoken)
                    samples, rate = engine.create(phones, voice=style, speed=speed, is_phonemes=True)
                    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate),
                                    "-ac", "1", "-i", "pipe:0", "-af", "loudnorm=I=-19:TP=-2:LRA=11",
                                    "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", str(take)],
                                   check=True, input=samples.astype("<f4").tobytes())
                    bundle.writestr(ZipInfo(f"{name}-{line}.mp3"), take.read_bytes())
            archive.replace(packs / archive.name)
        print(f"Recorded {len(script)} takes for {name}", flush=True)


if __name__ == "__main__":
    main()
